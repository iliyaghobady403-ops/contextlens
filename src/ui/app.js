import { parseSession } from "../core/parse.js";
import { tokenize, liveBlocks, growth, byKind, findNoise, applySurgery, KIND_META } from "../core/analyze.js";
import { nestedTreemap } from "../core/treemap.js";
import { MODELS, getModel, matchModel, costUSD } from "../core/models.js";
import { formatTokens as ft, formatUSD } from "../core/tokens.js";
import { contextPack, ignoreFile, agentRules, report } from "../core/export.js";
import { PRESETS } from "../core/sample.js";
import { toast, download, copy, palette, helpDialog, isTyping, initTheme, onDropFile, esc } from "./kit.js";

const $ = (s) => document.querySelector(s);
const S = { session: null, name: "", model: getModel("claude-sonnet"), price: null, turn: 0, plan: new Map(), sel: null, q: "", hidden: new Set(), preset: null, playing: null };
let view = {};

function load(text, name, presetId = null) {
  const s = parseSession(text);
  if (!s.turns.length) { toast("Nothing to analyze in " + name); return; }
  S.session = s; S.name = name; S.preset = presetId; S.plan = new Map(); S.sel = null; S.turn = s.turns.length - 1;
  // Codex sessions: compare against a GPT model instead of the Claude default.
  if (!S.userPickedModel) {
    const m = matchModel(s.model) || (s.format === "codex" && S.model.family === "anthropic" ? getModel("gpt-5") : null);
    if (m) { S.model = m; $("#model").value = S.model.id; $("#price").value = S.model.input; }
  }
  retokenize();
  $("#scrub").max = s.turns.length - 1; $("#scrub").value = S.turn;
  if (presetId) history.replaceState(null, "", "#" + presetId);
  renderPresets(); render();
}

function retokenize() { tokenize(S.session, S.model.factor); }
const price = () => (S.price ?? S.model.input);
const cost = (t) => costUSD(t, { input: price() });

function compute() {
  const blocks = liveBlocks(S.session, S.turn);
  const findings = findNoise(blocks);
  const surgery = applySurgery(blocks, S.plan, S.model.factor);
  view = { blocks, findings, surgery, total: surgery.before, grow: growth(S.session) };
}

function render() { compute(); renderStats(); renderLegend(); renderMap(); renderInspector(); renderFindings(); renderTimeline(); }

function renderPresets() {
  $("#presets").innerHTML = PRESETS.map((p) => '<button data-p="' + p.id + '" aria-pressed="' + (S.preset === p.id) + '">' + esc(p.name) + "<kbd>" + p.key + "</kbd></button>").join("");
}

function renderStats() {
  const { total, surgery, blocks } = view; const w = S.model.window;
  const pct = Math.min(100, (total / w) * 100);
  const sv = surgery.saved, svp = total ? (sv / total) * 100 : 0;
  $("#stats").innerHTML =
    '<div class="stat"><div class="k">Context window</div><div class="v">' + ft(total) + ' <small>/ ' + ft(w) + " tokens</small></div><div class=\"bar\"><i style=\"width:" + pct.toFixed(1) + "%;" + (pct > 85 ? "background:var(--bad)" : "") + '"></i></div></div>' +
    '<div class="stat"><div class="k">Input cost per request</div><div class="v">' + formatUSD(cost(total)) + ' <small>' + esc(S.model.name) + "</small></div><div class=\"s\">" + formatUSD(cost(total) * 100) + " per 100 agent steps at this size</div></div>" +
    '<div class="stat"><div class="k">After surgery</div><div class="v" style="color:var(--accent)">' + ft(surgery.after) + ' <small>−' + svp.toFixed(0) + "%</small></div><div class=\"s\">saves " + ft(sv) + " tokens · " + formatUSD(cost(sv)) + " per request</div></div>" +
    '<div class="stat"><div class="k">Session</div><div class="v">' + blocks.length + ' <small>blocks · turn ' + (S.turn + 1) + "/" + S.session.turns.length + "</small></div><div class=\"s\">" + esc(S.name) + " · " + S.session.format + " · " + S.session.compactions.length + " compaction(s)</div></div>";
}

