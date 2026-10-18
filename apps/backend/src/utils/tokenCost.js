// Estimated cost per 1M tokens for supported models (USD, OpenRouter list
// prices). Updated 2026-10 when the chat pipeline moved to GPT-5 mini.
// Keep this table in sync with the OpenRouter activity page. Longest key
// wins so 'gpt-5-mini' is not mistaken for 'gpt-5'.
const MODEL_PRICING = {
  'gpt-5-mini':       { input: 0.25, output: 2.00 },
  'gpt-5-nano':       { input: 0.05, output: 0.40 },
  'gpt-5':            { input: 1.25, output: 10.00 },
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
  'gemini-2.5-pro':   { input: 1.25, output: 10.00 },
  'gemini-2.0-flash': { input: 0.10, output: 0.40 },
  'claude-haiku-4-5': { input: 1.00, output: 5.00 },
  'claude-haiku-4.5': { input: 1.00, output: 5.00 },
};

// What an unlabelled call is assumed to be: the standard chat model.
const DEFAULT_PRICING = MODEL_PRICING['gemini-2.5-flash'];

function estimateCost(inputTokens, outputTokens, model = '') {
  const m = (model || '').toLowerCase();
  const key = Object.keys(MODEL_PRICING).filter(k => m.includes(k)).sort((a, b) => b.length - a.length)[0];
  const pricing = key ? MODEL_PRICING[key] : DEFAULT_PRICING;
  return (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
}

module.exports = { estimateCost };
