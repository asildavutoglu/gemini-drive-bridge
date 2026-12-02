---
name: bridge-review
description: Export a git diff and review brief to Google Drive so Gemini App Tasks can perform a cross-harness (or adversarial) code review.
---

# Cross-Harness Review (via Gemini App Tasks)

Run a second-harness review of local Antigravity changes using Gemini in the Gemini App Tasks environment — catching bugs that may be missed in the local harness.

## Steps

1. Generate the review bundle and sync it to Google Drive:
   - Standard review of uncommitted changes:
     ```bash
     node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs review --project "$(pwd)"
     ```
   - Adversarial review (or against a specific git ref / staged changes):
     ```bash
     node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs review --project "$(pwd)" --adversarial --base HEAD~1
     ```
2. Give the user the `geminiAppTaskPrompt` from the output to run in **Gemini App -> Tasks**.
3. Once the cloud task finishes, use `bridge-apply` (or inspect `.gemini-bridge/reviews/`) to read the findings and swap in any proposed fixes.
