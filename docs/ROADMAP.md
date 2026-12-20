# ZUNO EVOLVE Roadmap

## Foundation and web-first release
- [x] Shared agent core for PC website and Android client shell.
- [x] Ollama and OpenAI-compatible provider transport.
- [x] Persistent conversation memory and explicit feedback lessons.
- [x] Retrieval of relevant previous tasks.
- [x] Read-only local workspace inspection.
- [x] Multi-file workspace patch proposals (up to eight files).
- [x] User approval before local patch application.
- [x] Per-proposal backups and guarded rollback.
- [x] Token protection for remotely bound API servers.
- [x] Cloudflare Pages deployment workflow and Docker local hosting.
- [ ] Run CI after the latest feature set and verify Android wrapper separately.

## Next engineering milestones
1. **Test laboratory** — execute user-approved test profiles in disposable containers with resource/time limits, no host mounts beyond the selected project, and network disabled by default.
2. **Patch validation** — parse/format checks, diff quality checks, and project-specific test plans before approval.
3. **Memory v2** — optional local embeddings and SQLite vector retrieval; retain export/import and deletion controls.
4. **Learning evaluator** — benchmark tasks, regression suites, feedback calibration, and model/provider comparisons.
5. **Desktop packaging** — native Tauri wrapper around the responsive website and shared core.
6. **Android client** — connection onboarding, remote task status, memory dashboard, secure pairing, and signed APK pipeline.
7. **Optional fine-tuning** — curated, consented examples and measurable evaluation before any model update.

No milestone should enable automatic source-code mutation or production self-rewrites without sandboxing, version control, regression tests, and a review/rollback path.
