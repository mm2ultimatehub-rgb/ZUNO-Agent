import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { config } from './config';
import { chatRequestSchema, feedbackSchema } from './schemas';
import { githubRouter } from './github';
import { getRecentActivity, recordActivity } from './activity';
import { runAgent } from './agent/engine';
import { checkProviderHealth } from './core/provider';
import { getMemorySnapshot, recordFeedback, recordTurn } from './core/memory';
import { getEvolutionStatus } from './learning/evolution';

const app = express();
app.disable('x-powered-by');
const allowedOrigins = new Set([config.clientOrigin, 'https://localhost', 'http://localhost', 'capacitor://localhost']);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) callback(null, true);
    else callback(new Error('Origin is not allowed by CORS.'));
  },
}));
app.use(express.json({ limit: '512kb' }));
app.use('/api/github', githubRouter);

app.get('/api/activity', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ events: getRecentActivity() });
});

app.get('/api/health', async (_req, res) => {
  const providerHealth = await checkProviderHealth();
  const configured = config.provider === 'ollama'
    ? providerHealth.runtimeAvailable && providerHealth.modelAvailable
    : Boolean(config.apiKey);
  res.json({
    ok: true,
    configured,
    runtimeAvailable: providerHealth.runtimeAvailable,
    modelAvailable: providerHealth.modelAvailable,
    githubConfigured: Boolean(config.githubToken),
    provider: config.provider,
    model: config.model,
  });
});

app.get('/api/memory', async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await getMemorySnapshot());
  } catch {
    res.status(503).json({ error: 'Could not read persistent ZUNO memory.' });
  }
});

app.get('/api/evolution', async (_req, res) => {
  try {
    res.json(await getEvolutionStatus());
  } catch {
    res.status(503).json({ error: 'Could not read the evolution engine status.' });
  }
});

app.post('/api/learning/feedback', async (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Feedback needs a valid turn ID, rating, and optional note.' });
    return;
  }
  try {
    const lesson = await recordFeedback(parsed.data);
    recordActivity('success', 'Learning feedback saved', 'The feedback was stored as a reusable lesson.', 'completed');
    res.status(201).json({ saved: true, lesson });
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Could not save feedback.' });
  }
});

app.post('/api/chat', async (req, res) => {
  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat payload. Messages must contain a role and text.' });
    return;
  }
  if (config.provider !== 'ollama' && !config.apiKey) {
    res.status(503).json({ error: 'AI provider is not configured. Select local Ollama or configure a hosted provider key.' });
    return;
  }

  const taskStartedAt = Date.now();
  const lastPrompt = parsed.data.messages.at(-1)?.content || 'Chat request';
  recordActivity('task', 'New EVOLVE task received', lastPrompt.slice(0, 180), 'running');
  try {
    const result = await runAgent(parsed.data.messages);
    const memoryTurnId = await recordTurn({ messages: parsed.data.messages, answer: result.message });
    recordActivity(
      'success',
      'EVOLVE task completed',
      `Finished in ${Math.max(1, Math.round((Date.now() - taskStartedAt) / 1000))}s · ${result.toolsUsed} tool calls · memory saved.`,
      'completed',
    );
    res.json({ ...result, memoryTurnId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown agent error.';
    recordActivity('error', 'EVOLVE task failed', message, 'failed');
    res.status(502).json({ error: message });
  }
});

const clientDist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
if (existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(resolve(clientDist, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}

app.listen(config.port, config.host, () => {
  console.log(`ZUNO EVOLVE API listening on http://${config.host}:${config.port}`);
  console.log(`AI provider: ${config.provider} · model: ${config.model}`);
  console.log(`Local workspace: ${config.workspaceDir}`);
  console.log(`Persistent memory: ${config.dataDir}`);
});
