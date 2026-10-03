// The ONE place enterprise usage terms are resolved. Billing (invoice items),
// the chat cap (overage cap) and the internal dashboard summary all read the
// same numbers, so what ops configure is what is charged and what is shown.
//
//   includedTokens — tokens covered by the platform fee each monthly window:
//                    the deal's customCreditLimit (credits × 600) when set,
//                    else the plan's tokensPerMonth / creditsPerMonth.
//   ratePer1M      — £ per 1,000,000 tokens above that: the deal's
//                    tokenRatePer1KCredits (1K credits = 600K tokens) when
//                    set, else the plan's tokenRate.
const TOKENS_PER_CREDIT = 600;

const enterpriseTerms = (sub, plan) => {
  const customCredits = sub?.enterprise?.customCreditLimit;
  const includedTokens = customCredits != null && customCredits > 0
    ? customCredits * TOKENS_PER_CREDIT
    : (plan?.limits?.tokensPerMonth ?? (plan?.limits?.creditsPerMonth ? plan.limits.creditsPerMonth * TOKENS_PER_CREDIT : 0));
  const per1K = sub?.enterprise?.tokenRatePer1KCredits;
  const ratePer1M = per1K != null && per1K > 0
    ? per1K * (1_000_000 / (1000 * TOKENS_PER_CREDIT))
    : (plan?.tokenRate || 0);
  return { includedTokens, ratePer1M };
};

module.exports = { enterpriseTerms, TOKENS_PER_CREDIT };
