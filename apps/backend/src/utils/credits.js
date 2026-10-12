// 1 credit = 600 tokens. Sized so every plan holds >=20% margin even at
// 100% utilization on Gemini 2.5 Flash ($0.30/$2.50 per 1M, ~90/10 mix):
// Starter 41%, Pro 22%, Business 22%, top-up 58%, enterprise ~21% (£499/1.7M).
// The pipeline now runs on GPT-5 mini ($0.25/$2.00), ~17% cheaper per token
// at that mix, so every margin above only improves; the credit size stays.
// Customer-visible credit counts are unchanged - only the token backing.
const TOKENS_PER_CREDIT = 600;

function tokensToCredits(tokens) {
  return Math.ceil(tokens / TOKENS_PER_CREDIT);
}

function creditsToTokens(credits) {
  return credits * TOKENS_PER_CREDIT;
}

module.exports = { TOKENS_PER_CREDIT, tokensToCredits, creditsToTokens };
