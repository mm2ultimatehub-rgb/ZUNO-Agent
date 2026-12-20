# ZUNO EVOLVE Roadmap

## Foundation (current rebuild branch)
- [x] Shared agent core for PC and Android clients.
- [x] Ollama and OpenAI-compatible provider transport.
- [x] Persistent conversation and feedback memory.
- [x] Relevance-based retrieval for related past tasks.
- [x] Read-only local workspace inspection.
- [x] Existing GitHub review and approval workflow retained.
- [ ] CI run and live device verification.

## Next engineering milestones
1. **Memory v2** — replace keyword retrieval with optional local embeddings and a SQLite-backed index.
2. **Patch engine** — multi-file patch sets, diff validation, branch isolation, and deterministic rollback.
3. **Test laboratory** — run user-approved test profiles in disposable containers/VMs, never in the API process.
4. **Learning evaluator** — benchmark tasks, regression suites, user feedback calibration, and model/provider comparisons.
5. **Desktop packaging** — native Tauri wrapper around the same web client and shared core.
6. **Android experience** — connection onboarding, memory/learning dashboard, background task status, and secure paired-device authentication.
7. **Optional fine-tuning** — curated, consented examples and measurable evaluation before any model update.

No milestone should enable automatic source-code mutation without sandboxing, version control, tests, and a review/rollback path.
