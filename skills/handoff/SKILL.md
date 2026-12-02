---
name: bridge-handoff
description: Package a research, architecture, planning, or documentation task into the Google Drive mirror and lock it for Gemini App Tasks.
---

# Cloud Task Handoff (to Gemini App Tasks)

Delegate web research, synthesis, documentation, or architecture planning to Gemini in the cloud (Gemini App -> Tasks) to preserve local Antigravity usage limits and leverage a separate harness.

## Steps

1. Sync the latest stripped project files and create a structured brief in `.gemini-bridge/inbox/`:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs handoff \
     --project "$(pwd)" \
     --type "<plan|research|docs|custom>" \
     --title "<short title>" \
     --prompt "<clear task instructions>"
   ```
2. This automatically:
   - Syncs stripped local files to the Google Drive mirror.
   - Writes `.gemini-bridge/inbox/TASK_<timestamp>_<type>.md`.
   - Sets `.gemini-bridge/LOCK.json` to `owner: "cloud"` so local and cloud do not edit simultaneously.
3. Give the user the `geminiAppTaskPrompt` from the command output so they can paste or schedule it in **Gemini App -> Tasks**.
4. Remind the user not to edit the same files locally until they run `bridge-apply` or `bridge-status` after the cloud task finishes.
