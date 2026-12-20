# ZUNO EVOLVE Architecture

## Product shape

ZUNO EVOLVE is one developer-agent core with two clients:
- Android: a Capacitor application shell for chat, status, and remote control.
- PC: the responsive web workspace served by the same application. A native desktop wrapper can be added later without duplicating the agent core.

The AI runtime and persistent data live on the computer/server that runs the API. Android can use that server over a trusted network connection, or run a supported local model in a future on-device runtime integration.

## Current core modules

- `server/core/provider.ts`: Ollama and OpenAI-compatible chat completion transport.
- `server/core/memory.ts`: atomic JSON persistence for conversations and explicit feedback lessons, plus lightweight relevance retrieval.
- `server/agent/engine.ts`: bounded tool-calling orchestration and truthful capability constraints.
- `server/agent/workspace.ts`: read-only local workspace listing and file reading with path traversal and symlink protection.
- `server/learning/evolution.ts`: feedback-driven lessons and a transparent evolution status endpoint.
- `server/github.ts`: GitHub repository browsing and approval-gated single-file pull request proposals.

## Request flow

1. The client sends a conversation to `POST /api/chat`.
2. The agent retrieves relevant saved experience and injects it as context.
3. The selected model receives a bounded tool set.
4. The agent may inspect GitHub repositories or read files in the configured local workspace.
5. Proposed GitHub changes are shown to the user and require explicit approval before a branch and pull request are created.
6. The response and context are persisted to the local memory store.
7. The user can submit explicit feedback to `POST /api/learning/feedback`; this becomes a reusable lesson for later related tasks.

## Safety boundaries

- The workspace agent tools are read-only.
- Arbitrary shell execution, dependency installation, and project execution are disabled.
- A model cannot modify its own production source code.
- GitHub changes remain approval-gated and are sent through a branch and pull request.
- The local workspace is restricted to `ZUNO_WORKSPACE_DIR`; path traversal and symlink escapes are rejected.
- Credentials remain on the API server and must never be placed in browser variables or committed to Git.

## What "self-improving" means in this release

This release provides persistent experience, retrieval, and feedback-derived lessons. It does not autonomously retrain the foundation model. Model fine-tuning, embeddings, isolated build/test execution, multi-file atomic patches, and native desktop packaging are later milestones and must be evaluated before being enabled.

## Data

Persistent records are stored in `ZUNO_DATA_DIR/memory.json` (default: `.zuno-data/memory.json`). The data directory is excluded from Git. Back it up if you want to retain learning history.
