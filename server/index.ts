import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import cors from 'cors';
import { config } from './config';
import { chatRequestSchema, feedbackSchema } from './schemas';
import { githubRouter } from './github';
import { getRecentActivity, recordActivity } from './activity';
import { runAgent } from './agent/engine';
import { checkProviderHealth } from './core/provider';
import { getMemorySnapshot, recordFeedback, recordTurn } from './core/memory';
import { approveWorkspaceProposal, rollbackWorkspaceProposal } from './agent/workspace';
import { getEvolutionStatus } from './learning/evolution';

const app = express();
app.disable('x-powered-by');
const allowedOrigins = new Set([config.clientOrigin, ...config.clientOrigins, 'https://localhost', 'http://localhost', 'capacitor://localhost']);
app.use((req, res, next) => {
  const origin = req.get('origin');
  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  if (!origin || origin === ownOrigin) {
    next();
    return;
  }
  cors({
    origin: (candidate, callback) => {
      if (!candidate || allowedOrigins.has(candidate)) callback(null, candidate || false);
      else callback(null, false);
    },
  })(req, res, next);
});
app.use(express.json({ limit: '512kb' }));

function tokenMatches(candidate: string, expected: string): boolean {
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
function requireApiAccess(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/health') {
    next();
    return;
  }
  const externalBind = !['127.0.0.1', 'localhost', '::1'].includes(config.host);
  if (!config.accessToken) {
    if (externalBind) {
      res.status(503).json({ error: 'Remote API access is disabled until ZUNO_ACCESS_TOKEN is configured on the server.' });
      return;
    }
    next();
    return;
  }
  const authorization = req.header('authorization') || '';
  const candidate = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!candidate || !tokenMatches(candidate, config.accessToken)) {
    res.status(401).json({ error: 'A valid ZUNO access token is required.' });
    return;
  }
  next();
}
app.use('/api', requireApiAccess);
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
    accessProtected: Boolean(config.accessToken) || ['127.0.0.1', 'localhost', '::1'].includes(config.host),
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

app.post('/api/workspace/proposals/:id/approve', async (req, res) => {
  try {
    const result = await approveWorkspaceProposal(req.params.id);
    recordActivity('success', 'Local patch applied', result.paths.join(', '), 'completed');
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not apply workspace patch.';
    res.status(message.includes('changed after') ? 409 : 400).json({ error: message });
  }
});

app.post('/api/workspace/proposals/:id/rollback', async (req, res) => {
  try {
    const result = await rollbackWorkspaceProposal(req.params.id);
    recordActivity('success', 'Local patch rolled back', result.paths.join(', '), 'completed');
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not roll back workspace patch.';
    res.status(message.includes('changed after') ? 409 : 400).json({ error: message });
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
  console.log(`ZUNO EVOLVE website/API listening on http://${config.host}:${config.port}`);
  console.log(`AI provider: ${config.provider} · model: ${config.model}`);
  console.log(`Local workspace: ${config.workspaceDir}`);
  console.log(`Persistent memory: ${config.dataDir}`);
  if (!config.accessToken && !['127.0.0.1', 'localhost', '::1'].includes(config.host)) {
    console.warn('Remote API endpoints are disabled until ZUNO_ACCESS_TOKEN is configured.');
  }
});