function renderLegend() {
  const k = byKind(view.blocks);
  $("#legend").innerHTML = Object.entries(KIND_META).filter(([id]) => k[id]).map(([id, m]) => '<span class="chip" role="button" tabindex="0" data-kind="' + id + '" aria-pressed="' + !S.hidden.has(id) + '"><span class="dot" style="background:' + m.color + '"></span>' + m.name + " " + ft(k[id]) + "</span>").join("");
  $("#mapsub").textContent = "";
}

function matches(b) { if (!S.q) return true; const q = S.q.toLowerCase(); return b.label.toLowerCase().includes(q) || (b.path || "").toLowerCase().includes(q) || b.kind.includes(q) || (b.text.length < 200000 && b.text.toLowerCase().includes(q)); }

function svgTreemap(W, H) {
  const groups = Object.keys(KIND_META).filter((k) => !S.hidden.has(k)).map((k) => ({ id: k, children: view.blocks.filter((b) => b.kind === k).map((b) => ({ id: b.id, value: b.tokens, b })) })).filter((g) => g.children.length);
  const { groups: G, leaves } = nestedTreemap(groups, 0, 0, W, H, 3, 20);
  let s = "";
  for (const g of G) {
    s += '<rect x="' + g.x + '" y="' + g.y + '" width="' + g.w + '" height="' + g.h + '" fill="none" stroke="var(--border)"/>';
    if (g.h > 44 && g.w > 60) s += '<text class="gl" x="' + (g.x + 7) + '" y="' + (g.y + 14) + '">' + esc(KIND_META[g.id].name) + " · " + ft(g.value) + "</text>";
  }
  const matchCount = { n: 0 };
  for (const l of leaves) {
    const b = l.b, a = S.plan.get(b.id) || "keep", m = matches(b); if (m && S.q) matchCount.n++;
    const color = KIND_META[b.kind].color;
    const cls = "leaf" + (S.sel === b.id ? " sel" : "") + (!m ? " dim" : "") + (a === "exclude" ? " excluded" : a === "collapse" ? " collapsed" : "");
    s += '<g class="' + cls + '" data-id="' + b.id + '"><rect x="' + l.x.toFixed(1) + '" y="' + l.y.toFixed(1) + '" width="' + Math.max(0, l.w).toFixed(1) + '" height="' + Math.max(0, l.h).toFixed(1) + '" rx="3" fill="' + color + '" fill-opacity="0.82"/>';
    if (l.w > 64 && l.h > 30) {
      const maxc = Math.floor((l.w - 12) / 6.6);
      const name = (b.path ? b.path.split("/").pop() : b.label); const pct = ((b.tokens / view.total) * 100).toFixed(1);
      const big = l.w > 160 && l.h > 70;
      s += '<text x="' + (l.x + 7) + '" y="' + (l.y + (big ? 22 : 17)) + '" fill="#09090b" font-size="' + (big ? 14 : 11.5) + '" font-weight="650">' + esc(name.length > maxc ? name.slice(0, maxc - 1) + "…" : name) + "</text>";
      if (l.h > 46) s += '<text x="' + (l.x + 7) + '" y="' + (l.y + (big ? 40 : 31)) + '" fill="#09090b" fill-opacity=".72" font-size="' + (big ? 12.5 : 10.5) + '">' + ft(b.tokens) + " · " + pct + "%" + (a !== "keep" ? " · " + a + "d" : "") + "</text>";
      if (big && l.h > 90 && b.tokens / view.total > 0.2) s += '<text x="' + (l.x + 7) + '" y="' + (l.y + l.h - 12) + '" fill="#09090b" fill-opacity=".8" font-size="' + Math.min(44, l.h / 4) + '" font-weight="750">' + pct + "%</text>";
    }
    s += "</g>";
  }
  return { s, matchCount: matchCount.n };
}

function renderMap() {
  const box = $("#mapbody").getBoundingClientRect();
  const W = Math.max(300, box.width), H = Math.max(240, box.height);
  const svg = $("#treemap");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  const { s, matchCount } = svgTreemap(W, H);
  svg.innerHTML = s;
  if (S.q) $("#mapsub").textContent = "· " + matchCount + " match(es) for “" + S.q + "”";
}

function blockById(id) { return view.blocks.find((b) => b.id === id); }

