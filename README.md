# ZUNO EVOLVE

A local-first AI software engineering workspace for Android and PC. One agent core powers the responsive PC web workspace and the Android Capacitor shell.

## What is included

- Local AI through Ollama by default; optional OpenAI-compatible hosted providers.
- Persistent conversation memory stored on the API host.
- Retrieval of related earlier tasks as additional context.
- Explicit feedback lessons that influence future related tasks.
- GitHub repository browsing and reviewable, approval-gated single-file pull requests.
- Read-only local workspace inspection with path traversal and symlink protections.
- Bounded tool calling, request limits, activity events, and a health endpoint.
- Android APK workflow for the Capacitor client.

## What is not enabled

ZUNO EVOLVE does not silently rewrite its own production code, execute arbitrary shell commands, install project dependencies, or run untrusted project code. Workspace inspection is read-only. GitHub proposals require user approval and create a branch and pull request. The current learning system stores and retrieves experience; it does not automatically train a foundation model.

## Requirements

- Node.js 22+
- Ollama installed locally (recommended) and a model such as `qwen2.5-coder:3b`
- Optional GitHub fine-grained token for repository browsing and approved pull requests

## Start

```bash
npm install
cp .env.example .env
ollama pull qwen2.5-coder:3b
npm run dev
```

Open the web client at `http://localhost:5173`. The API listens on `http://127.0.0.1:8787`.

For a production-style local run:

```bash
npm run build
npm start
```

## Android

Build the web client and sync it into the Capacitor Android project:

```bash
npm run mobile:sync
npx cap add android
```

The GitHub Actions workflow can build a debug APK. The Android app is a client shell; the AI API and local model run on the configured computer/server.

In the app settings, enter the API server URL. For a phone connecting to a PC on the same Wi-Fi, use the PC's LAN address and allow access only on the trusted private network. For remote access, use HTTPS and authentication/reverse-proxy protection; do not expose the unauthenticated development server to the public internet.

## Environment

See `.env.example`. Important values:

- `AI_PROVIDER=ollama`
- `OLLAMA_URL=http://127.0.0.1:11434`
- `AI_MODEL=qwen2.5-coder:3b`
- `GITHUB_TOKEN` (optional; server-side only)
- `ZUNO_WORKSPACE_DIR=workspace`
- `ZUNO_DATA_DIR=.zuno-data`

Place a project inside the configured workspace folder to let ZUNO list and read its supported text source files.

## API

- `GET /api/health`: provider and model status.
- `POST /api/chat`: agent chat and bounded tool orchestration.
- `GET /api/activity`: recent agent activity.
- `GET /api/memory`: persistent memory counters and recent lessons.
- `GET /api/evolution`: evolution capabilities and current limits.
- `POST /api/learning/feedback`: store explicit helpful/not-helpful feedback.
- `/api/github/*`: repository browsing and approval-gated proposals.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).

## License

MIT. See [LICENSE](LICENSE).
