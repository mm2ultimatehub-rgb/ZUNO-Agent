import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, lstat, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { config } from '../config';

const blockedDirectories = new Set(['.git', 'node_modules', '.zuno-data', 'dist', 'build', '.next', 'vendor', 'coverage']);
const textExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.txt', '.py', '.kt', '.kts', '.java', '.xml', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.gradle', '.properties', '.sql']);
const MAX_FILE_BYTES = 100_000;
const MAX_PATCH_FILES = 8;
const MAX_PATCH_BYTES = 220_000;
const PROPOSAL_TTL_MS = 60 * 60 * 1000;
const BACKUP_TTL_MS = 24 * 60 * 60 * 1000;

interface WorkspaceChange {
  path: string;
  content: string;
  expectedHash: string | null;
  previousContent: string | null;
  appliedHash?: string;
}
interface PendingWorkspaceProposal {
  id: string;
  description: string;
  createdAt: number;
  files: WorkspaceChange[];
}
interface AppliedWorkspaceProposal extends PendingWorkspaceProposal {
  appliedAt: number;
  backupDirectory: string;
}
const pendingProposals = new Map<string, PendingWorkspaceProposal>();
const appliedProposals = new Map<string, AppliedWorkspaceProposal>();

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
function assertInside(root: string, target: string): void {
  const rel = relative(root, target);
  if (rel === '..' || rel.startsWith(`..${sep}`) || rel === '' && target !== root || rel.startsWith(sep)) {
    if (target !== root) throw new Error('The requested path is outside the configured ZUNO workspace.');
  }
}
export function normalizeWorkspacePath(input: string): string {
  if (!input || input.length > 500 || input.includes('\0') || input.includes('\\')) {
    throw new Error('Use a normal relative path with forward slashes.');
  }
  if (input.startsWith('/') || /^[A-Za-z]:/.test(input)) throw new Error('Absolute paths are not allowed.');
  const parts = input.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || blockedDirectories.has(part))) {
    throw new Error('The workspace path contains an empty, traversal, or blocked directory segment.');
  }
  const normalized = parts.join('/');
  const extension = normalized.slice(normalized.lastIndexOf('.')).toLowerCase();
  if (!textExtensions.has(extension)) throw new Error('This file type is not enabled for workspace changes.');
  return normalized;
}
async function workspaceRoot(): Promise<string> {
  await mkdir(config.workspaceDir, { recursive: true });
  return realpath(resolve(config.workspaceDir));
}
async function resolveSafeTarget(input: string): Promise<{ root: string; target: string; exists: boolean }> {
  const relativePath = normalizeWorkspacePath(input);
  const root = await workspaceRoot();
  const target = resolve(root, ...relativePath.split('/'));
  assertInside(root, target);
  const parent = dirname(target);
  assertInside(root, parent);
  const relativeParent = relative(root, parent);
  let cursor = root;
  if (relativeParent && relativeParent !== '.') {
    for (const segment of relativeParent.split(sep)) {
      cursor = resolve(cursor, segment);
      try {
        const parentInfo = await lstat(cursor);
        if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) {
          throw new Error('Workspace parent directories must be real directories, not symlinks.');
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new Error('The parent directory must already exist before proposing a new file.');
        }
        throw error;
      }
    }
  }
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Only regular files can be changed.');
    const actual = await realpath(target);
    assertInside(root, actual);
    if (info.size > MAX_FILE_BYTES) throw new Error('The existing file exceeds the 100 KB proposal limit.');
    return { root, target: actual, exists: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { root, target, exists: false };
    throw error;
  }
}
async function walk(directory: string, root: string, output: Array<{ path: string; size: number }>, depth: number): Promise<void> {
  if (depth > 8 || output.length >= 500) return;
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (output.length >= 500) break;
    if (entry.isDirectory()) {
      if (blockedDirectories.has(entry.name) || (entry.name.startsWith('.') && entry.name !== '.github')) continue;
      await walk(resolve(directory, entry.name), root, output, depth + 1);
      continue;
    }
    if (!entry.isFile()) continue;
    const filePath = resolve(directory, entry.name);
    const extension = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
    if (!textExtensions.has(extension)) continue;
    const metadata = await lstat(filePath);
    if (metadata.isSymbolicLink() || metadata.size > MAX_FILE_BYTES) continue;
    output.push({ path: relative(root, filePath).split(sep).join('/'), size: metadata.size });
  }
}

