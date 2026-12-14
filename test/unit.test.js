import test from "node:test";
import assert from "node:assert/strict";
import { estimateTokens, formatTokens, formatUSD } from "../src/core/tokens.js";
import { parseSession, detectFormat, parseText } from "../src/core/parse.js";
import { tokenize, liveBlocks, growth, findNoise, applySurgery, collapseText, byKind } from "../src/core/analyze.js";
import { squarify, nestedTreemap } from "../src/core/treemap.js";
import { getModel, costUSD, MODELS, matchModel } from "../src/core/models.js";
import { ignoreFile, agentRules, contextPack, report } from "../src/core/export.js";
import { PRESETS, claudeCodeSample } from "../src/core/sample.js";

const J = (...o) => o.map((x) => JSON.stringify(x)).join("\n");

test("token estimator is monotonic, ~4 chars/token for English, denser for non-Latin", () => {
  assert.equal(estimateTokens(""), 0);
  const en = estimateTokens("The quick brown fox jumps over the lazy dog. ".repeat(100));
  assert.ok(en > 800 && en < 1400, "english estimate " + en);
  assert.ok(estimateTokens("سلام دنیا ".repeat(50)) > estimateTokens("hello you ".repeat(50)));
  assert.ok(estimateTokens("abc", 1.5) >= estimateTokens("abc"));
});

test("formatters", () => {
  assert.equal(formatTokens(950), "950");
  assert.equal(formatTokens(1500), "1.5k");
  assert.equal(formatTokens(142226), "142k");
  assert.equal(formatTokens(1048576), "1.05M");
  assert.equal(formatUSD(0.4267), "$0.427");
  assert.equal(formatUSD(12.5), "$12.50");
});

test("cost per model", () => {
  assert.equal(costUSD(1_000_000, getModel("claude-sonnet")), 3);
  assert.equal(getModel("nope").id, "claude-sonnet");
});

test("detects Claude Code JSONL and links tool_use -> tool_result as file reads", () => {
  const t = J(
    { type: "user", sessionId: "s", message: { role: "user", content: "fix bug" } },
    { type: "assistant", sessionId: "s", message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "src/a.ts" } }] } },
    { type: "user", sessionId: "s", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "export const a = 1;" }] } },
    { type: "assistant", sessionId: "s", message: { role: "assistant", content: [{ type: "tool_use", id: "t2", name: "Bash", input: { command: "npm install" } }] } },
    { type: "user", sessionId: "s", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t2", content: [{ type: "text", text: "added 3 packages" }] }] } },
  );
  assert.equal(detectFormat(t).format, "claude-code");
  const s = parseSession(t);
  const blocks = s.turns.flatMap((x) => x.blocks);
  const file = blocks.find((b) => b.kind === "file");
  assert.equal(file.path, "src/a.ts");
  const out = blocks.find((b) => b.kind === "tool_result");
  assert.equal(out.command, "npm install");
  assert.equal(out.text, "added 3 packages");
});

test("Claude Code compaction drops earlier non-persistent blocks", () => {
  const t = J(
    { type: "system", subtype: "init", content: "SYSTEM PROMPT", sessionId: "s" },
    { type: "user", sessionId: "s", message: { role: "user", content: "one" } },
    { type: "assistant", sessionId: "s", message: { role: "assistant", content: [{ type: "text", text: "a".repeat(4000) }] } },
    { type: "summary", summary: "short summary" },
    { type: "user", sessionId: "s", message: { role: "user", content: "two" } },
  );
  const s = tokenize(parseSession(t));
  assert.deepEqual(s.compactions, [2]);
  const live = liveBlocks(s);
  assert.deepEqual(live.map((b) => b.kind), ["system", "summary", "user"]);
  const g = growth(s);
  assert.ok(g[1].tokens > g[2].tokens, "compaction shrinks context");
});

test("parses Codex rollout JSONL (function_call + output, compacted)", () => {
  const t = J(
    { type: "session_meta", payload: { id: "x" } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "migrate" }] } },
    { type: "response_item", payload: { type: "function_call", name: "shell", arguments: JSON.stringify({ command: ["bash", "-lc", "cat yarn.lock"] }), call_id: "c1" } },
    { type: "response_item", payload: { type: "function_call_output", call_id: "c1", output: JSON.stringify({ output: "lock contents", metadata: {} }) } },
    { type: "compacted", payload: { message: "sum" } },
  );
  const s = parseSession(t);
  assert.equal(s.format, "codex");
  const r = s.turns.flatMap((x) => x.blocks).find((b) => b.kind === "tool_result");
  assert.equal(r.command, "cat yarn.lock");
  assert.equal(r.text, "lock contents");
  assert.equal(s.compactions.length, 1);
});

