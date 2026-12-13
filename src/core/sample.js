// Deterministic, realistic sample sessions (no network). Sizes are tuned so the
// Claude Code demo lands at ~142k tokens with npm install + package-lock.json ≈ 62%.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const PKGS = ["react","react-dom","next","stripe","zod","express","body-parser","debug","ms","qs","raw-body","iconv-lite","safer-buffer","cookie","send","mime","etag","fresh","depd","statuses","http-errors","inherits","setprototypeof","toidentifier","on-finished","ee-first","vary","accepts","negotiator","mime-types","mime-db","type-is","media-typer","content-type","bytes","destroy","unpipe","encodeurl","escape-html","parseurl","merge-descriptors","methods","path-to-regexp","proxy-addr","forwarded","ipaddr.js","range-parser","serve-static","utils-merge","array-flatten","finalhandler","typescript","eslint","prettier","vitest","vite","esbuild","rollup","postcss","autoprefixer","tailwindcss","chokidar","picomatch","braces","fill-range","to-regex-range","is-number","glob","minimatch","brace-expansion","balanced-match","semver","lru-cache","yallist","undici","ws","jose","dotenv","pino","sonic-boom","thread-stream","fast-redact","@types/node","@types/react","@babel/core","@babel/parser","@babel/types","@babel/traverse","@jridgewell/trace-mapping","@esbuild/linux-x64","@rollup/rollup-linux-x64-gnu","@vitest/runner","@vitest/expect","chai","loupe","pathval","tinypool","tinyspy","magic-string","source-map-js","nanoid","picocolors","supports-color","has-flag","chalk","ansi-styles","color-convert","color-name","strip-ansi","ansi-regex","cross-spawn","which","isexe","path-key","shebang-command","signal-exit","execa","get-stream","human-signals","npm-run-path","onetime","mimic-fn","strip-final-newline"];

function hash(r, n) { let s = ""; for (let i = 0; i < n; i++) s += B64[(r() * 64) | 0]; return s; }
function ver(r) { return ((r() * 9) | 0) + "." + ((r() * 30) | 0) + "." + ((r() * 20) | 0); }

export function lockfile(targetChars, seed = 7) {
  const r = rng(seed);
  const out = ['{', '  "name": "acme-billing",', '  "version": "2.4.0",', '  "lockfileVersion": 3,', '  "requires": true,', '  "packages": {'];
  let size = 200, i = 0;
  while (size < targetChars) {
    const a = PKGS[i % PKGS.length], depth = (i / PKGS.length) | 0;
    const name = depth ? PKGS[(i * 7 + depth) % PKGS.length] + "/node_modules/" + a : a;
    const v = ver(r);
    const short = a.split("/").pop();
    const deps = [PKGS[(i * 3 + 1) % PKGS.length], PKGS[(i * 5 + 2) % PKGS.length]].map((d) => '        "' + d + '": "^' + ver(r) + '"').join(",\n");
    const e = ['    "node_modules/' + name + '": {', '      "version": "' + v + '",', '      "resolved": "https://registry.npmjs.org/' + a + "/-/" + short + "-" + v + '.tgz",', '      "integrity": "sha512-' + hash(r, 86) + '==",', r() > 0.4 ? '      "dev": true,' : '      "peer": true,', '      "license": "MIT",', '      "dependencies": {', deps, "      },", '      "engines": {', '        "node": ">=' + (14 + ((r() * 6) | 0)) + '"', "      }", "    },"].join("\n");
    out.push(e); size += e.length + 1; i++;
  }
  out.push("  }", "}");
  return out.join("\n");
}

export function npmInstallLog(targetChars, seed = 11) {
  const r = rng(seed);
  const lines = ["npm verb cli /usr/local/bin/node /usr/local/bin/npm", "npm info using npm@10.9.2", "npm info using node@v22.11.0", "npm verb title npm install stripe@latest"];
  let size = 0, i = 0;
  while (size < targetChars) {
    const p = PKGS[i % PKGS.length]; const ms = (r() * 400) | 0;
    const kind = r();
    const l = kind < 0.62 ? "npm http fetch GET 200 https://registry.npmjs.org/" + p + " " + ms + "ms (cache " + (r() > 0.5 ? "miss" : "revalidated") + ")"
      : kind < 0.8 ? "npm verb reify mark retired [ '/app/node_modules/" + p + "' ]"
      : kind < 0.92 ? "npm sill tarball no local data for " + p + "@" + ver(r) + ". Extracting by manifest."
      : "npm warn deprecated " + p + "@" + ver(r) + ": This version is no longer supported. Please upgrade.";
    lines.push(l); size += l.length + 1; i++;
  }
  lines.push("", "added 1342 packages, changed 18 packages, and audited 1361 packages in 41s", "", "214 packages are looking for funding", "  run \x60npm fund\x60 for details", "", "3 moderate severity vulnerabilities", "", "To address all issues, run:", "  npm audit fix");
  return lines.join("\n");
}

