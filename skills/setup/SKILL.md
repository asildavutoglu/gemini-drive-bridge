---
name: bridge-setup
description: Set up two-way Google Drive sync and initialize the .gemini-bridge mirror for the current project. Use when the user wants to connect a project to Gemini App Tasks via Google Drive.
---

# Gemini Drive Bridge Setup

Initialize a stripped Google Drive mirror for the active project so Gemini App Tasks can analyze, plan, and review it in the cloud without syncing `node_modules` or `.git`.

## Steps

1. Run the setup check & initializer:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs setup --project "$(pwd)"
   ```
2. Inspect the JSON output:
   - If `driveAppInstalled` is `false`, tell the user to install Google Drive for Desktop (`brew install --cask google-drive` on macOS) and sign in.
   - If `driveRoot` is `null`, ask the user to open Google Drive for Desktop, sign in, and enable **Mirror files** (recommended for reliable two-way sync) or **Stream files**, or pass `--drive-root <path>`.
3. Once `ok: true`, run the initial stripped sync:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs sync --project "$(pwd)"
   ```
4. Report the Drive mirror path (`Antigravity-Projects/<project>`) and remind the user to connect that folder in **Gemini App -> Tasks** when delegating cloud work.
