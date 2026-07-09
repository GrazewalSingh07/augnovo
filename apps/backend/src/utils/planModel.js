const { Subscription, Plan } = require('@augnovo/db');

const HAIKU = process.env.CHAT_MODEL_HAIKU || 'openrouter/anthropic/claude-haiku-4.5';
const SONNET = process.env.CHAT_MODEL_SONNET || 'openrouter/anthropic/claude-sonnet-4.6';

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
 * Resolve the OpenRouter chat-model slug for a user based on their active plan's
 * `features.model` field. Falls back to Haiku (Free tier default) if no active
 * subscription or on lookup failure — chat should never fail because of billing.
 */
const chatModelForUser = async (userId) => {
  if (!userId) return HAIKU;
  const cached = _cacheGet(String(userId));
  if (cached) return cached;

  try {
    const sub = await Subscription.findOne({ user: userId, status: 'active' }).lean();
    if (!sub) { _cacheSet(String(userId), HAIKU); return HAIKU; }
    const plan = await Plan.findById(sub.plan).lean();
    const tier = plan?.features?.model || 'haiku';
    const model = tier === 'sonnet' ? SONNET : HAIKU;
    _cacheSet(String(userId), model);
    return model;
  } catch (e) {
    console.error('chatModelForUser lookup failed, defaulting to Haiku:', e.message);
    return HAIKU;
  }
};

module.exports = { chatModelForUser, HAIKU, SONNET };