const NOUNS = ["invoice", "customer", "webhook", "subscription", "payment", "refund", "ledger", "event", "retry", "signature"];
export function sourceFile(name, targetChars, seed = 3) {
  const r = rng(seed);
  const out = ["import { z } from \"zod\";", "import Stripe from \"stripe\";", "import { db } from \"../db\";", "import { logger } from \"../logger\";", ""];
  let i = 0, size = 0;
  while (size < targetChars) {
    const n = NOUNS[i % NOUNS.length], m = NOUNS[(i * 3 + 1) % NOUNS.length];
    const fn = ["export async function handle" + n[0].toUpperCase() + n.slice(1) + m[0].toUpperCase() + m.slice(1) + i + "(event: Stripe.Event) {",
      "  const " + n + " = event.data.object as Stripe." + (r() > 0.5 ? "Invoice" : "Subscription") + ";",
      "  const existing = await db." + m + ".findUnique({ where: { stripeId: " + n + ".id } });",
      "  if (existing?.processedAt) {",
      "    logger.info({ id: " + n + ".id }, \"" + n + " already processed, skipping\");",
      "    return { status: \"duplicate\" as const };",
      "  }",
      "  const attempts = (existing?.attempts ?? 0) + 1;",
      "  if (attempts > MAX_RETRIES) throw new RetryExhaustedError(" + n + ".id, attempts);",
      "  await db." + m + ".upsert({ where: { stripeId: " + n + ".id }, create: { stripeId: " + n + ".id, attempts }, update: { attempts } });",
      "  return { status: \"ok\" as const, attempts };",
      "}", ""].join("\n");
    out.push(fn); size += fn.length; i++;
  }
  return "// " + name + "\n" + out.join("\n");
}

export function testLog(targetChars) {
  const lines = [" RUN  v2.1.8 /app", ""];
  let i = 0, size = 0;
  while (size < targetChars) {
    const l = " ✓ src/webhooks/__tests__/" + NOUNS[i % NOUNS.length] + ".test.ts > handles " + NOUNS[(i + 3) % NOUNS.length] + " case #" + i + " " + ((i * 7) % 40 + 1) + "ms";
    lines.push(l); size += l.length + 1; i++;
  }
  lines.push(" ✗ src/webhooks/__tests__/retry.test.ts > retries with exponential backoff", "   AssertionError: expected 3 to be 4 // Object.is equality", "", " Test Files  1 failed | 41 passed (42)", "      Tests  1 failed | " + i + " passed (" + (i + 1) + ")");
  return lines.join("\n");
}

function prose(targetChars, seed, topic) {
  const r = rng(seed);
  const S = ["Always prefer small, reviewable diffs and explain the reasoning behind each change.", "Use the existing logger instead of console.log in application code.", "When touching billing code, never change currency rounding without a test.", "Run the type checker before declaring a task complete.", "Webhook handlers must be idempotent: the same event can arrive more than once.", "Do not commit secrets; read configuration from environment variables.", "Prefer zod schemas for validating untrusted input at the edges.", "Ask before running destructive database commands.", "Keep functions under 60 lines; extract helpers when they grow.", "Document every public function with a one-line summary."];
  let s = topic ? topic + "\n\n" : ""; let k = 0;
  while (s.length < targetChars) { s += (k % 6 === 0 ? "\n## Section " + (k / 6 + 1) + "\n" : "") + "- " + S[(r() * S.length) | 0] + "\n"; k++; }
  return s;
}

const C = (n) => n * 4; // chars per token for ASCII text in our estimator (approx.)

