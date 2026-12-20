export type ChatRole = 'user' | 'assistant';
export interface ChatMessage { id: string; role: ChatRole; content: string; }
export interface ChangeProposal { id: string; kind?: 'github' | 'workspace'; fullName: string; path: string; workspacePaths?: string[]; summary: string; baseBranch: string; originalContent: string; proposedContent: string; status: 'pending' | 'approved'; pullRequestUrl?: string; pullRequestCreated?: boolean; backupId?: string; rolledBack?: boolean; rollbackError?: string; approvalError?: string; }
export interface ChatResponse { message: string; model: string; provider?: string; toolsUsed?: number; proposals?: ChangeProposal[]; memoryTurnId?: string; }
export interface ApprovalResponse { success: boolean; branch: string; pullRequestUrl: string; pullRequestCreated: boolean; }
export interface HealthResponse { ok: boolean; configured: boolean; runtimeAvailable?: boolean; modelAvailable?: boolean; githubConfigured: boolean; accessProtected?: boolean; model: string; provider?: string; }
export interface Repository { id: number; name: string; fullName: string; description: string | null; private: boolean; defaultBranch: string; language: string | null; url: string; updatedAt: string; }
export interface RepositoryEntry { path: string; sha: string; size: number; }
export interface RepositoryTree { repository: string; branch: string; truncated: boolean; entries: RepositoryEntry[]; }
export interface RepositoryFile { path: string; size: number; content: string; }
export interface AgentActivity { id: number; type: 'task' | 'step' | 'tool' | 'success' | 'error'; title: string; detail: string; timestamp: string; status: 'running' | 'completed' | 'failed' | 'info'; }