export async function listWorkspaceFiles(): Promise<{ files: Array<{ path: string; size: number }> }> {
  const root = await workspaceRoot();
  const files: Array<{ path: string; size: number }> = [];
  await walk(root, root, files, 0);
  return { files };
}

export async function readWorkspaceFile(path: string): Promise<{ path: string; size: number; content: string }> {
  const { root, target, exists } = await resolveSafeTarget(path);
  if (!exists) throw new Error('The requested workspace file does not exist.');
  const metadata = await lstat(target);
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > MAX_FILE_BYTES) {
    throw new Error('The workspace file must be a regular text file no larger than 100 KB.');
  }
  const content = await readFile(target, 'utf8');
  return { path: relative(root, target).split(sep).join('/'), size: metadata.size, content };
}

export async function prepareWorkspaceProposal(input: unknown) {
  if (!input || typeof input !== 'object') throw new Error('A workspace proposal payload is required.');
  const payload = input as { description?: unknown; files?: unknown };
  const description = typeof payload.description === 'string' ? payload.description.trim().slice(0, 240) : '';
  if (description.length < 5) throw new Error('A short description is required for the proposed changes.');
  if (!Array.isArray(payload.files) || payload.files.length < 1 || payload.files.length > MAX_PATCH_FILES) {
    throw new Error(`A patch must contain between 1 and ${MAX_PATCH_FILES} files.`);
  }

  const seen = new Set<string>();
  let totalBytes = 0;
  const changes: WorkspaceChange[] = [];
  for (const raw of payload.files) {
    if (!raw || typeof raw !== 'object') throw new Error('Each patch file needs a path and complete file content.');
    const file = raw as { path?: unknown; content?: unknown };
    if (typeof file.path !== 'string' || typeof file.content !== 'string') {
      throw new Error('Each patch file needs a path and complete file content.');
    }
    const path = normalizeWorkspacePath(file.path);
    if (seen.has(path)) throw new Error(`The patch contains the same file more than once: ${path}`);
    seen.add(path);
    const bytes = Buffer.byteLength(file.content, 'utf8');
    if (bytes > MAX_FILE_BYTES) throw new Error(`The proposed file exceeds 100 KB: ${path}`);
    totalBytes += bytes;
    if (totalBytes > MAX_PATCH_BYTES) throw new Error('The complete patch exceeds the 220 KB proposal limit.');
    const target = await resolveSafeTarget(path);
    const previousContent = target.exists ? await readFile(target.target, 'utf8') : null;
    changes.push({
      path,
      content: file.content,
      expectedHash: previousContent === null ? null : sha256(previousContent),
      previousContent,
    });
  }

  const id = randomUUID();
  const proposal: PendingWorkspaceProposal = { id, description, createdAt: Date.now(), files: changes };
  pendingProposals.set(id, proposal);
  const view = {
    id,
    kind: 'workspace' as const,
    fullName: 'Local workspace',
    path: changes.map((item) => item.path).join(', '),
    workspacePaths: changes.map((item) => item.path),
    summary: description,
    baseBranch: 'Local workspace',
    originalContent: JSON.stringify(changes.map((item) => ({ path: item.path, content: item.previousContent })), null, 2),
    proposedContent: JSON.stringify(changes.map((item) => ({ path: item.path, content: item.content })), null, 2),
    status: 'pending' as const,
  };
  return { proposal: view };
}

