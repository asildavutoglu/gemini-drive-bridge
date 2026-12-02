---
name: bridge-apply
description: Pull and inspect separate edited files written by Gemini App Tasks in .gemini-bridge/outbox/, swap them into the local repo, and clean up the outbox.
---

# Apply Cloud Outbox Edits

Because Gemini App Tasks cannot delete files in Google Drive, cloud edits are saved as separate complete files in `.gemini-bridge/outbox/<relative-path>`. This skill previews and swaps them cleanly into your local repository.

## Steps

1. Preview pending outbox files and any review reports:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs apply --project "$(pwd)"
   ```
2. Inspect each listed file in `.gemini-bridge/outbox/` against the local target (using `git diff --no-index <local> <outbox>` or `read_file`) to verify correctness and ensure no unintended regressions.
3. Once verified (or approved by the user), swap them in, archive the originals, clean `.gemini-bridge/outbox/` in both local and Drive, and release the cloud lock:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs apply --project "$(pwd)" --apply
   ```
4. Run the project's test suite locally to verify everything passes.
