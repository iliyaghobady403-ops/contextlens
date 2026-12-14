#!/usr/bin/env node
// contextlens CLI — serve the studio locally or analyze a session file in your terminal.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve, basename } from "node:path";
import { spawn } from "node:child_process";
import { createServer, listen } from "./serve.js";
import { parseSession } from "../src/core/parse.js";
import { tokenize, liveBlocks, findNoise, byKind, KIND_META } from "../src/core/analyze.js";
import { MODELS, getModel, matchModel, costUSD } from "../src/core/models.js";
import { formatTokens as ft, formatUSD } from "../src/core/tokens.js";
import { ignoreFile, agentRules, report } from "../src/core/export.js";
// Friendly errors instead of stack traces (missing files, bad JSON).
const fail = (e) => { console.error("contextlens: " + (e && e.code === "ENOENT" ? "file not found: " + e.path : e && e.code === "EISDIR" ? "expected a file, got a directory" : (e && e.message) || String(e))); process.exit(2); };
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes("--" + n);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const HELP = "contextlens — context window X-ray for AI coding agent sessions\n\nUsage:\n  contextlens                       open the studio at http://localhost:4173\n  contextlens serve [--port N] [--no-open]\n  contextlens analyze <file> [--model ID] [--price USD_PER_M] [--json] [--ignore] [--rules] [--max-tokens N]\n  contextlens demo                 analyze the built-in 142k-token sample session\n  contextlens models\n\nModels: " + MODELS.map((m) => m.id).join(", ") + "\nBuilt by @qyyur — https://t.me/qyyur";

async function serve() {
  const port = await listen(createServer(ROOT), +opt("port", 4173), opt("host", "127.0.0.1"));
  const url = "http://localhost:" + port + "/";
  console.log("contextlens studio running at " + url + "  (Ctrl+C to stop)");
  if (!flag("no-open")) { const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open"; try { spawn(cmd, process.platform === "win32" ? ["/c", "start", url] : [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch {} }
}

async function analyze(file) {
  const s0 = parseSession(await readFile(file, "utf8"));
  // Default the comparison model from the session itself: Codex sessions record their model.
  // Default the comparison model from the session itself (Codex and Claude Code both record it).
  const model = { ...(opt("model") ? getModel(opt("model")) : matchModel(s0.model) || getModel(s0.format === "codex" ? "gpt-5" : "claude-sonnet")) };
  if (opt("model") && !MODELS.some((m) => m.id === opt("model"))) console.error("contextlens: unknown --model " + opt("model") + ", using " + model.name + " (see: contextlens models)");
  if (s0.reportedWindow && !opt("model")) model.window = s0.reportedWindow;
  if (opt("price")) model.input = +opt("price");
  const s = tokenize(s0, model.factor);
  const blocks = liveBlocks(s); const findings = findNoise(blocks);
  const total = blocks.reduce((a, b) => a + b.tokens, 0);
  if (flag("json")) { console.log(report(s, blocks, findings, model)); }
  else if (flag("ignore")) process.stdout.write(ignoreFile(findings));
  else if (flag("rules")) process.stdout.write(agentRules(findings));
  else {
    const pct = (x) => ((x / total) * 100).toFixed(1).padStart(5) + "%";
    console.log("\n  " + basename(file) + "  ·  " + s.format + "  ·  " + s.turns.length + " turns  ·  " + s.compactions.length + " compaction(s)");
    if (s.reportedContext) console.log("  reported by Codex on its last request: " + ft(s.reportedContext) + " input tokens" + (s.model ? " (" + s.model + ")" : ""));
    console.log("  context: " + ft(total) + " / " + ft(model.window) + " tokens (" + ((total / model.window) * 100).toFixed(0) + "% of " + model.name + ")  ·  " + formatUSD(costUSD(total, model)) + " per request\n");
    for (const [k, v] of Object.entries(byKind(blocks)).sort((a, b) => b[1] - a[1])) console.log("  " + KIND_META[k].name.padEnd(22) + ft(v).padStart(7) + pct(v));
    console.log("\n  Top blocks:");
    for (const b of blocks.slice().sort((a, b) => b.tokens - a.tokens).slice(0, 8)) console.log("   " + ft(b.tokens).padStart(7) + pct(b.tokens) + "  " + (b.path || b.label).slice(0, 70));
    if (findings.length) {
      const save = findings.reduce((a, f) => a + f.tokens, 0);
      console.log("\n  Surgery suggestions (up to " + ft(save) + " tokens, " + formatUSD(costUSD(save, model)) + "/request):");
      for (const f of findings) console.log("   [" + f.action.padEnd(8) + "] " + ft(f.tokens).padStart(7) + "  " + f.title);
      console.log("\n  Run with --ignore for a .claudeignore, --rules for CLAUDE.md rules, or open the studio: npx contextlens");
    }
    console.log("");
  }
  const max = opt("max-tokens"); if (max && total > +max) { console.error("contextlens: context " + total + " exceeds --max-tokens " + max); process.exit(1); }
}

const [cmd, a1] = args;
if (flag("help") || cmd === "-h" || cmd === "help") console.log(HELP);
else if (!cmd || cmd === "serve" || cmd.startsWith("--")) await serve();
else if (cmd === "models") for (const m of MODELS) console.log(m.id.padEnd(19) + m.name.padEnd(20) + ft(m.window).padStart(6) + "  $" + m.input + "/M in");
else if (cmd === "analyze" && a1) await analyze(a1);
else if (cmd === "demo") { const { claudeCodeSample } = await import("../src/core/sample.js"); const { writeFile: wf } = await import("node:fs/promises"); const { tmpdir } = await import("node:os"); const p = tmpdir() + "/contextlens-demo-session.jsonl"; await wf(p, claudeCodeSample()); await analyze(p); }
else { console.log(HELP); process.exit(2); }