export async function approveWorkspaceProposal(id: string): Promise<{ success: true; paths: string[]; backupId: string }> {
  const proposal = pendingProposals.get(id);
  if (!proposal || Date.now() - proposal.createdAt > PROPOSAL_TTL_MS) {
    pendingProposals.delete(id);
    throw new Error('This workspace proposal is missing or expired. Ask ZUNO to prepare it again.');
  }

  const resolvedFiles = [];
  for (const file of proposal.files) {
    const target = await resolveSafeTarget(file.path);
    const current = target.exists ? await readFile(target.target, 'utf8') : null;
    const currentHash = current === null ? null : sha256(current);
    if (currentHash !== file.expectedHash) {
      throw new Error(`The file changed after the proposal was prepared: ${file.path}. Refresh the proposal before applying it.`);
    }
    resolvedFiles.push({ file, target: target.target, existed: target.exists });
  }

  const backupDirectory = resolve(config.dataDir, 'backups', id);
  await mkdir(backupDirectory, { recursive: true });
  const manifest = resolvedFiles.map(({ file, existed }) => ({ path: file.path, existed, expectedHash: file.expectedHash }));
  await writeFile(resolve(backupDirectory, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  const applied: Array<{ file: WorkspaceChange; target: string; existed: boolean; appliedHash: string }> = [];
  try {
    for (const entry of resolvedFiles) {
      const { file, target, existed } = entry;
      if (existed && file.previousContent !== null) {
        const backupPath = resolve(backupDirectory, ...file.path.split('/'));
        await mkdir(dirname(backupPath), { recursive: true });
        await writeFile(backupPath, file.previousContent, 'utf8');
      }
      const temporary = `${target}.zuno-${id}.tmp`;
      await writeFile(temporary, file.content, { encoding: 'utf8', flag: 'wx' });
      await rename(temporary, target);
      applied.push({ file, target, existed, appliedHash: sha256(file.content) });
    }
  } catch (error) {
    for (const entry of applied.reverse()) {
      try {
        if (entry.existed && entry.file.previousContent !== null) {
          const restorePath = `${entry.target}.zuno-rollback.tmp`;
          await writeFile(restorePath, entry.file.previousContent, 'utf8');
          await rename(restorePath, entry.target);
        } else {
          await rm(entry.target, { force: true });
        }
      } catch {
        // Keep the backup directory for manual recovery if automatic rollback fails.
      }
    }
    throw new Error(error instanceof Error ? `Patch application failed and rollback was attempted: ${error.message}` : 'Patch application failed and rollback was attempted.');
  }

  const appliedProposal: AppliedWorkspaceProposal = {
    ...proposal,
    appliedAt: Date.now(),
    backupDirectory,
    files: proposal.files.map((file, index) => ({ ...file, appliedHash: applied[index].appliedHash })),
  };
  appliedProposals.set(id, appliedProposal);
  pendingProposals.delete(id);
  return { success: true, paths: proposal.files.map((item) => item.path), backupId: id };
}

export async function rollbackWorkspaceProposal(id: string): Promise<{ success: true; paths: string[] }> {
  const proposal = appliedProposals.get(id);
  if (!proposal || Date.now() - proposal.appliedAt > BACKUP_TTL_MS) {
    appliedProposals.delete(id);
    throw new Error('This rollback record is missing or expired.');
  }
  const targets = [];
  for (const file of proposal.files) {
    const target = await resolveSafeTarget(file.path);
    const current = target.exists ? await readFile(target.target, 'utf8') : null;
    if (current === null || sha256(current) !== file.appliedHash) {
      throw new Error(`Rollback stopped because this file was changed after ZUNO applied it: ${file.path}`);
    }
    targets.push({ file, target: target.target });
  }
  for (const { file, target } of targets.reverse()) {
    if (file.previousContent === null) {
      await rm(target, { force: true });
    } else {
      const temporary = `${target}.zuno-rollback.tmp`;
      await writeFile(temporary, file.previousContent, 'utf8');
      await rename(temporary, target);
    }
  }
  appliedProposals.delete(id);
  return { success: true, paths: proposal.files.map((item) => item.path) };
}

export const workspaceAgentTools = [
  {
    type: 'function',
    function: {
      name: 'list_workspace_files',
      description: 'List readable source files inside the configured local ZUNO workspace. Read-only.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_workspace_file',
      description: 'Read a text source file from the configured local ZUNO workspace. Read-only; limited to 100 KB.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Relative path inside the workspace' } },
        required: ['path'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_workspace_changes',
      description: 'Prepare a complete multi-file patch for the configured local workspace. This does not write files. Read the relevant files first, then propose 1 to 8 complete file contents. The user must approve the proposal before it is applied.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Short explanation of the proposed change' },
          files: {
            type: 'array',
            minItems: 1,
            maxItems: MAX_PATCH_FILES,
            items: {
              type: 'object',
              properties: {
                path: { type: 'string', description: 'Relative path inside the workspace' },
                content: { type: 'string', description: 'Complete replacement file content' },
              },
              required: ['path', 'content'],
              additionalProperties: false,
            },
          },
        },
        required: ['description', 'files'],
        additionalProperties: false,
      },
    },
  },
] as const;

export async function executeWorkspaceTool(name: string, rawArgs: unknown): Promise<unknown> {
  const args = typeof rawArgs === 'object' && rawArgs !== null ? rawArgs as Record<string, unknown> : {};
  if (name === 'list_workspace_files') return listWorkspaceFiles();
  if (name === 'read_workspace_file') {
    if (typeof args.path !== 'string') throw new Error('A relative workspace file path is required.');
    return readWorkspaceFile(args.path);
  }
  if (name === 'propose_workspace_changes') return prepareWorkspaceProposal(args);
  throw new Error('Unknown workspace tool.');
}
