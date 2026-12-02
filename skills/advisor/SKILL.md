---
name: bridge-advisor
description: Pack a self-contained context bundle (REPO_MAP + target files + problem statement) for Google AI Studio (Neon xhigh) or NotebookLM to use a third independent quota tier for hard architectural or algorithmic problems.
---

# Self-Contained Advisor Bundle (AI Studio / NotebookLM)

When facing a tough architectural, algorithmic, or debugging problem—or when local Antigravity usage is running low—pack a single self-contained Markdown file to paste into **Google AI Studio** (`Neon xhigh`) or **NotebookLM**.

## Steps

1. Generate the advisor bundle:
   ```bash
   node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs advisor \
     --project "$(pwd)" \
     --files "src/file1.ts,src/file2.ts" \
     --question "<clear architectural or debugging question>"
   ```
   *(If `--files` is omitted, it automatically attaches currently modified git files along with `.gemini-bridge/REPO_MAP.md`.)*
2. Tell the user the path to the generated `.gemini-bridge/inbox/ADVISOR_<timestamp>.md` file so they can paste it into **Google AI Studio (`Neon xhigh`)** or **NotebookLM**.
3. When the user brings back the advisor's recommendation, review it and apply the changes locally with tests.