function renderInspector() {
  const b = blockById(S.sel) || view.blocks.slice().sort((x, y) => y.tokens - x.tokens)[0];
  if (!b) { $("#insp").innerHTML = '<div class="empty">No blocks</div>'; return; }
  const a = S.plan.get(b.id) || "keep";
  $("#insp").innerHTML = '<h3>' + esc(b.path || b.label) + '</h3><div class="row"><span class="chip"><span class="dot" style="background:' + KIND_META[b.kind].color + '"></span>' + KIND_META[b.kind].name + '</span><span class="chip">' + ft(b.tokens) + " tok</span><span class=\"chip\">" + ((b.tokens / view.total) * 100).toFixed(1) + '%</span><span class="chip">' + formatUSD(cost(b.tokens)) + '/req</span><span class="chip">turn ' + (b.turn + 1) + "</span></div>" +
    '<div class="row seg" role="group">' + ["keep", "collapse", "exclude"].map((x) => '<button data-act="' + x + '" data-id="' + b.id + '" aria-pressed="' + (a === x) + '">' + x[0].toUpperCase() + x.slice(1) + "</button>").join("") + '</div><pre class="code">' + esc(b.text.slice(0, 1600)) + (b.text.length > 1600 ? "\n…" : "") + "</pre>";
}

function renderFindings() {
  const { findings, surgery, total } = view;
  $("#findcount").textContent = findings.length ? "· " + findings.length + " suggestion(s)" : "";
  $("#savings").innerHTML = "<b>−" + ft(surgery.saved) + "</b><span>tokens · " + (total ? ((surgery.saved / total) * 100).toFixed(1) : 0) + "% · " + formatUSD(cost(surgery.saved)) + " saved / request</span>";
  if (!findings.length) { $("#finds").innerHTML = '<div class="empty">No noisy blocks detected at this turn</div>'; return; }
  $("#finds").innerHTML = findings.map((f) => {
    const cur = S.plan.get(f.blockIds[0]) || "keep";
    return '<div class="find' + (cur !== "keep" ? " on" : "") + '"><div class="t"><span title="' + esc(f.title) + '">' + esc(f.title) + '</span><span class="badge ' + (f.share > 0.25 ? "bad" : f.share > 0.08 ? "warn" : "dim") + '">' + ft(f.tokens) + " · " + (f.share * 100).toFixed(0) + '%</span></div><div class="w">' + esc(f.why) + '</div><div class="acts">' +
      ["exclude", "collapse", "keep"].map((x) => '<button class="btn sm" data-fact="' + x + '" data-ids="' + f.blockIds.join(",") + '" aria-pressed="' + (cur === x) + '">' + (x === f.action ? "★ " : "") + x + "</button>").join("") + '<span class="spacer"></span><button class="btn sm ghost" data-focus="' + f.blockIds[0] + '">inspect</button></div></div>';
  }).join("");
}

function renderTimeline() {
  const g = view.grow; const svg = $("#tlsvg"); const W = 1000, H = 40;
  const max = Math.max(...g.map((x) => x.tokens), 1);
  const bw = W / g.length;
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  let s = "";
  g.forEach((x, i) => {
    const h = Math.max(2, (x.tokens / max) * (H - 6));
    s += '<rect class="b' + (i < S.turn ? " on" : i === S.turn ? " cur" : "") + '" data-t="' + i + '" x="' + (i * bw + 1.5) + '" y="' + (H - h) + '" width="' + Math.max(1, bw - 3) + '" height="' + h + '" rx="2"><title>Turn ' + (i + 1) + ": " + esc(x.title) + " — " + ft(x.tokens) + "</title></rect>";
    if (x.compaction) s += '<line class="cmp" x1="' + (i * bw) + '" x2="' + (i * bw) + '" y1="0" y2="' + H + '"/>';
  });
  if (S.model.window < max * 1.05) { const y = H - (S.model.window / max) * (H - 6); s += '<line class="lim" x1="0" x2="' + W + '" y1="' + y + '" y2="' + y + '"/>'; }
  svg.innerHTML = s;
  const cur = g[S.turn];
  const prev = g[S.turn - 1];
  const delta = prev ? cur.tokens - prev.tokens : cur.tokens;
  $("#tlmeta").innerHTML = "<b>Turn " + (S.turn + 1) + "/" + g.length + "</b> · " + ft(cur.tokens) + " tokens (" + (delta >= 0 ? "+" : "") + ft(Math.abs(delta)).replace(/^/, delta < 0 ? "−" : "") + ")<br>" + esc(cur.title) + (cur.compaction ? ' <span class="badge" style="color:#f472b6">compaction</span>' : "");
  $("#scrub").value = S.turn;
}

