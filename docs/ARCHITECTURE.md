# ZUNO EVOLVE Architecture

## Web-first product shape

The responsive website is the primary product surface. It is served by the Node API in local/Docker deployments, and can also be built as static assets for Cloudflare Workers Static Assets. The Android Capacitor shell is a later client of the same API; it does not contain a separate AI brain.

The model runtime, memory, and editable project workspace live on the PC or server that runs the API. A browser on another device connects to that host using the configured API URL and access token.

## Core modules

- `server/core/provider.ts`: Ollama and OpenAI-compatible chat completion transport.
- `server/core/memory.ts`: persistent conversation and feedback memory, relevance retrieval, and reusable lessons.
- `server/agent/engine.ts`: bounded tool-calling orchestration, memory context, and project-tool routing.
- `server/agent/workspace.ts`: confined workspace discovery, safe file reading, multi-file patch proposals, approval, backups, and guarded rollback.
- `server/learning/evolution.ts`: feedback-driven lessons and evolution status.
- `server/github.ts`: GitHub browsing and approval-gated single-file pull request proposals.
- `src/App.tsx`: responsive website, repository browser, chat, memory dashboard, task activity, patch review, and connection settings.

## Local patch lifecycle

1. The agent lists the configured workspace and reads relevant files.
2. It prepares up to eight complete file replacements in a proposal. This step does not write to disk.
3. The website presents the before/after file contents and asks for explicit user approval.
4. On approval, the server verifies that none of the target files changed since proposal creation.
5. The server writes backups under `ZUNO_DATA_DIR/backups/<proposal-id>`, applies the changes, and attempts automatic rollback if an application step fails.
6. For 24 hours, the same in-memory process can roll the patch back, but only when each file still matches the version ZUNO applied.

Proposal records are in memory and expire after one hour. Applied rollback records are also in memory; backup files remain on disk for manual recovery after a server restart.

## Request flow

1. The client sends a conversation to `POST /api/chat`.
2. The agent retrieves related saved experience and user feedback lessons.
3. The selected model receives a bounded tool set.
4. The agent may inspect GitHub or read files in the configured local workspace.
5. Local and GitHub changes are returned as proposals; local changes and GitHub pull requests require explicit approval.
6. The response and context are persisted to local memory.
7. Explicit feedback is saved through `POST /api/learning/feedback`.

## Security boundaries

- API endpoints other than the public health check require `ZUNO_ACCESS_TOKEN` when the server binds to a non-loopback interface.
- The token is sent as a Bearer header and kept in browser session storage, not placed into frontend build variables.
- Keep provider and GitHub credentials only on the API host.
- Workspace paths are restricted to `ZUNO_WORKSPACE_DIR`; absolute paths, traversal, blocked directories, unsupported file types, and symlink paths are rejected.
- Workspace patches require user approval, verify file hashes before applying, and create backups.
- Arbitrary shell execution, dependency installation, and untrusted project execution are disabled.
- The agent does not silently rewrite its own production code.

## Current meaning of self-improvement

This release improves behavior through persistent experience retrieval and explicit feedback lessons. It can prepare and apply user-approved code patches in the configured workspace. It does not automatically retrain its foundation model or execute project test suites. A disposable test laboratory, embeddings, and evaluation harness remain later milestones.

## Website deployment

- Local/Docker: the Node service serves both the website and API.
- Cloudflare Workers Static Assets: static web client only; the API and Ollama remain on a PC or server. Configure the exact website origin in `CLIENT_ORIGIN` or `CLIENT_ORIGINS`.
