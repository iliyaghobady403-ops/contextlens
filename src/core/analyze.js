import { estimateTokens } from "./tokens.js";

const LOCKFILES = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|uv\.lock|composer\.lock|Gemfile\.lock|go\.sum|pubspec\.lock|Podfile\.lock|flake\.lock)$/;
const ARTIFACTS = /(^|\/)(node_modules|dist|build|out|\.next|\.nuxt|coverage|vendor|target|__pycache__|\.venv|\.turbo|\.cache)\//;
const MINIFIED = /\.(min\.(js|css)|map|bundle\.js|chunk\.js)$/;
const INSTALL = /\b(npm|pnpm|yarn|bun)\s+(i|install|add|ci|update)\b|\bpip3?\s+install\b|\buv\s+(pip|sync|add)\b|\bpoetry\s+(install|add)\b|\bcargo\s+(build|install|update)\b|\bapt(-get)?\s+install\b|\bbrew\s+install\b|\bgo\s+(mod\s+download|get)\b|\bbundle\s+install\b/;
const TESTS = /\b(npm|pnpm|yarn|bun)\s+(run\s+)?test\b|\bpytest\b|\bvitest\b|\bjest\b|\bgo\s+test\b|\bcargo\s+test\b|\bmvn\s+test\b|\bgradle\w*\s+test\b/;
const BASE64 = /[A-Za-z0-9+/=]{400,}/;

export const KIND_META = {
  system: { name: "System / instructions", color: "#64748b" },
  user: { name: "User turns", color: "#22d3ee" },
  assistant: { name: "Assistant", color: "#818cf8" },
  tool_call: { name: "Tool calls", color: "#a3a3a3" },
  tool_result: { name: "Tool output", color: "#f59e0b" },
  file: { name: "Files read", color: "#34d399" },
  summary: { name: "Compaction summaries", color: "#f472b6" },
};

export function tokenize(session, factor = 1) {
  for (const t of session.turns) for (const b of t.blocks) { let img = 0;
      const text = b.text.replace(/\u0000IMG:(\d+)\u0000/g, (_, n) => { img += Number(n); return ""; });
      b.tokens = estimateTokens(text, factor) + img + (b.kind === "tool_call" ? 8 : 4);
      if (img) b.imageTokens = img; }
  return session;
}

// Blocks live in the context window after turn "upto" (inclusive), honouring compactions:
// a compaction drops every earlier non-persistent block and replaces it with its summary.
export function liveBlocks(session, upto = session.turns.length - 1) {
  let live = [];
  for (const t of session.turns) {
    if (t.index > upto) break;
    if (session.compactions.includes(t.index)) live = live.filter((b) => b.persistent);
    live.push(...t.blocks);
  }
  return live;
}

export function growth(session) {
  return session.turns.map((t) => ({ turn: t.index, title: t.title, tokens: liveBlocks(session, t.index).reduce((s, b) => s + b.tokens, 0), compaction: session.compactions.includes(t.index) }));
}

export function byKind(blocks) {
  const m = {};
  for (const b of blocks) m[b.kind] = (m[b.kind] || 0) + b.tokens;
  return m;
}

export function blockPath(b) {
  if (b.path) return b.path;
  const m = (b.command || "").match(/(?:cat|less|head|tail|sed -n [^ ]+)\s+([\w./-]+\.\w+)/);
  return m ? m[1] : null;
}

// Noise findings: each one is a concrete, reversible surgery suggestion.
export function findNoise(blocks) {
  const out = [];
  const total = blocks.reduce((s, b) => s + b.tokens, 0) || 1;
  const push = (rule, title, bs, action, why, pattern) => {
    const tokens = bs.reduce((s, b) => s + b.tokens, 0);
    if (!tokens) return;
    out.push({ id: rule + ":" + bs.map((b) => b.id).join(","), rule, title, blockIds: bs.map((b) => b.id), tokens, share: tokens / total, action, why, pattern });
  };
  const seen = new Map();
  for (const b of blocks) {
    if (b.kind !== "file" && b.kind !== "tool_result") continue;
    const p = blockPath(b);
    const cmd = b.command || "";
    if (p && LOCKFILES.test(p)) push("lockfile", "Lockfile read: " + p.split("/").pop(), [b], "exclude", "Lockfiles are machine-generated; agents almost never need them in context.", p.split("/").pop());
    else if (p && ARTIFACTS.test(p)) push("artifact", "Build/vendor artifact: " + p, [b], "exclude", "Generated or vendored output — read the source instead.", p.match(ARTIFACTS)[2] + "/");
    else if (p && MINIFIED.test(p)) push("minified", "Minified/bundled file: " + p.split("/").pop(), [b], "exclude", "Minified code is token-dense and unreadable.", "*." + p.split(".").slice(-2).join("."));
    else if (INSTALL.test(cmd)) push("install-log", "Install log: " + cmd.slice(0, 60), [b], "collapse", "Dependency install output is noise; keep only the last lines (errors/summary).", null);
    else if (TESTS.test(cmd) && b.tokens > 1500) push("test-log", "Verbose test output: " + cmd.slice(0, 50), [b], "collapse", "Keep failures and the summary, drop passing-test spam.", null);
    else if (BASE64.test(b.text)) push("base64", "Base64 / binary blob in " + (p || b.label), [b], "exclude", "Encoded blobs burn tokens and carry no reasoning value.", null);
    else if (b.tokens > 12000) push("huge-output", "Huge tool output (" + b.label.slice(0, 50) + ")", [b], "collapse", "Over 12k tokens in a single output — collapse to head and tail.", null);
    if (p && b.kind === "file") {
      if (seen.has(p)) push("duplicate-read", "Duplicate read: " + p, [seen.get(p)], "exclude", "The same file was read again later; the earlier copy is stale.", null);
      seen.set(p, b);
    }
  }
  return out.sort((a, b) => b.tokens - a.tokens);
}

export function collapseText(text, keep = 12) {
  const lines = text.split("\n");
  if (lines.length <= keep * 2 + 1) return text;
  return [...lines.slice(0, keep), "… [" + (lines.length - keep * 2) + " lines collapsed by contextlens] …", ...lines.slice(-keep)].join("\n");
}

// plan: Map blockId -> "keep" | "exclude" | "collapse"
export function applySurgery(blocks, plan, factor = 1) {
  let before = 0, after = 0;
  const kept = [];
  for (const b of blocks) {
    before += b.tokens;
    const a = plan.get(b.id) || "keep";
    if (a === "exclude") continue;
    if (a === "collapse") {
      const text = collapseText(b.text);
      const tokens = estimateTokens(text, factor) + 4;
      after += tokens; kept.push({ ...b, text, tokens, collapsed: true });
    } else { after += b.tokens; kept.push(b); }
  }
  return { before, after, saved: before - after, blocks: kept };
}
