# ZUNO EVOLVE

A web-first, local-first AI software engineering workspace. The responsive website is the primary interface for PC and phone browsers; the Android Capacitor shell is a later companion client of the same API.

## Current capabilities

- Local AI through Ollama by default; optional OpenAI-compatible hosted providers.
- Persistent conversation memory with related-task retrieval.
- Explicit feedback lessons that influence future related tasks.
- GitHub repository browsing and approval-gated single-file pull requests.
- Local workspace source inspection.
- Multi-file local patch proposals (up to eight files) with stale-file detection.
- Explicit approval before local changes are applied.
- Per-proposal backups and guarded rollback.
- Token-protected API access when bound to a network interface.
- Responsive website, Docker deployment, and optional Cloudflare Workers Static Assets static-site deployment.

## Honest limitations

ZUNO EVOLVE does not autonomously retrain its foundation model. Project code execution, arbitrary shell commands, dependency installation, and untrusted project execution are disabled. The current learning system persists experience and user feedback. The AI proposes code changes; the user reviews and approves them before application.

## Requirements

- Node.js 22+
- Ollama and a coding model such as `qwen2.5-coder:3b` (recommended for local/offline use)
- Optional GitHub fine-grained token for repository browsing and approved pull requests

## Start locally

```bash
npm install
cp .env.example .env
ollama pull qwen2.5-coder:3b
npm run dev
```

Open `http://localhost:5173`. The API listens on `http://127.0.0.1:8787`. In website Settings, enter `http://localhost:8787`. A local loopback server does not require an access token, but remote/network access does.

## Run the website and AI API with Docker

Copy `.env.example` to `.env`, set a long random `ZUNO_ACCESS_TOKEN`, then run:

```bash
docker compose up -d --build
docker compose exec ollama ollama pull qwen2.5-coder:3b
```

Open `http://localhost:8787` and enter the same token in Settings. The container persists model files, conversation memory, and the workspace in named/local volumes.

## Use from a phone

With the phone and PC on the same trusted Wi-Fi network, open `http://PC-LAN-IP:8787` on the phone and enter the access token. Do not expose this plain-HTTP setup to the public internet. For remote use, put the API behind HTTPS and an authenticated reverse proxy or private VPN.

## Deploy the public website to Cloudflare Workers Static Assets

The website build is static and can be deployed separately from the AI API:

1. Create a Cloudflare Workers Static Assets project.
2. Add GitHub secret `CLOUDFLARE_API_TOKEN`.
3. Add GitHub secret `CLOUDFLARE_ACCOUNT_ID`.
4. No separate Pages project variable is required; `wrangler.toml` supplies the Worker name.
5. Run the GitHub Actions workflow **Deploy ZUNO EVOLVE website**.

Cloudflare Workers Static Assets hosts only the website. Ollama, API, memory, and workspace remain on your PC or server. Set the API URL and access token in website Settings. See [web deployment guide](docs/WEB-FIRST-DEPLOYMENT.md).

## Environment

See `.env.example`. Keep all credentials server-side:
- `AI_PROVIDER`, `AI_API_KEY`, `AI_BASE_URL`
- `OLLAMA_URL`, `AI_MODEL`
- `GITHUB_TOKEN`
- `ZUNO_ACCESS_TOKEN`
- `CLIENT_ORIGIN`, `CLIENT_ORIGINS`
- `ZUNO_WORKSPACE_DIR`, `ZUNO_DATA_DIR`

## API endpoints

- `GET /api/health` — provider status (public health endpoint).
- `POST /api/chat` — agent and bounded tool orchestration.
- `GET /api/activity` — recent agent activity.
- `GET /api/memory` — memory counts and recent lessons.
- `GET /api/evolution` — evolution capabilities and limitations.
- `POST /api/learning/feedback` — save explicit feedback.
- `POST /api/workspace/proposals/:id/approve` — apply an approved local patch.
- `POST /api/workspace/proposals/:id/rollback` — restore a backed-up patch if files have not changed again.
- `/api/github/*` — repository browsing and approval-gated GitHub changes.

## Architecture and roadmap

- [Architecture](docs/ARCHITECTURE.md)
- [Web-first deployment](docs/WEB-FIRST-DEPLOYMENT.md)
- [Roadmap](docs/ROADMAP.md)

## License

MIT. See [LICENSE](LICENSE).