export function claudeCodeSample() {
  const L = [];
  let id = 0;
  const sid = "8f3c2a1e-5b7d-4e2a-9c61-0d4b7f2e9a10";
  const u = (text) => L.push({ type: "user", sessionId: sid, uuid: "u" + ++id, message: { role: "user", content: text } });
  const a = (text) => L.push({ type: "assistant", sessionId: sid, uuid: "a" + ++id, message: { role: "assistant", content: [{ type: "text", text }] } });
  const tool = (name, input, output) => {
    const tid = "toolu_" + (++id).toString(36).padStart(6, "0");
    L.push({ type: "assistant", sessionId: sid, uuid: "a" + id, message: { role: "assistant", content: [{ type: "tool_use", id: tid, name, input }] } });
    L.push({ type: "user", sessionId: sid, uuid: "r" + id, message: { role: "user", content: [{ type: "tool_result", tool_use_id: tid, content: output }] } });
  };
  L.push({ type: "system", subtype: "init", sessionId: sid, content: prose(C(11200), 1, "You are Claude Code, an interactive CLI coding agent. Tools: Read, Edit, Write, Bash, Grep, Glob, TodoWrite.\n\n# CLAUDE.md (project memory)") });
  u("Add retry handling with exponential backoff to the Stripe webhook handler and make it idempotent.");
  tool("Glob", { pattern: "src/**/*.ts" }, Array.from({ length: 120 }, (_, i) => "src/" + ["webhooks", "billing", "db", "api", "lib"][i % 5] + "/" + NOUNS[i % 10] + (i > 9 ? i : "") + ".ts").join("\n"));
  tool("Read", { file_path: "src/webhooks/stripe.ts" }, sourceFile("src/webhooks/stripe.ts", C(5200), 5));
  a("The handler in src/webhooks/stripe.ts processes events synchronously and has no dedupe. I'll add a processed-events table and a retry wrapper.");
  u("Sounds good. Check how the billing service calls it.");
  tool("Grep", { pattern: "constructEvent|MAX_RETRIES", path: "src" }, Array.from({ length: 90 }, (_, i) => "src/" + NOUNS[i % 10] + ".ts:" + (i * 7 + 3) + ":  const event = stripe.webhooks.constructEvent(body, sig, secret); // MAX_RETRIES=" + (i % 5)).join("\n"));
  tool("Read", { file_path: "src/billing/service.ts" }, sourceFile("src/billing/service.ts", C(6400), 9));
  u("And the database schema + existing tests?");
  tool("Read", { file_path: "src/db/schema.prisma" }, prose(C(2600), 4, "// prisma schema"));
  tool("Bash", { command: "npm test -- src/webhooks" }, testLog(C(5200)));
  a("One existing test fails (retry.test.ts). Context is getting large, compacting before the install step.");
  L.push({ type: "summary", summary: "Summary: Working on idempotent Stripe webhook retries. Read src/webhooks/stripe.ts, src/billing/service.ts and prisma schema. Plan: processed_events table, withRetry() helper (exponential backoff, max 5), fix retry.test.ts expectation.\n" + prose(C(1600), 8) });
  u("Upgrade the stripe SDK to the latest version first, the types are outdated.");
  tool("Bash", { command: "npm install stripe@latest --verbose" }, npmInstallLog(C(15600)));
  u("Which version of stripe did we actually get? Check the lockfile.");
  tool("Read", { file_path: "package-lock.json" }, lockfile(C(74600)));
  a("stripe is now 17.x. The lockfile shows a duplicated stripe copy under @acme/payments-sdk; I'll dedupe later.");
  u("OK, now implement the retry wrapper.");
  tool("Read", { file_path: "src/webhooks/stripe.ts" }, sourceFile("src/webhooks/stripe.ts", C(5800), 6));
  tool("Read", { file_path: "src/lib/backoff.ts" }, sourceFile("src/lib/backoff.ts", C(3200), 12));
  tool("Edit", { file_path: "src/webhooks/retry.ts", old_string: "", new_string: "export async function withRetry() {}" }, "The file src/webhooks/retry.ts has been updated.");
  a("Implemented withRetry() with jittered exponential backoff (base 250ms, factor 2, max 5 attempts) and wired it into the handler.");
  u("Add a processed_events migration and model.");
  tool("Read", { file_path: "prisma/schema.prisma" }, prose(C(3400), 14, "// prisma schema (current)"));
  tool("Read", { file_path: "src/db/client.ts" }, sourceFile("src/db/client.ts", C(2800), 15));
  a("Added ProcessedEvent { id, stripeEventId @unique, processedAt } and a migration.");
  u("Wire the dedupe check into the subscription and invoice handlers too.");
  tool("Read", { file_path: "src/webhooks/handlers/subscription.ts" }, sourceFile("src/webhooks/handlers/subscription.ts", C(6000), 16));
  tool("Read", { file_path: "src/webhooks/handlers/invoice.ts" }, sourceFile("src/webhooks/handlers/invoice.ts", C(6200), 17));
  a("Both handlers now call ensureNotProcessed(event.id) before side effects.");
  u("Run the full test suite.");
  tool("Bash", { command: "npm test" }, testLog(C(8600)));
  a("1 failure: the backoff timing test needs fake timers.");
  u("Fix it and show me the diff summary.");
  tool("Bash", { command: "git diff --stat" }, " src/webhooks/retry.ts  | 64 ++++++++\n src/webhooks/stripe.ts | 41 +++--\n prisma/schema.prisma   | 12 +\n 3 files changed, 109 insertions(+), 8 deletions(-)");
  a("Fixed with vi.useFakeTimers(); all 312 tests pass. Ready for review.\n\n" + prose(C(3000), 21));
  return L.map((o) => JSON.stringify(o)).join("\n");
}

