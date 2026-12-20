import { config } from '../config';

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string;
  [key: string]: unknown;
}
export interface ProviderReply {
  assistantMessage: Record<string, unknown>;
  content: string;
  toolCalls: Array<Record<string, unknown>>;
}

export async function requestModel(messages: ProviderMessage[], tools: readonly unknown[]): Promise<ProviderReply> {
  const local = config.provider === 'ollama';
  const endpoint = local ? `${config.ollamaUrl}/api/chat` : `${config.baseUrl}/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!local) headers.Authorization = `Bearer ${config.apiKey}`;
  const body = local
    ? { model: config.model, stream: false, messages, ...(tools.length ? { tools } : {}) }
    : { model: config.model, temperature: 0.2, messages, ...(tools.length ? { tools, tool_choice: 'auto' } : {}) };
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof payload?.error === 'string'
      ? payload.error
      : payload?.error?.message || payload?.message || `Provider returned HTTP ${response.status}.`;
    if (local) throw new Error(`Local Ollama is unavailable or rejected the request at ${config.ollamaUrl}: ${detail}`);
    throw new Error(`AI provider request failed: ${detail}`);
  }
  const message = (local ? payload?.message : payload?.choices?.[0]?.message) as Record<string, unknown> | undefined;
  if (!message || typeof message !== 'object') throw new Error('The AI provider returned an empty response.');
  const calls = Array.isArray(message.tool_calls) ? message.tool_calls as Array<Record<string, unknown>> : [];
  return {
    assistantMessage: message,
    content: typeof message.content === 'string' ? message.content : '',
    toolCalls: calls,
  };
}

export async function checkProviderHealth(): Promise<{
  runtimeAvailable: boolean;
  modelAvailable: boolean;
}> {
  if (config.provider !== 'ollama') {
    return { runtimeAvailable: Boolean(config.apiKey), modelAvailable: Boolean(config.apiKey) };
  }
  try {
    const response = await fetch(`${config.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return { runtimeAvailable: false, modelAvailable: false };
    const payload: any = await response.json().catch(() => ({}));
    const models = Array.isArray(payload?.models) ? payload.models : [];
    const available = models.some((item: any) =>
      item?.name === config.model || item?.model === config.model || item?.name === `${config.model}:latest`
    );
    return { runtimeAvailable: true, modelAvailable: available };
  } catch {
    return { runtimeAvailable: false, modelAvailable: false };
  }
}
