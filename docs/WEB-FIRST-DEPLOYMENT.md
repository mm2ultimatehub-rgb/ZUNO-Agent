# ZUNO EVOLVE — Web-first deployment

The first product surface is the responsive website. The Android wrapper is a later client of the same API and is not required to use the website.

## Local PC website (recommended first run)

1. Install Node.js 22 and Docker Desktop, or install Ollama and Node.js directly.
2. Copy `.env.example` to `.env`.
3. Set a long random `ZUNO_ACCESS_TOKEN`.
4. Run `ollama pull qwen2.5-coder:3b` if Ollama is installed on the PC.
5. Run `npm install`, then `npm run dev`.
6. Open `http://localhost:5173`. Enter the server URL `http://localhost:8787` and the access token in Settings.

For the all-in-one Docker route, set `ZUNO_ACCESS_TOKEN` in `.env`, run `docker compose up -d --build`, then pull the model with `docker compose exec ollama ollama pull qwen2.5-coder:3b`. Open `http://localhost:8787`.

## Use the website from a phone

Connect the phone and PC to the same trusted Wi-Fi network. Find the PC's private LAN IP, for example `192.168.1.20`, then open `http://192.168.1.20:8787` on the phone and enter the server access token.

Only use this over a trusted private network. Do not forward port 8787 to the public internet or share the token. For internet access, put the API behind HTTPS and an authenticated reverse proxy or private VPN. Set `CLIENT_ORIGIN` / `CLIENT_ORIGINS` to the exact website origin.

## Cloudflare Pages website

The repository contains `wrangler.toml` and a manual GitHub Actions deployment workflow. Configure these GitHub values first:

- Secret `CLOUDFLARE_API_TOKEN` with Cloudflare Pages edit permission.
- Secret `CLOUDFLARE_ACCOUNT_ID`.
- Repository variable `CLOUDFLARE_PAGES_PROJECT` set to an existing Pages project name.

Then run **Actions → Deploy ZUNO EVOLVE website → Run workflow** from the chosen branch.

Cloudflare Pages hosts the static web client only. The AI API, local Ollama model, persistent memory, and project workspace still run on a PC or server. Configure the website's server URL and access token in Settings. A Cloudflare Pages deployment does not itself host Ollama.

## Local workspace patches

Put a project inside the configured `ZUNO_WORKSPACE_DIR` (default `workspace/`). ZUNO can list and read supported source files and prepare up to eight file changes in one proposal. Nothing is written until the user reviews and approves the proposal in the website. Each approved patch is backed up; rollback is available only while the affected files have not been changed again.

## Security notes

- The API requires `ZUNO_ACCESS_TOKEN` whenever the server binds to a non-loopback host.
- Keep provider keys and GitHub tokens only in the server environment.
- Workspace paths are confined to the configured workspace; symlinks and blocked directories are rejected.
- Code execution, arbitrary shell commands, package installation, and automatic model self-training remain disabled until a disposable sandbox and evaluation harness are integrated.
