// Reference context windows and input list prices (USD per 1M input tokens).
// Prices change often: every value is editable in the UI and via the CLI (--price).
export const MODELS = [
  { id: "claude-sonnet", name: "Claude Sonnet 4.x", family: "anthropic", window: 200000, input: 3.0, factor: 1.0 },
  { id: "claude-opus", name: "Claude Opus 4.x", family: "anthropic", window: 200000, input: 15.0, factor: 1.0 },
  { id: "claude-haiku", name: "Claude Haiku 4.x", family: "anthropic", window: 200000, input: 1.0, factor: 1.0 },
  { id: "gpt-5", name: "GPT-5", family: "openai", window: 400000, input: 1.25, factor: 1.0 },
  { id: "gpt-5-mini", name: "GPT-5 mini", family: "openai", window: 400000, input: 0.25, factor: 1.0 },
  { id: "gpt-4.1", name: "GPT-4.1", family: "openai", window: 1047576, input: 2.0, factor: 1.0 },
  { id: "gemini-pro", name: "Gemini 2.5 Pro", family: "google", window: 1048576, input: 1.25, factor: 0.95 },
  { id: "gemini-flash", name: "Gemini 2.5 Flash", family: "google", window: 1048576, input: 0.3, factor: 0.95 },
  { id: "deepseek", name: "DeepSeek V3.x", family: "deepseek", window: 128000, input: 0.28, factor: 1.02 },
  { id: "qwen-coder", name: "Qwen3 Coder", family: "qwen", window: 262144, input: 0.4, factor: 1.02 },
];

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || MODELS[0];
}

export function costUSD(tokens, model) {
  return (tokens / 1e6) * model.input;
}
