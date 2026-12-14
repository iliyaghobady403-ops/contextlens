// Reference context windows and input list prices (USD per 1M input tokens).
// Checked against the OpenAI, Anthropic and Google pricing pages on 2026-12-15.
// Prices change often: every value is editable in the UI and via the CLI (--price).
// factor scales the built-in token estimate: Claude Opus 4.7+ / 5.x use a newer
// tokenizer that Anthropic says yields about 30% more tokens for the same text.
export const MODELS = [
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", family: "anthropic", window: 1000000, input: 2.0, factor: 1.3 },
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", family: "anthropic", window: 1000000, input: 4.0, factor: 1.3 },
  { id: "claude-fable-5-2", name: "Claude Fable 5.2", family: "anthropic", window: 1000000, input: 8.0, factor: 1.3 },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", family: "anthropic", window: 1000000, input: 0.1, factor: 1.3 },
  { id: "claude-sonnet", name: "Claude Sonnet 4.x", family: "anthropic", window: 200000, input: 3.0, factor: 1.0 },
  { id: "claude-opus", name: "Claude Opus 4.5", family: "anthropic", window: 200000, input: 5.0, factor: 1.0 },
  { id: "claude-haiku", name: "Claude Haiku 4.5", family: "anthropic", window: 200000, input: 1.0, factor: 1.0 },
  { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", family: "openai", window: 1050000, input: 8.0, factor: 1.0 },
  { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", family: "openai", window: 1050000, input: 2.0, factor: 1.0 },
  { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", family: "openai", window: 1050000, input: 1.0, factor: 1.0 },
  { id: "gpt-6-luna", name: "GPT-6 Luna", family: "openai", window: 1050000, input: 0.1, factor: 1.0 },
  { id: "gpt-5", name: "GPT-5", family: "openai", window: 400000, input: 1.25, factor: 1.0 },
  { id: "gpt-5-mini", name: "GPT-5 mini", family: "openai", window: 400000, input: 0.25, factor: 1.0 },
  { id: "gpt-4.1", name: "GPT-4.1", family: "openai", window: 1047576, input: 2.0, factor: 1.0 },
  { id: "gemini-4-carbon", name: "Gemini 4 Carbon", family: "google", window: 1000000, input: 4.0, factor: 0.95 },
  { id: "gemini-4-neon", name: "Gemini 4 Neon", family: "google", window: 1000000, input: 3.0, factor: 0.95 },
  { id: "gemini-pro", name: "Gemini 2.5 Pro", family: "google", window: 1048576, input: 1.25, factor: 0.95 },
  { id: "gemini-flash", name: "Gemini 2.5 Flash", family: "google", window: 1048576, input: 0.3, factor: 0.95 },
  { id: "deepseek", name: "DeepSeek V3.x", family: "deepseek", window: 128000, input: 0.28, factor: 1.02 },
  { id: "qwen-coder", name: "Qwen3 Coder", family: "qwen", window: 262144, input: 0.4, factor: 1.02 },
];

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || MODELS.find((m) => m.id === "claude-sonnet");
}

// Map a vendor model string from a log ("claude-opus-4-7-20260301", "gpt-6.2-sol",
// "openai/gpt-6.3-astra") onto a reference row. Returns undefined when unknown.
const ALIASES = [
  [/sonnet-5/, "claude-sonnet-5-5"],
  [/opus-5|opus-4[-.][6-9]/, "claude-opus-5-5"],
  [/fable|mythos/, "claude-fable-5-2"],
  [/haiku-5/, "claude-haiku-5-5"],
  [/sonnet/, "claude-sonnet"],
  [/opus/, "claude-opus"],
  [/haiku/, "claude-haiku"],
  [/gpt-6(\.\d+)?-astra/, "gpt-6.3-astra"],
  [/gpt-6(\.\d+)?-sol/, "gpt-6.2-sol"],
  [/gpt-6(\.\d+)?-terra/, "gpt-6.1-terra"],
  [/gpt-6(\.\d+)?-luna/, "gpt-6-luna"],
  [/gpt-5(\.\d)?-(mini|nano)/, "gpt-5-mini"],
  [/gpt-5/, "gpt-5"],
  [/gpt-4\.1/, "gpt-4.1"],
  [/gemini-4-(carbon|argon)/, "gemini-4-carbon"],
  [/gemini-4/, "gemini-4-neon"],
  [/gemini.*flash/, "gemini-flash"],
  [/gemini/, "gemini-pro"],
  [/deepseek/, "deepseek"],
  [/qwen/, "qwen-coder"],
];
export function matchModel(name) {
  if (!name) return undefined;
  const m = String(name).toLowerCase();
  const exact = MODELS.find((x) => x.id === m);
  if (exact) return exact;
  for (const [re, id] of ALIASES) if (re.test(m)) return MODELS.find((x) => x.id === id);
  return undefined;
}

export function costUSD(tokens, model) {
  return (tokens / 1e6) * model.input;
}
