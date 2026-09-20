// Estimated cost per 1M tokens for supported models (USD)
// Updated 2026-09 to current Google list pricing (via OpenRouter).
// Gemini 2.5 Flash was $0.15/$0.60 before Google's July 2025 unification —
// keep this table in sync with the OpenRouter activity page.
const MODEL_PRICING = {
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
  'gemini-2.5-pro':   { input: 1.25, output: 10.00 },
  'gemini-2.0-flash': { input: 0.10, output: 0.40 },
};

const DEFAULT_PRICING = { input: 0.30, output: 2.50 };

function estimateCost(inputTokens, outputTokens, model = '') {
  const key = Object.keys(MODEL_PRICING).find(k => model.toLowerCase().includes(k));
  const pricing = key ? MODEL_PRICING[key] : DEFAULT_PRICING;
  return (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
}

module.exports = { estimateCost };
