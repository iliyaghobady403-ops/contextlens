// Normalises Claude Code JSONL, OpenAI Codex rollout JSONL, OpenAI/Chat-Completions JSON,
// Cursor/plain-text exports and "repo dump" text into one session model:
//   { format, turns: [{ index, title, blocks: [Block] }], compactions: [turnIndex] }
// Block: { id, turn, kind, label, text, path?, tool?, command?, persistent? }
// kinds: system | user | assistant | tool_call | tool_result | file | summary

const READ_TOOLS = /^(read|read_file|view|cat|open_file|readfile|str_replace_based_edit_tool)$/i;

function partsToText(content) {
  if (content == null) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === "string" ? c : c.text ?? c.content ?? (c.type === "image" ? "[image]" : JSON.stringify(c)))).map((x) => (typeof x === "string" ? x : partsToText(x))).join("\n");
  if (typeof content === "object") return content.text ?? JSON.stringify(content);
  return String(content);
}

function describeTool(name, input) {
  let args = input;
  if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = { raw: args }; } }
  args = args || {};
  const path = args.file_path || args.path || args.filename || args.target_file || args.notebook_path;
  let command = args.command || args.cmd || args.raw;
  if (Array.isArray(command)) command = command.join(" ").replace(/^bash -lc /, "");
  const pattern = args.pattern || args.query || args.url;
  const detail = path || command || pattern || "";
  return { path, command, label: detail ? name + " · " + String(detail).slice(0, 80) : name };
}

class Builder {
  constructor(format) { this.format = format; this.turns = []; this.compactions = []; this.seq = 0; this.calls = new Map(); }
  turn(title) { const t = { index: this.turns.length, title: (title || "Turn " + (this.turns.length + 1)).slice(0, 90), blocks: [] }; this.turns.push(t); return t; }
  cur() { return this.turns[this.turns.length - 1] || this.turn("Session start"); }
  add(kind, label, text, extra = {}) {
    if (!text && kind !== "tool_call") return null;
    const t = this.cur();
    const b = { id: "b" + ++this.seq, turn: t.index, kind, label, text: text || "", ...extra };
    t.blocks.push(b);
    return b;
  }
  call(id, name, input) {
    const d = describeTool(name, input);
    if (id) this.calls.set(id, { name, ...d });
    this.add("tool_call", d.label, typeof input === "string" ? input : JSON.stringify(input ?? {}), { tool: name, command: d.command, path: d.path });
  }
  result(id, text, fallbackName) {
    const c = (id && this.calls.get(id)) || { name: fallbackName || "tool", label: fallbackName || "tool output" };
    const isFile = c.path && READ_TOOLS.test(c.name);
    this.add(isFile ? "file" : "tool_result", isFile ? c.path : c.label, text, { tool: c.name, path: c.path, command: c.command });
  }
  compact(summary) {
    const t = this.turn("Compaction");
    this.compactions.push(t.index);
    this.add("summary", "Compaction summary", summary || "[context compacted]");
  }
  done() { return { format: this.format, turns: this.turns.filter((t) => t.blocks.length), compactions: this.compactions }; }
}

function parseClaudeCode(objs) {
  const B = new Builder("claude-code");
  for (const o of objs) {
    if (o.type === "summary" || o.isCompactSummary || (o.type === "system" && o.subtype === "compact_boundary")) {
      B.compact(o.summary || partsToText(o.message?.content) || o.content);
      continue;
    }
    if (o.type === "system") { B.add("system", o.subtype === "init" ? "System prompt" : "System · " + (o.subtype || "message"), partsToText(o.content ?? o.message?.content), { persistent: o.subtype === "init" }); continue; }
    const msg = o.message || o;
    const role = msg.role || o.type;
    const content = msg.content;
    if (role === "user") {
      const arr = Array.isArray(content) ? content : [{ type: "text", text: partsToText(content) }];
      const texts = arr.filter((c) => c.type === "text" && c.text);
      if (texts.length) B.turn(texts[0].text.split("\n")[0]);
      for (const c of arr) {
        if (c.type === "tool_result") B.result(c.tool_use_id, partsToText(c.content));
        else if (c.type === "text") B.add("user", "User", c.text);
      }
    } else if (role === "assistant") {
      const arr = Array.isArray(content) ? content : [{ type: "text", text: partsToText(content) }];
      for (const c of arr) {
        if (c.type === "text") B.add("assistant", "Assistant", c.text);
        else if (c.type === "thinking") B.add("assistant", "Thinking", c.thinking);
        else if (c.type === "tool_use") B.call(c.id, c.name, c.input);
      }
    }
  }
  return B.done();
}

