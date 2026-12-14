<div align="center">

# contextlens

**See what's eating your AI agent's context window — then cut it.**

Free, open-source, 100% client-side treemap & **Context Surgery** studio for Claude Code, Codex CLI, Cursor and OpenAI sessions.

[![CI](https://github.com/iliyaghobady403-ops/contextlens/actions/workflows/ci.yml/badge.svg)](https://github.com/iliyaghobady403-ops/contextlens/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/live%20demo-open%20in%20browser-22d3ee?logo=googlechrome&logoColor=white)](https://iliyaghobady403-ops.github.io/contextlens/)
[![Zero Backend](https://img.shields.io/badge/zero%20backend-100%25%20local-18181b)](#privacy)
[![No dependencies](https://img.shields.io/badge/runtime%20deps-0-18181b)](package.json)

### [▶ Try the live demo →](https://iliyaghobady403-ops.github.io/contextlens/)

<sub>No sign-up, no upload. Your session never leaves the browser tab.</sub>

<img src="docs/screenshots/hero.png" alt="contextlens treemap showing package-lock.json and an npm install log eating 62% of a 142k-token Claude Code session" width="100%">

</div>

> The bundled demo is a realistic 142k-token Claude Code session where **one `npm install⟩ and one `package-lock.json⟩ read ate 62% of the context window**. One click on *Apply all* trims it by 68% and saves ~$0.29 on **every** following request.

Created by [@qyyur](https://t.me/qyyur).

## Why contextlens?

Agents silently fill their context with lockfiles, install logs, verbose test output and stale re-reads. You pay for those tokens on every step, the model gets dumber, and compaction kicks in early. Claude Code's `/context⟩ tells you *categories*. contextlens tells you **exactly which block**, **how much it costs per model**, and **how to stop it from happening again**.

**Free, open-source alternative to** squinting at `/context⟩, paid "LLM observability" SaaS, and pasting logs into ad-filled online token counters.

## Codex sessions with screenshots

Codex tool outputs often include screenshots or audio as base64. Earlier versions counted that base64 as text, which could inflate a session to millions of tokens. Contextlens now detects `input_image` / `input_audio` parts and estimates them by pixel size (about pixels / 750, capped at the 1568px resize), so the treemap matches what the model was actually billed.

For Codex sessions the CLI also prints the input-token count Codex itself recorded on its last request, so you can compare the estimate with the real number, and it uses the context window reported in the log. Both the CLI and the studio pick the comparison model from the session itself when the log records one (Codex and Claude Code both do), for example GPT-6.3 Astra or Claude Opus 5.5; otherwise Codex sessions fall back to GPT-5 and everything else to Claude Sonnet 4.x.

## Features

- 🗺️ **Proportional treemap** (WizTree-style) of every block — system prompt, user turns, assistant, tool calls, tool output, files read, compaction summaries. Hover/click for tokens, % of window and $ per request.
- ⏱️ **Timeline scrubber** — watch the context grow turn by turn; **compaction events** visibly wipe earlier blocks. Press *Space* to play.
- 🩺 **Context Surgery** — auto-detects lockfiles, install logs, verbose test logs, build artifacts, minified bundles, base64 blobs and duplicate reads; **exclude / collapse** with live token & dollar savings.
- 💸 **Target model picker** — Claude Sonnet/Opus/Fable/Haiku 5.x and 4.x, GPT-6.3 Astra / 6.2 Sol / 6.1 Terra / 6 Luna, GPT-5 / mini, GPT-4.1, Gemini 4 Carbon/Neon and 2.5 Pro/Flash, DeepSeek, Qwen3 Coder, with editable $/1M (list prices checked 2026-12-15) and a context-window gauge.
- 📦 **1-click exports** — trimmed context pack (.md), **`.claudeignore⟩**, **`CLAUDE.md⟩ context-hygiene rules**, JSON report, treemap **PNG/SVG**.
- 📂 **Drag & drop** `.jsonl⟩ / `.json⟩ / `.txt⟩, or paste. Understands Claude Code JSONL, Codex rollout JSONL, OpenAI chat JSON, Cursor/plain-text exports and repomix/gitingest dumps.
- ⌨️ **Keyboard-first** with a `⌘K⟩ command palette, dark (default) and light themes.
- 🖥️ **CLI too** — terminal report, `--ignore⟩ / `--rules⟩ generators and a `--max-tokens⟩ budget gate for CI.

| Surgery applied | Timeline at the compaction | Light theme |
|---|---|---|
| ![surgery](docs/screenshots/surgery.png) | ![timeline](docs/screenshots/timeline.png) | ![light](docs/screenshots/light.png) |

## contextlens vs. alternatives

| | **contextlens** | Claude Code `/context⟩ | ccusage-style usage trackers | Online token counters |
|---|:-:|:-:|:-:|:-:|
| Per-file / per-tool breakdown | ✅ | ❌ categories only | ❌ | ❌ |
| Visual treemap | ✅ | ❌ | ❌ | ❌ |
| Growth over turns + compactions | ✅ | ❌ | ❌ | ❌ |
| Noise detection & one-click trimming | ✅ | ❌ | ❌ | ❌ |
| Generates `.claudeignore⟩ + `CLAUDE.md⟩ rules | ✅ | ❌ | ❌ | ❌ |
| Cost across Claude / GPT / Gemini / DeepSeek | ✅ | ❌ | ✅ billed usage | some |
| Works on Codex, OpenAI JSON, repo dumps | ✅ | ❌ | partly | text only |
| 100% local, open source, free | ✅ | ✅ | ✅ | ❌ usually ads/upload |

## Quick start

**Browser (1 second):** open **https://iliyaghobady403-ops.github.io/contextlens/**, then drop your session file on the page.

**Local studio (Node 20+):**

~~~bash
npx github:iliyaghobady403-ops/contextlens            # opens http://localhost:4173
~~~

**Terminal report:**

~~~bash
npx github:iliyaghobady403-ops/contextlens analyze ~/.claude/projects/<project>/<session>.jsonl
npx github:iliyaghobady403-ops/contextlens analyze session.jsonl --model gpt-5 --json
npx github:iliyaghobady403-ops/contextlens analyze session.jsonl --ignore > .claudeignore
npx github:iliyaghobady403-ops/contextlens analyze session.jsonl --rules >> CLAUDE.md
npx github:iliyaghobady403-ops/contextlens analyze prompt.txt --max-tokens 120000   # fails CI if over budget
npx github:iliyaghobady403-ops/contextlens demo                                     # built-in sample
~~~

**Or clone:** `git clone https://github.com/iliyaghobady403-ops/contextlens && cd contextlens && npm start⟩ (zero runtime dependencies; `index.html⟩ also works from any static host).

### Where are my session logs?

| Agent | Location |
|---|---|
| Claude Code | `~/.claude/projects/<encoded-project-path>/<session-id>.jsonl⟩ |
| OpenAI Codex CLI | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl⟩ |
| OpenAI / chat apps | any `{"messages":[…]}⟩ JSON or JSONL export |
| Cursor, Aider, others | export / copy the chat or prompt as text and paste it |
| Whole repo prompts | output of `repomix⟩ / `gitingest⟩ / `files-to-prompt⟩ |

## Keyboard shortcuts

| Key | Action |
|---|---|
| `/⟩ | Search blocks |
| `1⟩ `2⟩ `3⟩ | Load the Claude Code / Codex / repo-dump samples |
| `←⟩ `→⟩ | Scrub the timeline |
| `Space⟩ | Play / pause context growth |
| `e⟩ `c⟩ `k⟩ | Exclude / collapse / keep the selected block |
| `a⟩ | Apply all surgery suggestions |
| `Esc⟩ | Reset surgery & search |
| `t⟩ | Toggle dark / light |
| `⌘K⟩ / `Ctrl+K⟩ | Command palette |
| `?⟩ | Shortcut help |

## FAQ

**How do I see what is using my Claude Code context window?**
Open the live demo and drop the session's `.jsonl⟩ from `~/.claude/projects/⟩. The treemap shows every file and tool output by token size; the timeline shows when it grew and when compaction happened.

**How do I reduce Claude Code / Codex token usage?**
Apply the Context Surgery suggestions to see the savings, then export the generated `.claudeignore⟩ and `CLAUDE.md⟩ rules (e.g. "never read lockfiles", "pipe installs through `tail -20⟩") so the agent stops pulling noise in.

**Does contextlens upload my logs?**
No. It is a static page with zero network requests after load. You can verify in DevTools → Network, or run it offline with `npx⟩.

**How accurate are the token counts?**
They're fast character-class estimates calibrated per model family, typically within ±10% of the real tokenizers — accurate enough to find the 60% offender in seconds. Prices are editable.

**Can I use it in CI?**
Yes: `contextlens analyze prompt.txt --max-tokens N⟩ exits non-zero when a generated prompt or context pack exceeds your budget.

## Privacy

Everything runs in your browser. No analytics, no cookies, no CDNs, no backend. The CLI only reads the file you pass.

## Development

~~~bash
npm install   # dev-only: playwright-core
npm test      # 14 unit tests + headless Chrome UI smoke test
npm run screenshot
~~~

Architecture: `src/core/⟩ (pure parsers, token estimator, noise rules, squarified treemap, exports) · `src/ui/⟩ (vanilla ES modules + CSS) · `bin/⟩ (CLI + static server). See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

Issues and PRs are welcome — new log formats, smarter noise rules and tokenizer calibrations especially. Please read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 · Created by [@qyyur](https://t.me/qyyur) · ⭐ Star the repo if contextlens saved you tokens!
