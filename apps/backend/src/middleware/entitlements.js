const { Project, Bot, Document, TeamMember } = require('@augnovo/db');
const { getForUser, requiredPlanFor, invalidateEntitlements } = require('../services/entitlementsService');
const { PlanLimitError } = require('../utils/errors');

const attach = async (req, res, next) => {
  try {
    req.entitlements = await getForUser(req.user?._id);
    next();
  } catch (e) {
    console.error('attach entitlements failed:', e.message);
    next(e);
  }
};

const requireFeature = (feature) => async (req, res, next) => {
  try {
    const ent = req.entitlements || (await getForUser(req.user?._id));
    const value = ent.features?.[feature];
    // analytics is a tier string ('none' | 'basic' | 'advanced' | 'custom'); anything above 'none' passes
    const enabled = feature === 'analytics' ? value && value !== 'none' : value === true;
    if (enabled) return next();
    const requiredPlan = await requiredPlanFor({ feature });
    throw new PlanLimitError({
      feature,
      currentPlan: ent.plan?.slug || 'free',
      requiredPlan,
      message: `The "${feature}" feature is not available on your current plan.`,
    });
  } catch (e) {
    next(e);
  }
};

// Live counters per resource — bypass entitlements-cache to avoid a stale limit check
// right after a user just created something.
const _liveCount = {
  projects: (userId) => Project.countDocuments({ owner: userId }),
  bots: (userId) => Bot.countDocuments({ owner: userId, deletedAt: null }),
  teamMembers: (userId) => TeamMember.countDocuments({ owner: userId, status: { $ne: 'removed' } }).catch(() => 0),
  storageMB: async (userId) => {
    const agg = await Document.aggregate([
      { $lookup: { from: 'bots', localField: 'bot', foreignField: '_id', as: 'botInfo' } },
      { $match: { 'botInfo.owner': userId } },
      { $group: { _id: null, totalBytes: { $sum: { $ifNull: ['$size', 0] } } } },
    ]);
    return agg[0]?.totalBytes ? Math.ceil(agg[0].totalBytes / (1024 * 1024)) : 0;
  },
};

const requireQuota = (resource, delta = 1) => async (req, res, next) => {
  try {
    const ent = req.entitlements || (await getForUser(req.user?._id));
    const limit = ent.limits?.[resource];
    if (limit == null) return next(); // unknown resource — don't block

    const current = _liveCount[resource] ? await _liveCount[resource](req.user._id) : (ent.usage?.[resource] || 0);
    if (current + delta <= limit) return next();

    const requiredPlan = await requiredPlanFor({ resource, needed: current + delta });
    throw new PlanLimitError({
      resource,
      currentPlan: ent.plan?.slug || 'free',
      requiredPlan,
      current,
      limit,
      message: `You've reached your plan's limit for ${resource} (${current}/${limit}).`,
    });
  } catch (e) {
    next(e);
  }
};

// Custom guard for storage — the "delta" depends on the incoming file size, so
// requireQuota's static delta doesn't fit. Run this AFTER multer parses req.file.
const requireStorageForUpload = async (req, res, next) => {
  try {
    if (!req.file) return next();
    const incomingMB = Math.ceil((req.file.size || 0) / (1024 * 1024)) || 1;
    const ent = req.entitlements || (await getForUser(req.user?._id));
    const limit = ent.limits?.storageMB;
    if (limit == null) return next();
    const current = await _liveCount.storageMB(req.user._id);
    if (current + incomingMB <= limit) return next();
    const requiredPlan = await requiredPlanFor({ resource: 'storageMB', needed: current + incomingMB });
    throw new PlanLimitError({
      resource: 'storageMB',
      currentPlan: ent.plan?.slug || 'free',
      requiredPlan,
      current,
      limit,
      message: `Uploading this file (${incomingMB} MB) would exceed your plan's storage limit (${current}/${limit} MB used).`,
    });
  } catch (e) {
    next(e);
  }
};

// Called after any create/delete that changes usage counts so the next /me
// reflects the current state without waiting 30s for the cache to expire.
const invalidateAfter = (req, _res, next) => {
  if (req.user?._id) invalidateEntitlements(req.user._id);
  next();
};

module.exports = { attach, requireFeature, requireQuota, requireStorageForUpload, invalidateAfter };