function parseCodex(objs) {
  const B = new Builder("codex");
  for (const o of objs) {
    const p = o.payload || o;
    const type = o.type === "response_item" || o.type === "compacted" ? (o.type === "compacted" ? "compacted" : p.type) : o.type;
    if (type === "compacted") { B.compact(p.message || partsToText(p.content)); continue; }
    if (type === "message") {
      const text = partsToText(p.content);
      if (p.role === "user") {
        if (/^<(environment_context|user_instructions)/.test(text.trim())) { B.add("system", "Environment / AGENTS.md", text, { persistent: true }); continue; }
        B.turn(text.split("\n")[0]);
        B.add("user", "User", text);
      } else if (p.role === "developer" || p.role === "system") B.add("system", "Developer instructions", text, { persistent: true });
      else B.add("assistant", "Assistant", text);
    } else if (type === "function_call" || type === "custom_tool_call" || type === "local_shell_call") {
      B.call(p.call_id || p.id, p.name || "shell", p.arguments ?? p.input ?? p.action);
    } else if (type === "function_call_output" || type === "custom_tool_call_output" || type === "local_shell_call_output") {
      let out = p.output;
      if (typeof out === "string") { try { const j = JSON.parse(out); out = j.output ?? out; } catch {} }
      B.result(p.call_id, partsToText(out));
    } else if (type === "reasoning") {
      const s = partsToText(p.summary);
      if (s) B.add("assistant", "Reasoning summary", s);
    }
  }
  return B.done();
}

function parseChat(messages, format = "openai-chat") {
  const B = new Builder(format);
  for (const m of messages) {
    const text = partsToText(m.content);
    if (m.role === "system" || m.role === "developer") B.add("system", "System prompt", text, { persistent: true });
    else if (m.role === "user") { B.turn(text.split("\n")[0]); B.add("user", "User", text); }
    else if (m.role === "assistant") {
      if (text) B.add("assistant", "Assistant", text);
      for (const tc of m.tool_calls || []) B.call(tc.id, tc.function?.name || tc.name, tc.function?.arguments ?? tc.arguments);
    } else if (m.role === "tool" || m.role === "function") B.result(m.tool_call_id, text, m.name);
  }
  return B.done();
}

const HEADERS = [
  /^={3,}>?\s*(?:FILE:?\s*)?([^\s=<>][^=<>]*?)\s*<?={3,}\s*$/,
  /^==> (.+?) <==\s*$/,
  /^<file\s+(?:path|name)="([^"]+)"[^>]*>\s*$/,
  /^(?:File|FILE|Path):\s+(\S+)\s*$/,
  /^-{3,}\s+(\S+\.\w+)\s+-{3,}\s*$/,
  /^#{2,4}\s+\x60?([\w./-]+\.\w{1,8})\x60?\s*$/,
];

export function parseText(text, format = "text") {
  const B = new Builder(format);
  B.turn("Pasted context");
  const lines = text.split(/\r?\n/);
  let cur = null, buf = [], pre = [];
  const flush = () => { if (cur) B.add("file", cur, buf.join("\n").replace(/<\/file>\s*$/, ""), { path: cur }); else if (pre.join("").trim()) B.add("user", "Preamble", pre.join("\n")); };
  for (const line of lines) {
    let m = null;
    for (const re of HEADERS) { m = line.match(re); if (m) break; }
    if (m) { flush(); if (!cur) pre = []; cur = m[1].trim(); buf = []; continue; }
    (cur ? buf : pre).push(line);
  }
  flush();
  const s = B.done();
  if (s.turns.length && s.turns[0].blocks.length === 1 && s.turns[0].blocks[0].label === "Preamble") {
    // no file headers: split into ~paragraph chunks so the treemap is still useful
    const B2 = new Builder(format); B2.turn("Pasted context");
    const chunks = text.split(/\n{2,}/); let acc = "", k = 0;
    for (const c of chunks) { acc += c + "\n\n"; if (acc.length > 4000) { B2.add("user", "Chunk " + ++k, acc); acc = ""; } }
    if (acc.trim()) B2.add("user", "Chunk " + ++k, acc);
    return B2.done();
  }
  return s;
}

export function detectFormat(text) {
  const t = text.trimStart();
  if (t.startsWith("{") || t.startsWith("[")) {
    let objs = null;
    try { const j = JSON.parse(t); objs = j; } catch {
      objs = [];
      for (const line of t.split(/\r?\n/)) { const l = line.trim(); if (!l) continue; try { objs.push(JSON.parse(l)); } catch { objs = null; break; } }
    }
    if (objs) {
      if (!Array.isArray(objs)) objs = objs.messages || objs.conversation || objs.items || [objs];
      const first = objs.slice(0, 50);
      if (first.some((o) => o && (o.type === "response_item" || o.type === "session_meta" || o.payload))) return { format: "codex", objs };
      if (first.some((o) => o && (o.sessionId || o.uuid || o.parentUuid !== undefined || (o.message && (o.type === "user" || o.type === "assistant"))))) return { format: "claude-code", objs };
      if (first.some((o) => o && o.role)) return { format: "openai-chat", objs };
      if (first.some((o) => o && (o.type === "user" || o.type === "assistant"))) return { format: "claude-code", objs };
    }
  }
  return { format: "text", objs: null };
}

export function parseSession(text) {
  const { format, objs } = detectFormat(text);
  if (format === "codex") return parseCodex(objs);
  if (format === "claude-code") return parseClaudeCode(objs);
  if (format === "openai-chat") return parseChat(objs);
  return parseText(text);
}
