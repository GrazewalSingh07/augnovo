// Estimated cost per 1M tokens for supported models (USD)
// Update these as pricing changes
const MODEL_PRICING = {
  'claude-3-5-haiku':  { input: 1.00, output: 5.00 },
  'claude-3-haiku':    { input: 0.25, output: 1.25 },
  'claude-3-5-sonnet': { input: 3.00, output: 15.00 },
  'claude-3-sonnet':   { input: 3.00, output: 15.00 },
  'claude-sonnet-4':   { input: 3.00, output: 15.00 },
  'claude-haiku-4':    { input: 1.00, output: 5.00 },
};

const DEFAULT_PRICING = { input: 3.00, output: 15.00 };

function estimateCost(inputTokens, outputTokens, model = '') {
  const key = Object.keys(MODEL_PRICING).find(k => model.toLowerCase().includes(k));
  const pricing = key ? MODEL_PRICING[key] : DEFAULT_PRICING;
  return (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
}

module.exports = { estimateCost };
