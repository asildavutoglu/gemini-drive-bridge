# Gemini Drive Bridge

> A two-way Google Drive sync and cloud-handoff plugin for **Antigravity** (`agy`) and **Gemini App Tasks**, inspired by [`openai/codex-plugin-cc`](https://github.com/openai/codex-plugin-cc).

## Why This Exists

Instead of concentrating all your usage into a single environment, **Gemini Drive Bridge** lets you split work across two separate Google environments using the same subscription:

1. **Gemini App Tasks (Cloud + Google Drive):**
   - Web research, synthesis, and documentation
   - Architecture and initial planning
   - Cross-harness code reviews (catching bugs in a different agent harness that were missed locally)
2. **Antigravity (Local):**
   - Writing code and refactoring
   - Running tests and terminal execution
   - Applying cloud-proposed edits cleanly into your git repository

Because the Gemini App Tasks environment has separate usage limits from Antigravity, you effectively **double your daily/weekly capacity** while getting cross-harness verification for free.

---

## How It Works

```text
Local Repo (with node_modules, .git, tests)
   │
   ├──[.driveignore]──► Stripped Google Drive Mirror (~/Library/CloudStorage/GoogleDrive-.../Antigravity-Projects/<project>)
   │                        │
   │                        ├── .gemini-bridge/inbox/     ◄── Task briefs & git diffs (Antigravity -> Gemini App Tasks)
   │                        ├── .gemini-bridge/plans/     ──► Architecture & research docs (Gemini App Tasks -> Local)
   │                        ├── .gemini-bridge/reviews/   ──► Cross-review findings (Gemini App Tasks -> Local)
   │                        ├── .gemini-bridge/outbox/    ──► Separate edited files (Gemini App Tasks -> Local swap)
   │                        └── .gemini-bridge/LOCK.json  ──► Prevents simultaneous local & cloud edits
```

### Solving Google Drive's Constraints
- **No heavy directories:** `.driveignore` strips `node_modules/`, `.git/`, `dist/`, `build/`, `.venv/`, etc. before syncing to Drive.
- **No simultaneous edit conflicts:** `LOCK.json` tracks whether `local` or `cloud` currently owns the workspace.
- **No-delete workaround:** Gemini App Tasks cannot delete files in Google Drive. Cloud edits are written as separate complete files inside `.gemini-bridge/outbox/<relative-path>`. Local `apply` inspects the diff, swaps the files into your repo, archives originals, and deletes the processed outbox files locally (which syncs the deletion cleanly back to Drive).

---

## Prerequisites

- **Node.js ≥ 18** (zero external npm dependencies)
- **Google Drive for Desktop** configured with two-way sync (**Mirror files** recommended)
- **Antigravity** (`agy`) + **Gemini App** (mobile or web) with **Tasks** enabled

---

## Installation

### 1. Install the Plugin in Antigravity

Clone directly into your Antigravity plugins directory:

```bash
git clone https://github.com/asildavutoglu/gemini-drive-bridge.git ~/.gemini/config/plugins/gemini-drive-bridge
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/`.

### 2. Initialize a Project

Ask Antigravity:
- *"Set up Google Drive two-way sync and initialize the cloud bridge for this project"*

Or run the CLI directly from your project root:

```bash
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs setup --project "$(pwd)"
node ~/.gemini/config/plugins/gemini-drive-bridge/scripts/bridge.mjs sync --project "$(pwd)"
```

---

## Included Skills & Commands

| Skill | CLI Subcommand | Purpose |
| :--- | :--- | :--- |
| `bridge-setup` | `setup` / `sync` | Detects Google Drive, creates `.driveignore`, and initializes the stripped Drive mirror. |
| `bridge-handoff` | `handoff` | Syncs repo, creates `.gemini-bridge/inbox/TASK_*.md`, sets `cloud` lock, and outputs a ready-to-paste Gemini App Tasks prompt. |
| `bridge-review` | `review` | Exports a git diff (`--adversarial`, `--staged`, `--base <ref>`) for cross-harness review in Gemini App Tasks. |
| `bridge-apply` | `apply` | Pulls `.gemini-bridge/outbox/`, previews changes, swaps approved files into the repo (`--apply`), cleans Drive outbox, and unlocks. |
| `bridge-status` | `status` | Checks Drive mount, active lock owner, pending inbox/outbox items, and Drive conflict duplicates. |

---

## Recommended Workflow

1. **Plan / Research in Cloud:** Run `bridge-handoff` -> paste the generated prompt into **Gemini App -> Tasks** -> let Gemini Neon analyze your Drive folder while you are away.
2. **Code Locally:** Run `bridge-apply` to pull the plan (and any outbox files), unlock, and implement/test in **Antigravity**.
3. **Cross-Review:** Run `bridge-review --adversarial` -> let **Gemini App Tasks** review your local diff in a separate harness -> run `bridge-apply` to inspect findings and swap in any fixes.

---

## License

MIT