export function codexSample() {
  const L = [];
  let id = 0;
  L.push({ type: "session_meta", payload: { id: "0199c8a2-codex", cwd: "/workspace/api", originator: "codex_cli_rs", cli_version: "0.46.0" } });
  L.push({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "<user_instructions>\n" + prose(C(2600), 2, "# AGENTS.md") + "\n</user_instructions>" }] } });
  const user = (t) => L.push({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: t }] } });
  const asst = (t) => L.push({ type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: t }] } });
  const sh = (cmd, out) => { const cid = "call_" + ++id; L.push({ type: "response_item", payload: { type: "function_call", name: "shell", arguments: JSON.stringify({ command: ["bash", "-lc", cmd] }), call_id: cid } }); L.push({ type: "response_item", payload: { type: "function_call_output", call_id: cid, output: JSON.stringify({ output: out, metadata: { exit_code: 0 } }) } }); };
  user("Audit the API routes before we migrate.");
  sh("cat src/routes/customer.ts", sourceFile("src/routes/customer.ts", C(5200), 30));
  L.push({ type: "compacted", payload: { message: "Summary: audited routes; customer.ts uses req.param and res.sendfile (both removed in express 5)." } });
  user("Migrate the API from express 4 to express 5 and fix the breaking changes.");
  sh("cat package.json", JSON.stringify({ name: "api", dependencies: { express: "^4.21.0", zod: "^3.23.0" } }, null, 2));
  sh("rg -n \"req.param\\(|res.sendfile|app.del\\(\" src", Array.from({ length: 60 }, (_, i) => "src/routes/" + NOUNS[i % 10] + ".ts:" + (i * 3 + 1) + ":  const id = req.param(\"id\");").join("\n"));
  sh("cat src/routes/invoice.ts", sourceFile("src/routes/invoice.ts", C(4200), 31));
  sh("pnpm add express@5", npmInstallLog(C(9000), 5).replaceAll("npm ", "pnpm "));
  sh("cat pnpm-lock.yaml", lockfile(C(30000), 9).replaceAll('"', ""));
  asst("Replaced req.param() with req.params/req.query, res.sendfile with res.sendFile, and updated path-to-regexp wildcard syntax.");
  user("Now run the tests and fix failures.");
  sh("pnpm test", testLog(C(7000)));
  sh("cat src/routes/invoice.ts", sourceFile("src/routes/invoice.ts", C(4300), 32));
  asst("Fixed the async error handler (express 5 forwards rejected promises automatically). All tests pass.");
  return L.map((o) => JSON.stringify(o)).join("\n");
}

export function repoDumpSample() {
  const files = [
    ["README.md", prose(C(1800), 3, "# acme-billing")],
    ["src/webhooks/stripe.ts", sourceFile("src/webhooks/stripe.ts", C(5000), 41)],
    ["src/billing/service.ts", sourceFile("src/billing/service.ts", C(6000), 42)],
    ["src/lib/backoff.ts", sourceFile("src/lib/backoff.ts", C(1600), 43)],
    ["dist/server.min.js", "!function(e){" + "var t=e.a||{};".repeat(C(9000) / 15) + "}(this);"],
    ["yarn.lock", lockfile(C(26000), 44).replaceAll('"', "")],
    ["coverage/lcov.info", Array.from({ length: 900 }, (_, i) => "DA:" + i + "," + (i % 7)).join("\n")],
    ["assets/logo.png.b64", hash(rng(5), C(5000))],
  ];
  return files.map(([p, c]) => "<file path=\"" + p + "\">\n" + c + "\n</file>").join("\n");
}

export const PRESETS = [
  { id: "claude", key: "1", name: "Claude Code", file: "session.jsonl", make: claudeCodeSample },
  { id: "codex", key: "2", name: "Codex CLI", file: "rollout.jsonl", make: codexSample },
  { id: "dump", key: "3", name: "Repo dump", file: "repo-dump.txt", make: repoDumpSample },
];
