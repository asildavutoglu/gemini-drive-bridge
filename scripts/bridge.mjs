#!/usr/bin/env node
/**
 * gemini-drive-bridge CLI
 * Zero-dependency Node.js (>=18) helper for two-way Google Drive sync,
 * cloud handoffs to Gemini App Tasks, cross-harness reviews, and outbox file swapping.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const BRIDGE_DIR = ".gemini-bridge";
const SUBDIRS = ["inbox", "outbox", "reviews", "plans", "archive"];
const CONFIG_FILE = "config.json";
const LOCK_FILE = "LOCK.json";

const DEFAULT_IGNORES = [
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".cache",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  ".pytest_cache",
  "target",
  "vendor",
  ".DS_Store",
  "*.log",
  "*.tsbuildinfo",
];

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

function findGoogleDriveApp() {
  if (process.platform === "darwin") {
    return fs.existsSync("/Applications/Google Drive.app");
  }
  return false;
}

function detectDriveRoot(explicitRoot) {
  if (explicitRoot && fs.existsSync(explicitRoot)) {
    return path.resolve(explicitRoot);
  }
  if (process.env.GEMINI_DRIVE_ROOT && fs.existsSync(process.env.GEMINI_DRIVE_ROOT)) {
    return path.resolve(process.env.GEMINI_DRIVE_ROOT);
  }

  if (process.platform === "darwin") {
    const cloudStorage = path.join(os.homedir(), "Library", "CloudStorage");
    if (fs.existsSync(cloudStorage)) {
      const entries = fs.readdirSync(cloudStorage, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.startsWith("GoogleDrive-")) {
          const base = path.join(cloudStorage, entry.name);
          const candidates = ["My Drive", "Drive'ım", "Benim Drive'ım"];
          for (const c of candidates) {
            const full = path.join(base, c);
            if (fs.existsSync(full)) return full;
          }
          // Fallback: first non-hidden directory inside GoogleDrive-*
          const inner = fs.readdirSync(base, { withFileTypes: true }).find(
            (d) => d.isDirectory() && !d.name.startsWith(".")
          );
          if (inner) return path.join(base, inner.name);
        }
      }
    }
    const legacy = "/Volumes/GoogleDrive/My Drive";
    if (fs.existsSync(legacy)) return legacy;
  }

  return null;
}

function loadConfig(projectRoot) {
  const cfgPath = path.join(projectRoot, BRIDGE_DIR, CONFIG_FILE);
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  } catch {
    return null;
  }
}

function saveConfig(projectRoot, cfg) {
  const dir = path.join(projectRoot, BRIDGE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, CONFIG_FILE), JSON.stringify(cfg, null, 2) + "\n");
}

function readLock(dirPath) {
  const lockPath = path.join(dirPath, BRIDGE_DIR, LOCK_FILE);
  if (!fs.existsSync(lockPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch {
    return null;
  }
}

function writeLock(projectRoot, mirrorRoot, lockData) {
  const payload = JSON.stringify(lockData, null, 2) + "\n";
  const localDir = path.join(projectRoot, BRIDGE_DIR);
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, LOCK_FILE), payload);

  if (mirrorRoot && fs.existsSync(mirrorRoot)) {
    const mirrorDir = path.join(mirrorRoot, BRIDGE_DIR);
    fs.mkdirSync(mirrorDir, { recursive: true });
    fs.writeFileSync(path.join(mirrorDir, LOCK_FILE), payload);
  }
}

function clearLock(projectRoot, mirrorRoot) {
  for (const root of [projectRoot, mirrorRoot]) {
    if (!root) continue;
    const lockPath = path.join(root, BRIDGE_DIR, LOCK_FILE);
    if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
  }
}

function loadIgnoreRules(projectRoot) {
  const ignoreFile = path.join(projectRoot, ".driveignore");
  const patterns = [...DEFAULT_IGNORES];
  if (fs.existsSync(ignoreFile)) {
    const lines = fs.readFileSync(ignoreFile, "utf8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      patterns.push(line.replace(/\/+$/, ""));
    }
  }
  return Array.from(new Set(patterns));
}

function isIgnored(relPath, patterns) {
  const parts = relPath.split(path.sep);
  // Always ignore archive inside .gemini-bridge
  if (parts[0] === BRIDGE_DIR && parts[1] === "archive") return true;

  for (const pattern of patterns) {
    if (pattern.startsWith("*.")) {
      const ext = pattern.slice(1);
      if (relPath.endsWith(ext)) return true;
    } else if (parts.includes(pattern) || relPath === pattern) {
      return true;
    }
  }
  return false;
}

function walkFiles(rootDir, patterns, baseDir = rootDir, out = []) {
  if (!fs.existsSync(rootDir)) return out;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    const rel = path.relative(baseDir, full);
    if (isIgnored(rel, patterns)) continue;
    if (entry.isDirectory()) {
      walkFiles(full, patterns, baseDir, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function ensureBridgeDirs(root) {
  for (const sub of SUBDIRS) {
    fs.mkdirSync(path.join(root, BRIDGE_DIR, sub), { recursive: true });
  }
}

function copyFileIfChanged(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) {
    const sStat = fs.statSync(src);
    const dStat = fs.statSync(dst);
    if (sStat.size === dStat.size) {
      const sBuf = fs.readFileSync(src);
      const dBuf = fs.readFileSync(dst);
      if (sBuf.equals(dBuf)) return false;
    }
  }
  fs.copyFileSync(src, dst);
  return true;
}

function detectDriveConflicts(mirrorRoot) {
  if (!mirrorRoot || !fs.existsSync(mirrorRoot)) return [];
  const files = walkFiles(mirrorRoot, [".git", "node_modules"]);
  return files.filter((f) => /\s\(\d+\)\.[^.]+$/.test(f) || /conflict/i.test(path.basename(f)));
}

function cmdSetup(args, projectRoot) {
  const driveAppInstalled = findGoogleDriveApp();
  const driveRoot = detectDriveRoot(args["drive-root"]);
  const projectName = args.name || path.basename(projectRoot);
  const mirrorFolderName = args["mirror-folder"] || "Antigravity-Projects";

  ensureBridgeDirs(projectRoot);

  const driveignorePath = path.join(projectRoot, ".driveignore");
  if (!fs.existsSync(driveignorePath)) {
    const defaultIgnoreSrc = path.join(path.dirname(new URL(import.meta.url).pathname), "driveignore.default");
    if (fs.existsSync(defaultIgnoreSrc)) {
      fs.copyFileSync(defaultIgnoreSrc, driveignorePath);
    } else {
      fs.writeFileSync(driveignorePath, DEFAULT_IGNORES.join("\n") + "\n");
    }
  }

  let mirrorPath = args.mirror ? path.resolve(args.mirror) : null;
  if (!mirrorPath && driveRoot) {
    mirrorPath = path.join(driveRoot, mirrorFolderName, projectName);
  }

  const config = {
    version: 1,
    projectName,
    driveRoot: driveRoot || null,
    mirrorPath: mirrorPath || null,
    updatedAt: new Date().toISOString(),
  };
  saveConfig(projectRoot, config);

  if (mirrorPath) {
    fs.mkdirSync(mirrorPath, { recursive: true });
    ensureBridgeDirs(mirrorPath);
  }

  const result = {
    ok: Boolean(mirrorPath),
    driveAppInstalled,
    driveRoot,
    mirrorPath,
    projectRoot,
    driveignoreCreated: fs.existsSync(driveignorePath),
    nextStep: !driveAppInstalled
      ? "Install Google Drive for Desktop and sign in, then re-run setup."
      : !driveRoot
      ? "Open Google Drive for Desktop, sign in, and enable 'Mirror files' or 'Stream files' in Preferences, then re-run setup."
      : "Mirror initialized. Run `sync` to push stripped project files to Google Drive.",
  };
  console.log(JSON.stringify(result, null, 2));
}

function cmdSync(args, projectRoot) {
  const cfg = loadConfig(projectRoot);
  const mirrorRoot = args.mirror ? path.resolve(args.mirror) : cfg?.mirrorPath;
  if (!mirrorRoot) {
    console.error("ERROR: Mirror path not configured. Run `setup` first.");
    process.exit(1);
  }
  if (!fs.existsSync(mirrorRoot)) {
    console.error(`ERROR: Google Drive mirror path is not accessible: ${mirrorRoot}`);
    process.exit(1);
  }

  const localLock = readLock(projectRoot);
  const mirrorLock = readLock(mirrorRoot);
  const activeLock = mirrorLock || localLock;

  if (activeLock?.owner === "cloud" && !args.force && !args["pull-only"]) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          blockedBy: "cloud-lock",
          lock: activeLock,
          message:
            "Cloud task lock is active. Pull outbox/reviews with `--pull-only` or `apply`, or pass `--force` to override.",
        },
        null,
        2
      )
    );
    process.exit(2);
  }

  ensureBridgeDirs(projectRoot);
  ensureBridgeDirs(mirrorRoot);

  const patterns = loadIgnoreRules(projectRoot);
  let pulled = 0;
  let pushed = 0;
  let deletedFromMirror = 0;

  // 1. Pull cloud-created artifacts (.gemini-bridge/outbox, reviews, plans)
  for (const sub of ["outbox", "reviews", "plans"]) {
    const mSub = path.join(mirrorRoot, BRIDGE_DIR, sub);
    const lSub = path.join(projectRoot, BRIDGE_DIR, sub);
    const mFiles = walkFiles(mSub, [], mSub);
    for (const rel of mFiles) {
      if (copyFileIfChanged(path.join(mSub, rel), path.join(lSub, rel))) {
        pulled++;
      }
    }
  }

  if (!args["pull-only"]) {
    // Generate compact REPO_MAP.md before pushing so Gemini App Tasks saves tokens
    generateRepoMap(projectRoot, patterns);

    // 2. Push stripped local project files to mirror (excluding .gemini-bridge/outbox, reviews, plans)
    const localFiles = walkFiles(projectRoot, patterns, projectRoot);
    const localSet = new Set(localFiles);

    for (const rel of localFiles) {
      if (
        rel.startsWith(`${BRIDGE_DIR}${path.sep}outbox${path.sep}`) ||
        rel.startsWith(`${BRIDGE_DIR}${path.sep}reviews${path.sep}`) ||
        rel.startsWith(`${BRIDGE_DIR}${path.sep}plans${path.sep}`)
      ) {
        continue;
      }
      if (copyFileIfChanged(path.join(projectRoot, rel), path.join(mirrorRoot, rel))) {
        pushed++;
      }
    }

    // 3. Remove deleted local source files from mirror (never touch .gemini-bridge/* in mirror)
    const mirrorFiles = walkFiles(mirrorRoot, patterns, mirrorRoot);
    for (const rel of mirrorFiles) {
      if (rel.startsWith(`${BRIDGE_DIR}${path.sep}`)) continue;
      if (!localSet.has(rel)) {
        fs.unlinkSync(path.join(mirrorRoot, rel));
        deletedFromMirror++;
      }
    }
  }

  const conflicts = detectDriveConflicts(mirrorRoot);
  console.log(
    JSON.stringify(
      {
        ok: true,
        mirrorRoot,
        pulledFromCloud: pulled,
        pushedToCloud: pushed,
        deletedFromMirror,
        conflicts,
      },
      null,
      2
    )
  );
}

function cmdHandoff(args, projectRoot) {
  const cfg = loadConfig(projectRoot);
  const mirrorRoot = cfg?.mirrorPath;
  const type = args.type || "plan";
  const title = args.title || "Cloud Task";
  const promptText = args.prompt || "";

  ensureBridgeDirs(projectRoot);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const briefName = `TASK_${stamp}_${type}.md`;
  const briefRel = path.join(BRIDGE_DIR, "inbox", briefName);

  const briefContent = `# Cloud Task Handoff: ${title}

- **Type:** ${type}
- **Created:** ${new Date().toISOString()}
- **Project:** ${cfg?.projectName || path.basename(projectRoot)}

## Instructions for Gemini App (Tasks)
${promptText || "(Describe the research, architecture, documentation, or analysis goal here.)"}

## Output Rules (Important — Google Drive Cannot Delete Files)
1. **Read \`${BRIDGE_DIR}/REPO_MAP.md\` first** to orient yourself without burning extra tokens.
2. **Do NOT overwrite or attempt to delete existing source files.**
3. Write analysis, architecture plans, or documentation to:
   \`${BRIDGE_DIR}/plans/${stamp}_${type}_PLAN.md\`
4. For any proposed **code or file edits**, write each edited file as a **separate complete file** under:
   \`${BRIDGE_DIR}/outbox/<original-relative-path>\`
   *(Example: to edit \`src/app.ts\`, write the updated version to \`${BRIDGE_DIR}/outbox/src/app.ts\`.)*
5. Write a concise follow-up prompt with strict verification/test checks for local Antigravity to:
   \`${BRIDGE_DIR}/plans/NEXT_AGY_PROMPT.md\`
6. Local Antigravity will inspect \`${BRIDGE_DIR}/outbox/\`, swap the approved files into the repo, and clean up the outbox.
`;

  fs.writeFileSync(path.join(projectRoot, briefRel), briefContent);
  writeLock(projectRoot, mirrorRoot, {
    owner: "cloud",
    type,
    title,
    brief: briefRel,
    lockedAt: new Date().toISOString(),
  });

  if (mirrorRoot && fs.existsSync(mirrorRoot)) {
    cmdSync({ _: ["sync"], force: true }, projectRoot);
  }

  const geminiPrompt = `Access my Google Drive folder "${cfg?.projectName || path.basename(projectRoot)}" and read "${briefRel}". Follow its instructions carefully. Save any proposed file edits as separate complete files inside "${BRIDGE_DIR}/outbox/<relative-path>" (do not try to delete existing files), and save any plan or report inside "${BRIDGE_DIR}/plans/".`;

  console.log(
    JSON.stringify(
      {
        ok: true,
        briefPath: briefRel,
        lockOwner: "cloud",
        geminiAppTaskPrompt: geminiPrompt,
      },
      null,
      2
    )
  );
}

function cmdReview(args, projectRoot) {
  const cfg = loadConfig(projectRoot);
  const mirrorRoot = cfg?.mirrorPath;
  const base = args.base || "HEAD";
  const adversarial = Boolean(args.adversarial);

  let diffText = "";
  let changedFiles = "";
  try {
    if (args.staged) {
      diffText = execFileSync("git", ["diff", "--cached"], { cwd: projectRoot, encoding: "utf8" });
      changedFiles = execFileSync("git", ["diff", "--cached", "--name-status"], {
        cwd: projectRoot,
        encoding: "utf8",
      });
    } else {
      diffText = execFileSync("git", ["diff", base], { cwd: projectRoot, encoding: "utf8" });
      changedFiles = execFileSync("git", ["diff", base, "--name-status"], {
        cwd: projectRoot,
        encoding: "utf8",
      });
    }
  } catch (err) {
    console.error("ERROR: Could not generate git diff:", err.message);
    process.exit(1);
  }

  ensureBridgeDirs(projectRoot);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const diffRel = path.join(BRIDGE_DIR, "inbox", `REVIEW_${stamp}.patch`);
  const reqRel = path.join(BRIDGE_DIR, "inbox", `REVIEW_${stamp}.md`);

  fs.writeFileSync(path.join(projectRoot, diffRel), diffText || "# No diff\n");
  const modeDesc = adversarial
    ? "Adversarial Review — challenge assumptions, look for edge-case bugs, race conditions, security flaws, and architectural regressions."
    : "Cross-Harness Code Review — verify correctness, error handling, edge cases, and adherence to project conventions.";

  const reqContent = `# Cross-Harness Review Request

- **Mode:** ${adversarial ? "Adversarial" : "Standard"}
- **Base:** ${args.staged ? "staged" : base}
- **Generated:** ${new Date().toISOString()}
- **Patch File:** \`${diffRel}\`

## Goal
${modeDesc}

## Changed Files
\`\`\`
${changedFiles.trim() || "(none)"}
\`\`\`

## Output Rules
1. **Read \`${BRIDGE_DIR}/REPO_MAP.md\` first** if you need project-wide context.
2. Write your review findings (severity, file:line, issue, fix) to:
   \`${BRIDGE_DIR}/reviews/REVIEW_${stamp}_FINDINGS.md\`
3. If you propose concrete fixes, write each fixed file as a **separate complete file** under:
   \`${BRIDGE_DIR}/outbox/<original-relative-path>\`
4. Write a short verification checklist prompt for local Antigravity to:
   \`${BRIDGE_DIR}/plans/NEXT_AGY_PROMPT.md\`
`;

  fs.writeFileSync(path.join(projectRoot, reqRel), reqContent);
  writeLock(projectRoot, mirrorRoot, {
    owner: "cloud",
    type: adversarial ? "adversarial-review" : "review",
    brief: reqRel,
    lockedAt: new Date().toISOString(),
  });

  if (mirrorRoot && fs.existsSync(mirrorRoot)) {
    cmdSync({ _: ["sync"], force: true }, projectRoot);
  }

  const geminiPrompt = `Access my Google Drive folder "${cfg?.projectName || path.basename(projectRoot)}" and review "${reqRel}" along with "${diffRel}" and the full source files in the folder. Write your findings to "${BRIDGE_DIR}/reviews/REVIEW_${stamp}_FINDINGS.md", and put any proposed file fixes as separate complete files under "${BRIDGE_DIR}/outbox/<relative-path>".`;

  console.log(
    JSON.stringify(
      {
        ok: true,
        reviewRequest: reqRel,
        patchFile: diffRel,
        lockOwner: "cloud",
        geminiAppTaskPrompt: geminiPrompt,
      },
      null,
      2
    )
  );
}

function cmdApply(args, projectRoot) {
  const cfg = loadConfig(projectRoot);
  const mirrorRoot = cfg?.mirrorPath;

  if (mirrorRoot && fs.existsSync(mirrorRoot)) {
    cmdSync({ _: ["sync"], "pull-only": true }, projectRoot);
  }

  const outboxDir = path.join(projectRoot, BRIDGE_DIR, "outbox");
  const outboxFiles = walkFiles(outboxDir, [], outboxDir);

  if (outboxFiles.length === 0) {
    if (args.unlock) clearLock(projectRoot, mirrorRoot);
    console.log(JSON.stringify({ ok: true, pending: [], applied: [], message: "Outbox is empty." }, null, 2));
    return;
  }

  const dryRun = !args.yes && !args.apply;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const items = [];

  for (const rel of outboxFiles) {
    const outboxFile = path.join(outboxDir, rel);
    const targetFile = path.join(projectRoot, rel);
    const exists = fs.existsSync(targetFile);
    const action = exists ? "REPLACE" : "CREATE";

    if (!dryRun) {
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.copyFileSync(outboxFile, targetFile);

      // Archive locally, then delete from local & mirror outbox (Drive cannot delete, local can!)
      const archiveFile = path.join(projectRoot, BRIDGE_DIR, "archive", stamp, rel);
      fs.mkdirSync(path.dirname(archiveFile), { recursive: true });
      fs.renameSync(outboxFile, archiveFile);

      if (mirrorRoot && fs.existsSync(mirrorRoot)) {
        const mirrorOutboxFile = path.join(mirrorRoot, BRIDGE_DIR, "outbox", rel);
        if (fs.existsSync(mirrorOutboxFile)) {
          fs.unlinkSync(mirrorOutboxFile);
        }
      }
    }

    items.push({ file: rel, action, outboxPath: path.join(BRIDGE_DIR, "outbox", rel) });
  }

  if (!dryRun) {
    clearLock(projectRoot, mirrorRoot);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun,
        count: items.length,
        items,
        message: dryRun
          ? "Preview only. Re-run with `--apply` (or `--yes`) to swap these files into the repo and clean the outbox."
          : "Applied all outbox files, archived originals, cleaned Drive outbox, and released cloud lock.",
      },
      null,
      2
    )
  );
}

function cmdStatus(args, projectRoot) {
  const cfg = loadConfig(projectRoot);
  const driveAppInstalled = findGoogleDriveApp();
  const driveRoot = cfg?.driveRoot || detectDriveRoot(args["drive-root"]);
  const mirrorRoot = cfg?.mirrorPath || null;
  const mirrorExists = Boolean(mirrorRoot && fs.existsSync(mirrorRoot));

  const lock = (mirrorExists && readLock(mirrorRoot)) || readLock(projectRoot);
  const inbox = walkFiles(path.join(projectRoot, BRIDGE_DIR, "inbox"), [], path.join(projectRoot, BRIDGE_DIR, "inbox"));
  const outboxSource = mirrorExists
    ? path.join(mirrorRoot, BRIDGE_DIR, "outbox")
    : path.join(projectRoot, BRIDGE_DIR, "outbox");
  const outbox = walkFiles(outboxSource, [], outboxSource);
  const reviews = walkFiles(path.join(projectRoot, BRIDGE_DIR, "reviews"), [], path.join(projectRoot, BRIDGE_DIR, "reviews"));
  const plans = walkFiles(path.join(projectRoot, BRIDGE_DIR, "plans"), [], path.join(projectRoot, BRIDGE_DIR, "plans"));
  const conflicts = mirrorExists ? detectDriveConflicts(mirrorRoot) : [];

  console.log(
    JSON.stringify(
      {
        configured: Boolean(cfg),
        driveAppInstalled,
        driveRoot,
        mirrorRoot,
        mirrorAccessible: mirrorExists,
        lock: lock || { owner: "none" },
        pendingInbox: inbox,
        pendingOutbox: outbox,
        reviews,
        plans,
        driveConflicts: conflicts,
      },
      null,
      2
    )
  );
}

function extractSymbols(content, ext) {
  const symbols = [];
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    let m;
    if ([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"].includes(ext)) {
      m = line.match(/^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z0-9_$]+)/);
    } else if (ext === ".py") {
      m = line.match(/^(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)/);
    } else if (ext === ".go") {
      m = line.match(/^(?:func|type)\s+(?:\([^)]+\)\s*)?([A-Za-z0-9_]+)/);
    } else if (ext === ".rs") {
      m = line.match(/^(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|trait)\s+([A-Za-z0-9_]+)/);
    } else if (ext === ".md") {
      m = line.match(/^#{1,2}\s+(.+)$/);
    }
    if (m && m[1]) {
      symbols.push(m[1].trim());
      if (symbols.length >= 12) break;
    }
  }
  return symbols;
}

function generateRepoMap(projectRoot, patterns) {
  ensureBridgeDirs(projectRoot);
  const files = walkFiles(projectRoot, patterns, projectRoot)
    .filter((rel) => !rel.startsWith(`${BRIDGE_DIR}${path.sep}`))
    .sort();

  const rows = [];
  for (const rel of files) {
    const full = path.join(projectRoot, rel);
    const stat = fs.statSync(full);
    if (stat.size > 256 * 1024) {
      rows.push(`- \`${rel}\` (${Math.round(stat.size / 1024)} KB, large/binary skipped)`);
      continue;
    }
    const content = fs.readFileSync(full, "utf8");
    const lineCount = content.split(/\r?\n/).length;
    const ext = path.extname(rel).toLowerCase();
    const syms = extractSymbols(content, ext);
    const symStr = syms.length ? ` — ${syms.join(", ")}` : "";
    rows.push(`- \`${rel}\` (${lineCount}L)${symStr}`);
  }

  const mapContent = `# Repository Map

- **Generated:** ${new Date().toISOString()}
- **Files Indexed:** ${files.length}

> Read this map first to locate relevant files before opening full source files.

${rows.join("\n")}
`;
  const mapPath = path.join(projectRoot, BRIDGE_DIR, "REPO_MAP.md");
  fs.writeFileSync(mapPath, mapContent);
  return { mapPath, fileCount: files.length };
}

function cmdMap(projectRoot) {
  const patterns = loadIgnoreRules(projectRoot);
  const { mapPath, fileCount } = generateRepoMap(projectRoot, patterns);
  console.log(JSON.stringify({ ok: true, mapPath: path.relative(projectRoot, mapPath), fileCount }, null, 2));
}

function cmdAdvisor(args, projectRoot) {
  ensureBridgeDirs(projectRoot);
  const patterns = loadIgnoreRules(projectRoot);
  generateRepoMap(projectRoot, patterns);

  const mapText = fs.readFileSync(path.join(projectRoot, BRIDGE_DIR, "REPO_MAP.md"), "utf8");
  let targetFiles = [];
  if (args.files) {
    targetFiles = String(args.files)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    try {
      const changed = execFileSync("git", ["status", "--porcelain"], { cwd: projectRoot, encoding: "utf8" });
      targetFiles = changed
        .split(/\r?\n/)
        .map((l) => l.slice(3).trim())
        .filter((f) => f && !f.startsWith(`${BRIDGE_DIR}/`) && fs.existsSync(path.join(projectRoot, f)));
    } catch {
      // Not a git repo or no changed files
    }
  }

  const sections = [];
  for (const rel of targetFiles) {
    const full = path.join(projectRoot, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    const ext = path.extname(rel).slice(1) || "txt";
    const body = fs.readFileSync(full, "utf8");
    sections.push(`### \`${rel}\`\n\`\`\`${ext}\n${body}\n\`\`\``);
  }

  const question = args.question || args.prompt || "(Describe your architectural, algorithmic, or debugging question here.)";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outRel = args.out || path.join(BRIDGE_DIR, "inbox", `ADVISOR_${stamp}.md`);
  const outAbs = path.resolve(projectRoot, outRel);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const bundle = `# Self-Contained Advisor Context (AI Studio / NotebookLM)

## Problem / Question
${question}

## ${mapText}

## Included Files (${sections.length})
${sections.length ? sections.join("\n\n") : "_No specific files attached; refer to the Repository Map above._"}

## Requested Output
Provide a concrete, step-by-step architectural or algorithmic recommendation, including exact file paths and verification checks to run locally.
`;

  fs.writeFileSync(outAbs, bundle);
  console.log(
    JSON.stringify(
      {
        ok: true,
        advisorBundle: outRel,
        includedFiles: targetFiles,
        bytes: Buffer.byteLength(bundle, "utf8"),
        tip: "Paste this file into Google AI Studio (Neon xhigh) or upload to NotebookLM to use a separate quota tier.",
      },
      null,
      2
    )
  );
}

function ensureGeminiCli() {
  try {
    execFileSync("which", ["gemini"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function cmdCli(args, projectRoot) {
  if (!ensureGeminiCli()) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: "gemini CLI not found",
          fix: "Run `npm install -g @google/gemini-cli` and then run `gemini` once to sign in.",
        },
        null,
        2
      )
    );
    process.exit(1);
  }
  const prompt = args.prompt || args._.slice(1).join(" ");
  if (!prompt) {
    console.error("ERROR: Provide `--prompt \"...\"` for `cli`.");
    process.exit(1);
  }
  const mode = args.mode || "plan";
  const cliArgs = ["-p", prompt, "--approval-mode", mode, "--skip-trust"];
  if (args.model) cliArgs.push("-m", String(args.model));

  try {
    const out = execFileSync("gemini", cliArgs, {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 10 * 1024 * 1024,
    });
    console.log(out);
  } catch (err) {
    console.error("ERROR running gemini CLI:", err.stderr || err.message);
    console.error("Tip: If not authenticated yet, run `gemini` once in your terminal to sign in with Google.");
    process.exit(err.status || 1);
  }
}

function cmdCliReview(args, projectRoot) {
  if (!ensureGeminiCli()) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: "gemini CLI not found",
          fix: "Run `npm install -g @google/gemini-cli` and then run `gemini` once to sign in.",
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const base = args.base || "HEAD";
  const adversarial = Boolean(args.adversarial);
  let diffText = "";
  try {
    diffText = args.staged
      ? execFileSync("git", ["diff", "--cached"], { cwd: projectRoot, encoding: "utf8" })
      : execFileSync("git", ["diff", base], { cwd: projectRoot, encoding: "utf8" });
  } catch (err) {
    console.error("ERROR generating git diff:", err.message);
    process.exit(1);
  }

  if (!diffText.trim()) {
    console.log(JSON.stringify({ ok: true, message: "No git diff to review." }, null, 2));
    return;
  }

  const prompt = adversarial
    ? "Perform an adversarial code review of the git diff provided on stdin. Challenge assumptions, identify edge-case bugs, race conditions, security flaws, and architectural regressions. Cite exact file paths and line numbers."
    : "Review the git diff provided on stdin for correctness, error handling, edge cases, and maintainability. Cite exact file paths and line numbers.";

  const cliArgs = ["-p", prompt, "--approval-mode", "plan", "--skip-trust"];
  if (args.model) cliArgs.push("-m", String(args.model));

  try {
    const out = execFileSync("gemini", cliArgs, {
      cwd: projectRoot,
      input: diffText,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: 10 * 1024 * 1024,
    });

    ensureBridgeDirs(projectRoot);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const reviewRel = path.join(BRIDGE_DIR, "reviews", `CLI_REVIEW_${stamp}.md`);
    fs.writeFileSync(path.join(projectRoot, reviewRel), out);
    console.log(JSON.stringify({ ok: true, savedTo: reviewRel, review: out }, null, 2));
  } catch (err) {
    console.error("ERROR running gemini CLI review:", err.stderr || err.message);
    console.error("Tip: If not authenticated yet, run `gemini` once in your terminal to sign in with Google.");
    process.exit(err.status || 1);
  }
}

function cmdUnlock(projectRoot) {
  const cfg = loadConfig(projectRoot);
  clearLock(projectRoot, cfg?.mirrorPath);
  console.log(JSON.stringify({ ok: true, message: "Lock cleared." }, null, 2));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || "status";
  const projectRoot = path.resolve(args.project || process.cwd());

  switch (cmd) {
    case "setup":
      cmdSetup(args, projectRoot);
      break;
    case "sync":
      cmdSync(args, projectRoot);
      break;
    case "map":
      cmdMap(projectRoot);
      break;
    case "advisor":
      cmdAdvisor(args, projectRoot);
      break;
    case "cli":
      cmdCli(args, projectRoot);
      break;
    case "cli-review":
      cmdCliReview(args, projectRoot);
      break;
    case "handoff":
      cmdHandoff(args, projectRoot);
      break;
    case "review":
      cmdReview(args, projectRoot);
      break;
    case "apply":
      cmdApply(args, projectRoot);
      break;
    case "unlock":
      cmdUnlock(projectRoot);
      break;
    case "status":
      cmdStatus(args, projectRoot);
      break;
    default:
      console.error(`Unknown command: ${cmd}. Use: setup | sync | map | advisor | cli | cli-review | handoff | review | apply | unlock | status`);
      process.exit(1);
  }
}

main();
