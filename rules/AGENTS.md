# Gemini Drive Bridge Rules

When working in a repository configured with `.gemini-bridge/`:

1. **Split Responsibilities Across Environments:**
   - **Gemini App Tasks (Cloud / Google Drive):** Best for web research, synthesis, documentation, architecture/initial planning, and cross-harness code review.
   - **Antigravity (Local):** Best for writing code, refactoring, running tests, terminal execution, and applying/swapping outbox edits.
2. **Never Run Concurrent Edits:**
   - Always check `.gemini-bridge/LOCK.json` (or run `node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs status`) before syncing or editing.
   - If `owner` is `"cloud"`, do not push local overwrites to Drive; pull `.gemini-bridge/outbox/` or `.gemini-bridge/reviews/` first, or ask the user before unlocking.
3. **Outbox Swap Pattern (Drive Cannot Delete Files):**
   - Gemini App Tasks cannot delete files in Google Drive, so cloud-proposed edits arrive as separate complete files under `.gemini-bridge/outbox/<relative-path>`.
   - Inspect diffs first, swap approved files into the repo using the `apply` command, and let the local script clean `.gemini-bridge/outbox/` (which syncs the deletion cleanly back to Drive).
4. **Keep Drive Mirrors Stripped:**
   - Never sync `node_modules/`, `.git/`, `dist/`, `build/`, `.venv/`, or other heavy artifacts into Google Drive. Use `.driveignore`.
