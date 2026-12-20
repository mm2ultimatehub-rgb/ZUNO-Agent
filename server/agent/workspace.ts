import { mkdir, readdir, readFile, lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { config } from '../config';

const blockedDirectories = new Set(['.git', 'node_modules', '.zuno-data', 'dist', 'build', '.next', 'vendor']);
const textExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.txt', '.py', '.kt', '.java', '.xml', '.yaml', '.yml', '.toml', '.css', '.html', '.sh', '.gradle', '.properties', '.sql']);
const MAX_FILE_BYTES = 100_000;

function assertInside(root: string, target: string): void {
  const rel = relative(root, target);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error('The requested path is outside the configured ZUNO workspace.');
  }
}

async function workspaceRoot(): Promise<string> {
  await mkdir(config.workspaceDir, { recursive: true });
  return realpath(resolve(config.workspaceDir));
}

async function safeTarget(input: string): Promise<{ root: string; target: string }> {
  if (!input || input.length > 500 || input.includes('\0')) throw new Error('Invalid workspace path.');
  const root = await workspaceRoot();
  const target = resolve(root, input);
  assertInside(root, target);
  const metadata = await lstat(target);
  if (metadata.isSymbolicLink()) throw new Error('Symbolic links are not available to the agent workspace.');
  const actual = await realpath(target);
  assertInside(root, actual);
  return { root, target: actual };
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

export async function listWorkspaceFiles(): Promise<{ root: string; files: Array<{ path: string; size: number }> }> {
  const root = await workspaceRoot();
  const files: Array<{ path: string; size: number }> = [];
  await walk(root, root, files, 0);
  return { root, files };
}

export async function readWorkspaceFile(path: string): Promise<{ path: string; size: number; content: string }> {
  const { root, target } = await safeTarget(path);
  const metadata = await lstat(target);
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > MAX_FILE_BYTES) {
    throw new Error('The workspace file must be a regular text file no larger than 100 KB.');
  }
  const extension = target.slice(target.lastIndexOf('.')).toLowerCase();
  if (!textExtensions.has(extension)) throw new Error('This file type is not enabled for workspace reading.');
  const content = await readFile(target, 'utf8');
  return { path: relative(root, target).split(sep).join('/'), size: metadata.size, content };
}

export const workspaceAgentTools = [
  {
    type: 'function',
    function: {
      name: 'list_workspace_files',
      description: 'List readable source files inside the configured local ZUNO workspace. This tool is read-only.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_workspace_file',
      description: 'Read a text source file from the configured local ZUNO workspace. This tool is read-only and limited to 100 KB.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Relative path inside the workspace' } },
        required: ['path'],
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
  throw new Error('Unknown workspace tool.');
}