test("parses OpenAI chat messages JSON", () => {
  const s = parseSession(JSON.stringify({ messages: [{ role: "system", content: "sys" }, { role: "user", content: "hi" }, { role: "assistant", content: null, tool_calls: [{ id: "x", function: { name: "read_file", arguments: '{"path":"README.md"}' } }] }, { role: "tool", tool_call_id: "x", content: "# readme" }] }));
  assert.equal(s.format, "openai-chat");
  const b = s.turns.flatMap((x) => x.blocks);
  assert.equal(b[0].persistent, true);
  assert.equal(b.find((x) => x.kind === "file").path, "README.md");
});

test("splits repo dumps by file headers (repomix / gitingest styles)", () => {
  const s = parseText('<file path="a.js">\nconst a=1\n</file>\n<file path="package-lock.json">\n{}\n</file>');
  assert.deepEqual(s.turns[0].blocks.map((b) => b.path), ["a.js", "package-lock.json"]);
  const s2 = parseText("==> src/x.py <==\nprint(1)\n==> src/y.py <==\nprint(2)");
  assert.equal(s2.turns[0].blocks.length, 2);
  const s3 = parseText("just a long prompt\n\nwith paragraphs");
  assert.ok(s3.turns[0].blocks.length >= 1);
});

test("noise rules: lockfile, install log, duplicate read, artifacts, base64", () => {
  const mk = (id, kind, extra) => ({ id, turn: 0, kind, label: id, text: "x", tokens: 100, ...extra });
  const f = findNoise([
    mk("1", "file", { path: "package-lock.json", tokens: 5000 }),
    mk("2", "tool_result", { command: "pnpm add zod" }),
    mk("3", "file", { path: "src/a.ts" }), mk("4", "file", { path: "src/a.ts" }),
    mk("5", "file", { path: "dist/app.js" }),
    mk("6", "tool_result", { text: "A".repeat(500), command: "cat logo" }),
  ]);
  const rules = f.map((x) => x.rule).sort();
  assert.deepEqual(rules, ["artifact", "base64", "duplicate-read", "install-log", "lockfile"]);
  assert.equal(f[0].rule, "lockfile", "sorted by tokens");
  assert.equal(f.find((x) => x.rule === "duplicate-read").blockIds[0], "3", "earlier copy is stale");
});

test("surgery: exclude and collapse reduce tokens; keep is identity", () => {
  const text = Array.from({ length: 500 }, (_, i) => "line " + i + " of a very noisy install log").join("\n");
  const blocks = [{ id: "a", kind: "tool_result", text, tokens: estimateTokens(text) }, { id: "b", kind: "user", text: "hi", tokens: 5 }];
  const keep = applySurgery(blocks, new Map());
  assert.equal(keep.saved, 0);
  const col = applySurgery(blocks, new Map([["a", "collapse"]]));
  assert.ok(col.after < col.before / 5);
  assert.match(col.blocks[0].text, /lines collapsed by contextlens/);
  const ex = applySurgery(blocks, new Map([["a", "exclude"]]));
  assert.equal(ex.after, 5);
  assert.equal(collapseText("a\nb"), "a\nb");
});

test("squarified treemap: rects fill the box, areas proportional, no overflow", () => {
  const items = [6, 6, 4, 3, 2, 2, 1].map((v, i) => ({ id: i, value: v }));
  const r = squarify(items, 0, 0, 600, 400);
  assert.equal(r.length, 7);
  const area = r.reduce((s, x) => s + x.w * x.h, 0);
  assert.ok(Math.abs(area - 240000) < 1e-6);
  for (const x of r) {
    assert.ok(x.x >= -1e-9 && x.y >= -1e-9 && x.x + x.w <= 600 + 1e-6 && x.y + x.h <= 400 + 1e-6);
    assert.ok(Math.abs(x.w * x.h - (x.value / 24) * 240000) < 1e-6);
  }
  assert.deepEqual(squarify([], 0, 0, 10, 10), []);
  const n = nestedTreemap([{ id: "a", children: [{ id: 1, value: 3 }] }, { id: "b", children: [{ id: 2, value: 1 }, { id: 3, value: 1 }] }], 0, 0, 400, 300);
  assert.equal(n.groups.length, 2); assert.equal(n.leaves.length, 3);
});

test("flagship sample: ~142k tokens, npm install + package-lock ≈ 62%", () => {
  const s = tokenize(parseSession(claudeCodeSample()));
  const live = liveBlocks(s);
  const total = live.reduce((a, b) => a + b.tokens, 0);
  assert.ok(total > 138000 && total < 146000, "total " + total);
  const f = findNoise(live);
  const big = f.filter((x) => x.rule === "lockfile" || x.rule === "install-log").reduce((a, x) => a + x.tokens, 0);
  assert.ok(Math.abs(big / total - 0.62) < 0.02, "share " + big / total);
  assert.ok(s.compactions.length === 1 && s.turns.length >= 10);
  const plan = new Map(); for (const x of f) for (const id of x.blockIds) plan.set(id, x.action);
  const r = applySurgery(live, plan);
  assert.ok(r.saved / r.before > 0.6);
});

