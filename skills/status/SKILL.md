---
name: bridge-status
description: Check Google Drive sync status, active cloud/local lock, pending outbox files, and Drive conflict duplicates.
---

# Gemini Drive Bridge Status

Check the health of the two-way Google Drive bridge before starting local or cloud work.

## Steps

1. Run:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs status --project "$(pwd)"
   ```
2. Summarize for the user:
   - Whether Google Drive is mounted and the mirror is accessible.
   - Current lock owner (`none`, `cloud`, or `local`).
   - Any pending files in `pendingOutbox` (ready for `bridge-apply`) or `reviews` / `plans`.
   - Any `driveConflicts` (e.g. `* (1).*` duplicate files) that need cleanup.
