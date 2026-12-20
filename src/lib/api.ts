import type { ApprovalResponse, AgentActivity, ChatMessage, ChatResponse, HealthResponse, Repository, RepositoryFile, RepositoryTree } from '../types';

const API_URL_KEY = 'zuno:api-base-url';
const API_TOKEN_KEY = 'zuno:api-access-token';

export function getApiBaseUrl(): string {
  try { return localStorage.getItem(API_URL_KEY)?.trim().replace(/\/$/, '') || ''; }
  catch { return ''; }
}

export function setApiBaseUrl(value: string): void {
  const normalized = value.trim().replace(/\/$/, '');
  try {
    if (normalized) localStorage.setItem(API_URL_KEY, normalized);
    else localStorage.removeItem(API_URL_KEY);
  } catch {
    throw new Error('This device cannot save the server address.');
  }
}

export function getApiAccessToken(): string {
  try { return sessionStorage.getItem(API_TOKEN_KEY) || ''; }
  catch { return ''; }
}

export function setApiAccessToken(value: string): void {
  try {
    if (value.trim()) sessionStorage.setItem(API_TOKEN_KEY, value.trim());
    else sessionStorage.removeItem(API_TOKEN_KEY);
  } catch {
    throw new Error('This browser session cannot store the ZUNO access token.');
  }
}

function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? base + path : path;
}

function requestHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getApiAccessToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function readJson<T>(response: Response): Promise<T> {
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data === 'object' && data && 'error' in data ? String(data.error) : 'Request failed.';
    throw new Error(message);
  }
  return data as T;
}

export async function sendChat(messages: ChatMessage[], signal?: AbortSignal): Promise<ChatResponse> {
  const response = await fetch(apiUrl('/api/chat'), {
    method: 'POST',
    headers: requestHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ messages: messages.map(({ role, content }) => ({ role, content })) }),
    signal,
  });
  return readJson<ChatResponse>(response);
}

export async function checkHealth(): Promise<HealthResponse> {
  return readJson<HealthResponse>(await fetch(apiUrl('/api/health')));
}

export async function getMemoryStatus(): Promise<{ turnCount: number; lessonCount: number; latestTurnAt: string | null; lessons: Array<{ id: string; createdAt: string; rating: 'helpful' | 'not_helpful'; lesson: string; note: string }> }> {
  return readJson(await fetch(apiUrl('/api/memory'), { headers: requestHeaders(), cache: 'no-store' }));
}

export async function getEvolutionStatus(): Promise<Record<string, unknown>> {
  return readJson(await fetch(apiUrl('/api/evolution'), { headers: requestHeaders(), cache: 'no-store' }));
}

export async function submitLearningFeedback(turnId: string, rating: 'helpful' | 'not_helpful', note = ''): Promise<{ saved: boolean }> {
  return readJson(await fetch(apiUrl('/api/learning/feedback'), {
    method: 'POST',
    headers: requestHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ turnId, rating, note }),
  }));
}

export async function applyWorkspaceProposal(id: string): Promise<{ success: true; paths: string[]; backupId: string }> {
  return readJson(await fetch(apiUrl('/api/workspace/proposals/' + encodeURIComponent(id) + '/approve'), {
    method: 'POST',
    headers: requestHeaders({ 'Content-Type': 'application/json' }),
  }));
}

export async function rollbackWorkspaceProposal(id: string): Promise<{ success: true; paths: string[] }> {
  return readJson(await fetch(apiUrl('/api/workspace/proposals/' + encodeURIComponent(id) + '/rollback'), {
    method: 'POST',
    headers: requestHeaders({ 'Content-Type': 'application/json' }),
  }));
}

export async function listRepositories(): Promise<Repository[]> {
  const data = await readJson<{ repositories: Repository[] }>(await fetch(apiUrl('/api/github/repos'), { headers: requestHeaders() }));
  return data.repositories;
}

export async function getRepositoryTree(owner: string, repo: string, branch?: string): Promise<RepositoryTree> {
  const query = new URLSearchParams({ owner, repo });
  if (branch) query.set('branch', branch);
  return readJson<RepositoryTree>(await fetch(apiUrl('/api/github/tree?' + query), { headers: requestHeaders() }));
}

export async function getRepositoryFile(owner: string, repo: string, path: string): Promise<RepositoryFile> {
  const query = new URLSearchParams({ owner, repo, path });
  return readJson<RepositoryFile>(await fetch(apiUrl('/api/github/file?' + query), { headers: requestHeaders() }));
}

export async function approveProposal(id: string): Promise<ApprovalResponse> {
  return readJson<ApprovalResponse>(await fetch(apiUrl('/api/github/proposals/' + encodeURIComponent(id) + '/approve'), {
    method: 'POST',
    headers: requestHeaders({ 'Content-Type': 'application/json' }),
  }));
}

export async function getAgentActivity(): Promise<AgentActivity[]> {
  const data = await readJson<{ events: AgentActivity[] }>(await fetch(apiUrl('/api/activity'), { headers: requestHeaders(), cache: 'no-store' }));
  return data.events;
}
