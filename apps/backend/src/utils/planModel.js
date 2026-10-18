const { Subscription, Plan } = require('@augnovo/db');

// Real model routing per plan tier. Plan.features.model values:
//   'flash' (default) → the standard chat model
//   'pro'             → Gemini 2.5 Pro     ($1.25/$10 per 1M — ~4-5x cost;
//                        only put a plan on it if its price accounts for that)
// Legacy 'haiku'/'sonnet' values in old plan docs map to flash/pro.
//
// The standard tier is Gemini 2.5 Flash. GPT-5 mini was trialled here in
// October 2026: cheaper on paper, but as the answer step it wrote tool calls
// and raw tool results into customer-facing replies and invented support
// scripts, so it was reverted. CHAT_MODEL_FLASH in the backend's .env wins
// over the default either way.
const FLASH = process.env.CHAT_MODEL_FLASH || process.env.CHAT_MODEL_HAIKU || 'openrouter/google/gemini-2.5-flash';
const PRO = process.env.CHAT_MODEL_PRO || 'openrouter/google/gemini-2.5-pro';

const slugForPlanModel = (model) =>
  (model === 'pro' || model === 'sonnet') ? PRO : FLASH;

const _planCache = new Map();
const CACHE_TTL_MS = 60_000;

const _cacheGet = (key) => {
  const entry = _planCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) { _planCache.delete(key); return null; }
  return entry.value;
};
const _cacheSet = (key, value) => _planCache.set(key, { value, at: Date.now() });

/**
 * Resolve the OpenRouter chat-model slug for a user based on their active
 * plan's `features.model`. Falls back to Flash if no active subscription or
 * on lookup failure — chat should never fail because of billing.
 */
const chatModelForUser = async (userId) => {
  if (!userId) return FLASH;
  const cached = _cacheGet(String(userId));
  if (cached) return cached;

  try {
    const sub = await Subscription.findOne({
      user: userId,
      status: { $in: ['active', 'trialing', 'past_due'] },
    }).lean();
    if (!sub) { _cacheSet(String(userId), FLASH); return FLASH; }
    const plan = await Plan.findById(sub.plan).lean();
    const slug = slugForPlanModel(plan?.features?.model);
    _cacheSet(String(userId), slug);
    return slug;
  } catch (e) {
    console.error('chatModelForUser lookup failed, defaulting to Flash:', e.message);
    return FLASH;
  }
};

module.exports = { chatModelForUser, slugForPlanModel, FLASH, PRO, HAIKU: FLASH };
