# Gemini Drive Bridge

[![Version](https://img.shields.io/badge/version-1.2.0-blue.svg)](https://github.com/asildavutoglu/gemini-drive-bridge/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-orange.svg)](#)

> **Double your Gemini usage limits and run cross-harness code reviews** by bridging local **Antigravity** (`agy`) with **Gemini App Tasks (Google Drive)**, **Google AI Studio (`Neon xhigh`)**, and **headless `@google/gemini-cli`** — inspired by [`openai/codex-plugin-cc`](https://github.com/openai/codex-plugin-cc).

---

## Why This Exists

Instead of burning through a single environment's daily/weekly quota, **Gemini Drive Bridge** lets you split work across independent environments:

| Mode | Environment | Best For | Quota Pool |
| :--- | :--- | :--- | :--- |
| **1. Local Antigravity** | Antigravity (`agy`) | Coding, refactoring, running tests, applying outbox swaps | Antigravity quota |
| **2. Cloud Drive Bridge** | Gemini App **Tasks** + Google Drive | Web research, synthesis, docs, architecture, cross-harness review | Gemini App quota |
| **3. Headless CLI (`codex-plugin-cc` style)** | `@google/gemini-cli` (`gemini -p`) | Instant terminal second-opinions & git diff reviews (no copy-paste) | `GEMINI_API_KEY` / AI Studio |
| **4. Advisor Bundle** | Google AI Studio (`Neon xhigh`) / NotebookLM | Hard architectural or algorithmic bottlenecks | AI Studio daily quota |

---

## Architecture

```text
Local Repo (with node_modules, .git, tests)
   │
   ├──[.driveignore]──► Stripped Google Drive Mirror (Antigravity-Projects/<project>)
   │                        │
   │                        ├── .gemini-bridge/REPO_MAP.md   ──► Compact symbol/file index (saves tokens)
   │                        ├── .gemini-bridge/inbox/        ◄── Task briefs, git diffs & advisor bundles
   │                        ├── .gemini-bridge/plans/        ──► Architecture plans & NEXT_AGY_PROMPT.md
   │                        ├── .gemini-bridge/reviews/      ──► Cross-review & CLI review findings
   │                        ├── .gemini-bridge/outbox/       ──► Separate edited files (cloud -> local swap)
   │                        └── .gemini-bridge/LOCK.json     ──► Prevents simultaneous local & cloud edits
   │
   └──[Headless CLI]──► gemini -p "..." --approval-mode plan  ──► Instant terminal review (no Drive needed)
```

### Solving Google Drive's Constraints
- **No heavy directories:** `.driveignore` strips `node_modules/`, `.git/`, `dist/`, `build/`, `.venv/`, etc. before syncing to Drive so SSD I/O stays fast.
- **No simultaneous edit conflicts:** `LOCK.json` tracks whether `local` or `cloud` currently owns the workspace.
- **No-delete workaround:** Gemini App Tasks cannot delete files in Google Drive. Cloud edits are written as separate complete files inside `.gemini-bridge/outbox/<relative-path>`. Local `apply` previews diffs, swaps files into your repo, archives originals, and deletes the processed outbox files locally (which syncs the deletion cleanly back to Drive).

---

## Installation

### 1. Install the Antigravity Plugin

```bash
git clone https://github.com/asildavutoglu/gemini-drive-bridge.git ~/.gemini/config/plugins/gemini-drive-bridge
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/`.

### 2. Optional Prerequisites (Pick What You Use)

- **For Headless CLI (`bridge-cli`):**
  ```bash
  npm install -g @google/gemini-cli
  export GEMINI_API_KEY="your-ai-studio-key"
  ```
  *(If you previously ran `gemini` with individual Google OAuth and hit the deprecation notice, set `"selectedType": "gemini-api-key"` in `~/.gemini/settings.json`.)*

- **For Two-Way Google Drive Sync (`bridge-setup` / `handoff` / `review` / `apply`):**
  - Install **Google Drive for Desktop** (`brew install --cask google-drive` on macOS) and enable **Mirror files** in Preferences.

---

## Included Skills & CLI Reference

| Skill | CLI Subcommand | Purpose |
| :--- | :--- | :--- |
| `bridge-setup` | `setup` / `sync` | Detects Google Drive, creates `.driveignore`, generates `REPO_MAP.md`, and initializes the stripped Drive mirror. |
| `bridge-handoff` | `handoff` | Syncs repo, creates `.gemini-bridge/inbox/TASK_*.md`, sets `cloud` lock, and requests `NEXT_AGY_PROMPT.md` with verification checks. |
| `bridge-review` | `review` | Exports a git diff (`--adversarial`, `--staged`, `--base <ref>`) for cross-harness review in Gemini App Tasks. |
| `bridge-apply` | `apply` | Pulls `.gemini-bridge/outbox/`, previews changes, swaps approved files into the repo (`--apply`), cleans Drive outbox, and unlocks. |
| `bridge-advisor` | `advisor` / `map` | Packs `REPO_MAP.md` + key files into a single self-contained Markdown bundle for **Google AI Studio (`Neon xhigh`)** or **NotebookLM**. |
| `bridge-cli` | `cli` / `cli-review` | Runs `@google/gemini-cli` (`gemini -p`) directly in the terminal—zero copy-paste, `codex-plugin-cc`-style headless execution & diff review. |
| `bridge-status` | `status` | Checks Drive mount, active lock owner, pending inbox/outbox items, and Drive conflict duplicates. |

---

## Quick Examples

```bash
# 1. Initialize Google Drive bridge in any project
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs setup --project "$(pwd)"
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs sync --project "$(pwd)"

# 2. Run an instant headless adversarial review via Gemini CLI (no Drive/browser needed)
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs cli-review --project "$(pwd)" --adversarial

# 3. Pack a self-contained context bundle for AI Studio (Neon xhigh)
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs advisor --project "$(pwd)" --question "Optimize state sync"

# 4. Apply separate edited files written by Gemini App Tasks in .gemini-bridge/outbox/
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs apply --project "$(pwd)" --apply
```

---

## Community Tips

- **macOS Gemini Desktop Direct Folder:** When sitting at your Mac, Gemini Desktop Tasks can select a local folder directly without Drive sync; use Drive Bridge for mobile/remote access or `.driveignore` stripping.
- **GitHub Custom MCP (`gemini.google.com`):** If you connect Gemini directly to GitHub via Custom MCP and hit 8-hour disconnects, disable *"reset token every 8 hours"* in your GitHub MCP app settings.

---

## License

[MIT](./LICENSE)