test("every preset parses and yields findings", () => {
  for (const p of PRESETS) {
    const s = tokenize(parseSession(p.make()));
    assert.ok(s.turns.length >= 1, p.id);
    assert.ok(findNoise(liveBlocks(s)).length >= 1, p.id);
    assert.ok(Object.keys(byKind(liveBlocks(s))).length >= 1);
  }
});

test("exports: ignore file, agent rules, context pack, json report", () => {
  const f = [{ rule: "lockfile", pattern: "package-lock.json", tokens: 1 }, { rule: "install-log", tokens: 1 }];
  const ig = ignoreFile(f);
  assert.match(ig, /^package-lock\.json$/m); assert.match(ig, /node_modules\//);
  const rules = agentRules(f);
  assert.match(rules, /Never read lockfiles/); assert.match(rules, /tail -20/);
  const pack = contextPack([{ kind: "user", label: "User", text: "code \x60\x60\x60 fence" }], { before: 10, after: 5, model: "X" });
  assert.match(pack, /Context pack/); assert.equal((pack.match(/\x60\x60\x60\n/g) || []).length, 1 + 0 + 1 - 1 + 1);
  const s = tokenize(parseSession(PRESETS[0].make()));
  const live = liveBlocks(s);
  const j = JSON.parse(report(s, live, findNoise(live), getModel("gpt-5")));
  assert.equal(j.tool, "contextlens"); assert.equal(j.window, 400000); assert.ok(!("text" in j.blocks[0]));
});

// Codex tool outputs can carry inline images/audio as base64. They must be
// counted by pixel size, not by the length of the base64 payload.
test("codex inline images are counted by size, not base64 length", async () => {
  const { parseSession } = await import("../src/core/parse.js");
  const { tokenize, liveBlocks } = await import("../src/core/analyze.js");
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1280, 0); ihdr.writeUInt32BE(800, 4);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([0, 0, 0, 13]), Buffer.from("IHDR"), ihdr, Buffer.alloc(4)]);
  const b64 = png.toString("base64") + "A".repeat(400000); // payload length must not matter
  const lines = [
    { type: "session_meta", payload: { id: "x", model: "gpt-6.3-astra" } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "look at this" }] } },
    { type: "response_item", payload: { type: "custom_tool_call", call_id: "c1", name: "exec", input: "screenshot" } },
    { type: "response_item", payload: { type: "custom_tool_call_output", call_id: "c1", output: [{ type: "input_text", text: "done" }, { type: "input_image", image_url: "data:image/png;base64," + b64 }] } },
    { type: "event_msg", payload: { type: "token_count", info: { model_context_window: 258400, last_token_usage: { input_tokens: 2000 } } } },
  ];
  const s = parseSession(lines.map((l) => JSON.stringify(l)).join("\n"));
  assert.equal(s.format, "codex");
  assert.equal(s.model, "gpt-6.3-astra");
  assert.equal(s.reportedWindow, 258400);
  tokenize(s);
  const total = liveBlocks(s).reduce((a, b) => a + b.tokens, 0);
  // 1280x800 image ~= 1365 tokens; base64 length would have been ~100k chars.
  assert.ok(total < 3000, "total " + total);
  assert.ok(total > 1000, "total " + total);
});

test("model strings from Dec 2026 logs map to current reference rows", () => {
  assert.equal(matchModel("gpt-6.3-astra").window, 1050000);
  assert.equal(matchModel("openai/gpt-6.2-sol").id, "gpt-6.2-sol");
  assert.equal(matchModel("claude-sonnet-5-5").input, 2);
  assert.equal(matchModel("claude-opus-4-7-20260301").id, "claude-opus-5-5");
  assert.equal(matchModel("claude-sonnet-4-5-20250929").id, "claude-sonnet");
  assert.equal(matchModel("gemini-4-argon").id, "gemini-4-carbon");
  assert.equal(matchModel("some-new-model"), undefined);
  assert.equal(getModel("nope").id, "claude-sonnet");
  const line = (o) => JSON.stringify(o);
  const log = [
    line({ type: "user", sessionId: "s", uuid: "u1", message: { role: "user", content: "hi" } }),
    line({ type: "assistant", sessionId: "s", uuid: "u2", message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "hello" }] } }),
  ].join("\n");
  assert.equal(parseSession(log).model, "claude-opus-5-5");
});

test("CLI: missing files and bad input give a one-line error and exit 2", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = (...a) => spawnSync(process.execPath, ["bin/contextlens.js", ...a], { encoding: "utf8" });
  const r = run("analyze", "/definitely/missing.jsonl");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^contextlens: file not found: /);
  assert.doesNotMatch(r.stderr, /    at /);
});