function setAction(ids, act) { for (const id of ids) act === "keep" ? S.plan.delete(id) : S.plan.set(id, act); render(); }

function exportThing(kind) {
  const { surgery, findings, blocks } = view;
  const base = (S.name || "session").replace(/\.[^.]+$/, "");
  if (kind === "pack") download(base + ".context-pack.md", contextPack(surgery.blocks, { before: surgery.before, after: surgery.after, model: S.model.name }), "text/markdown");
  if (kind === "ignore") { const t = ignoreFile(findings); copy(t, ".claudeignore copied"); download(".claudeignore", t); }
  if (kind === "rules") copy(agentRules(findings), "CLAUDE.md rules copied");
  if (kind === "json") download(base + ".contextlens.json", report(S.session, blocks, findings, S.model), "application/json");
  if (kind === "svg" || kind === "png") {
    const W = 1600, H = 1000; const { s } = svgTreemap(W, H);
    const bg = getComputedStyle(document.body).backgroundColor;
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" font-family="Inter, system-ui, sans-serif"><rect width="100%" height="100%" fill="' + bg + '"/>' + s.replaceAll("var(--border)", "#27272a").replaceAll('class="gl"', 'class="gl" fill="#a1a1aa" font-size="11" font-weight="600"') + "</svg>";
    if (kind === "svg") return download(base + ".treemap.svg", svgText, "image/svg+xml");
    const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").drawImage(img, 0, 0); c.toBlob((b) => download(base + ".treemap.png", b)); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText);
  }
}

function applyAll() { for (const f of view.findings) for (const id of f.blockIds) S.plan.set(id, f.action); render(); toast("Applied " + view.findings.length + " suggestion(s)"); }
function reset() { S.plan = new Map(); S.q = ""; $("#q").value = ""; S.hidden.clear(); S.sel = null; render(); }
function setTurn(t) { S.turn = Math.max(0, Math.min(S.session.turns.length - 1, t)); render(); }
function play() {
  if (S.playing) { clearInterval(S.playing); S.playing = null; $("#play").textContent = "▶ Play"; return; }
  if (S.turn >= S.session.turns.length - 1) S.turn = 0;
  $("#play").textContent = "❚❚ Pause"; render();
  S.playing = setInterval(() => { if (S.turn >= S.session.turns.length - 1) return play(); setTurn(S.turn + 1); }, 650);
}
function loadPreset(id) { const p = PRESETS.find((x) => x.id === id) || PRESETS[0]; load(p.make(), p.file, p.id); }
const toggleTheme = initTheme("contextlens-theme");

