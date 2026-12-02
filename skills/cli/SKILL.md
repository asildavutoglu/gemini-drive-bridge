---
name: bridge-cli
description: Run @google/gemini-cli directly from the terminal (headless, no browser or Drive copy-paste needed) for second-opinion tasks or adversarial code reviews, just like codex-plugin-cc.
---

# Gemini CLI Direct Execution (No Copy-Paste)

Invoke `@google/gemini-cli` (`gemini -p`) directly in headless mode from Antigravity to get a separate-quota second opinion or code review without opening the Gemini App or syncing to Google Drive.

## Prerequisites

- `@google/gemini-cli` installed (`npm install -g @google/gemini-cli`) and signed in once via `gemini` in Terminal.

## Steps

- **Run a read-only (`plan`) or edit task directly via CLI:**
  ```bash
  node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs cli \
    --project "$(pwd)" \
    --mode plan \
    --prompt "<task or question>"
  ```
- **Run a direct cross-harness code review on local git diff:**
  ```bash
  node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs cli-review \
    --project "$(pwd)" \
    --adversarial
  ```
- If `gemini` reports an authentication error, ask the user to run `gemini` once in their Terminal to complete Google OAuth sign-in.
