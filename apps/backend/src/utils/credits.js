const TOKENS_PER_CREDIT = 1000;

function tokensToCredits(tokens) {
  return Math.ceil(tokens / TOKENS_PER_CREDIT);
}

function creditsToTokens(credits) {
  return credits * TOKENS_PER_CREDIT;
}

module.exports = { TOKENS_PER_CREDIT, tokensToCredits, creditsToTokens };
