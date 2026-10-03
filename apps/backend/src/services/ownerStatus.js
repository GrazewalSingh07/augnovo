// Is the person who owns this bot / project still an active customer?
//
// A deactivated (or erased) owner's bots must stop answering and their
// portals must stop opening the moment they deactivate, and start again the
// moment they log back in. Every public request would otherwise cost a User
// lookup, so answers are cached briefly; deactivate/reactivate clear it.
const { User, Bot } = require('@augnovo/db');

const TTL_MS = 30_000;
const _cache = new Map(); // ownerId -> { active, at }

const isOwnerActive = async (ownerId) => {
  if (!ownerId) return false;
  const key = String(ownerId);
  const hit = _cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.active;
  const owner = await User.findById(ownerId).select('deactivatedAt deletedAt').lean();
  const active = !!owner && !owner.deactivatedAt && !owner.deletedAt;
  _cache.set(key, { active, at: Date.now() });
  return active;
};

const invalidateOwnerStatus = (ownerId) => { if (ownerId) _cache.delete(String(ownerId)); };

// For background workers: bot ids whose owner is not active, so queued work
// for them is left alone (it resumes untouched when the owner comes back).
const inactiveOwnerBotIds = async () => {
  const owners = await User.find({ $or: [{ deactivatedAt: { $ne: null } }, { deletedAt: { $ne: null } }] }).distinct('_id');
  if (!owners.length) return [];
  return Bot.find({ owner: { $in: owners } }).distinct('_id');
};

module.exports = { isOwnerActive, invalidateOwnerStatus, inactiveOwnerBotIds };