// ---- wiring
$("#model").innerHTML = MODELS.map((m) => '<option value="' + m.id + '">' + esc(m.name) + " · " + ft(m.window) + "</option>").join("");
$("#model").value = S.model.id; $("#price").value = S.model.input;
$("#model").onchange = (e) => { S.userPickedModel = true; S.model = getModel(e.target.value); S.price = null; $("#price").value = S.model.input; retokenize(); render(); };
$("#price").oninput = (e) => { const v = parseFloat(e.target.value); S.price = isFinite(v) ? v : null; render(); };
$("#presets").onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) loadPreset(b.dataset.p); };
$("#q").oninput = (e) => { S.q = e.target.value.trim(); renderMap(); };
$("#legend").onclick = (e) => { const c = e.target.closest("[data-kind]"); if (!c) return; const k = c.dataset.kind; S.hidden.has(k) ? S.hidden.delete(k) : S.hidden.add(k); renderLegend(); renderMap(); };
const tip = $("#tip");
$("#treemap").addEventListener("mousemove", (e) => {
  const g = e.target.closest(".leaf"); if (!g) { tip.style.display = "none"; return; }
  const b = blockById(g.dataset.id); const r = $("#mapbody").getBoundingClientRect();
  tip.innerHTML = "<b>" + esc(b.path || b.label) + "</b><br>" + KIND_META[b.kind].name + " · " + ft(b.tokens) + " tokens · " + ((b.tokens / view.total) * 100).toFixed(1) + "% · " + formatUSD(cost(b.tokens)) + "/req";
  tip.style.display = "block";
  tip.style.left = Math.min(e.clientX - r.left + 14, r.width - 300) + "px"; tip.style.top = Math.min(e.clientY - r.top + 14, r.height - 60) + "px";
});
$("#treemap").addEventListener("mouseleave", () => (tip.style.display = "none"));
$("#treemap").addEventListener("click", (e) => { const g = e.target.closest(".leaf"); if (g) { S.sel = g.dataset.id; renderMap(); renderInspector(); } });
$("#insp").onclick = (e) => { const b = e.target.closest("[data-act]"); if (b) setAction([b.dataset.id], b.dataset.act); };
$("#finds").onclick = (e) => {
  const b = e.target.closest("[data-fact]"); if (b) return setAction(b.dataset.ids.split(","), b.dataset.fact);
  const f = e.target.closest("[data-focus]"); if (f) { S.sel = f.dataset.focus; renderMap(); renderInspector(); }
};
$("#applyall").onclick = applyAll; $("#reset").onclick = reset; $("#play").onclick = play;
$("#scrub").oninput = (e) => setTurn(+e.target.value);
$("#tlsvg").onclick = (e) => { const r = e.target.closest("[data-t]"); if (r) setTurn(+r.dataset.t); };
document.querySelectorAll("[data-export]").forEach((b) => (b.onclick = () => exportThing(b.dataset.export)));
$("#theme").onclick = () => { toggleTheme(); render(); };
$("#open").onclick = () => $("#file").click();
$("#file").onchange = async (e) => { const f = e.target.files[0]; if (f) load(await f.text(), f.name); e.target.value = ""; };
$("#paste").onclick = () => $("#pastedlg").showModal();
$("#pastego").onclick = () => { const t = $("#pastetext").value; if (t.trim()) { $("#pastedlg").close(); load(t, "pasted.txt"); } };
onDropFile((name, text) => load(text, name));
addEventListener("resize", () => S.session && renderMap());

const help = helpDialog([["/", "Search blocks"], ["1 2 3", "Load sample sessions"], ["← →", "Scrub timeline"], ["Space", "Play / pause growth"], ["e c k", "Exclude / collapse / keep selected block"], ["a", "Apply all suggestions"], ["Esc", "Reset surgery & search"], ["t", "Toggle theme"], ["⌘K Ctrl+K", "Command palette"], ["?", "This help"]]);
const pal = palette(() => [
  ...PRESETS.map((p) => ({ name: "Load sample: " + p.name, hint: p.key, run: () => loadPreset(p.id) })),
  ...MODELS.map((m) => ({ name: "Target model: " + m.name, hint: ft(m.window), run: () => { $("#model").value = m.id; $("#model").onchange({ target: $("#model") }); } })),
  { name: "Apply all surgery suggestions", hint: "a", run: applyAll }, { name: "Reset", hint: "Esc", run: reset },
  { name: "Export trimmed context pack", run: () => exportThing("pack") }, { name: "Copy .claudeignore", run: () => exportThing("ignore") },
  { name: "Copy CLAUDE.md rules", run: () => exportThing("rules") }, { name: "Export treemap PNG", run: () => exportThing("png") },
  { name: "Open file…", run: () => $("#file").click() }, { name: "Paste text…", run: () => $("#pastedlg").showModal() }, { name: "Toggle theme", hint: "t", run: () => { toggleTheme(); render(); } },
]);
$("#cmdk").onclick = () => pal.open();
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); pal.open(); return; }
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) { if (isTyping(e)) e.target.blur(); reset(); return; }
  if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const p = PRESETS.find((x) => x.key === e.key); if (p) return loadPreset(p.id);
  if (e.key === "/") { e.preventDefault(); $("#q").focus(); }
  else if (e.key === "ArrowRight") setTurn(S.turn + 1);
  else if (e.key === "ArrowLeft") setTurn(S.turn - 1);
  else if (e.key === " ") { e.preventDefault(); play(); }
  else if (e.key === "a") applyAll();
  else if (e.key === "t") { toggleTheme(); render(); }
  else if (e.key === "?") help.showModal();
  else if ("eck".includes(e.key) && S.sel) setAction([S.sel], { e: "exclude", c: "collapse", k: "keep" }[e.key]);
});

loadPreset((location.hash || "#claude").slice(1));
window.__contextlens = { S, get view() { return view; } };
