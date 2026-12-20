import 'dotenv/config';
import { resolve } from 'node:path';

const numeric = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback;
};

export const config = {
  port: numeric(process.env.PORT, 8787, 1, 65535),
  host: process.env.HOST || '127.0.0.1',
  provider: process.env.AI_PROVIDER || 'ollama',
  apiKey: process.env.AI_API_KEY || '',
  githubToken: process.env.GITHUB_TOKEN || '',
  accessToken: process.env.ZUNO_ACCESS_TOKEN || '',
  baseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  ollamaUrl: (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  model: process.env.AI_MODEL || 'qwen2.5-coder:3b',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  clientOrigins: (process.env.CLIENT_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean),
  dataDir: resolve(process.env.ZUNO_DATA_DIR || '.zuno-data'),
  workspaceDir: resolve(process.env.ZUNO_WORKSPACE_DIR || 'workspace'),
  requestTimeoutMs: numeric(process.env.AI_REQUEST_TIMEOUT_MS, 120000, 5000, 300000),
  maxAgentSteps: numeric(process.env.ZUNO_MAX_AGENT_STEPS, 6, 1, 10),
  maxContextMessages: numeric(process.env.ZUNO_MAX_CONTEXT_MESSAGES, 18, 2, 30),
};
