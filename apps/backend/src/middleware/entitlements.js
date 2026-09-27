const { Project, Bot, Document, TeamMember } = require('@augnovo/db');
const { getForUser, requiredPlanFor, invalidateEntitlements, projectHasAddon } = require('../services/entitlementsService');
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

// Project-scoped paid add-on gate (custom domain). `resolveProjectId(req)`
// returns the project the request is about; the 402 carries code
// ADDON_REQUIRED so the dashboard opens the add-on purchase flow rather
// than the plan-upgrade modal.
const requireProjectAddon = (key, resolveProjectId) => async (req, res, next) => {
  try {
    const projectId = await resolveProjectId(req);
    if (projectId && (await projectHasAddon(req.user._id, projectId, key))) return next();
    const ent = req.entitlements || (await getForUser(req.user?._id));
    const err = new PlanLimitError({
      code: 'ADDON_REQUIRED',
      feature: key,
      currentPlan: ent.plan?.slug || 'free',
      requiredPlan: ent.plan?.slug && ent.plan.slug !== 'free' ? ent.plan.slug : 'starter',
      message: 'This project needs the Custom domain add-on.',
    });
    err.projectId = projectId ? String(projectId) : null;
    next(err);
  } catch (e) {
    next(e);
  }
};

// Live counters per resource — bypass entitlements-cache to avoid a stale limit check
// right after a user just created something.
const _liveCount = {
  projects: (userId) => Project.countDocuments({ owner: userId }),
  bots: (userId) => Bot.countDocuments({ owner: userId, deletedAt: null }),
  // Team members have no owner field — they hang off projects. Count members
  // across all projects the user owns. (The old query filtered on a
  // nonexistent `owner` field and always returned 0, so the plan limit was
  // never enforced; the .catch(() => 0) additionally read DB failures as
  // "no members". Errors now propagate → 500, fail-closed like the others.)
  teamMembers: async (userId) => {
    const projectIds = await Project.find({ owner: userId }).distinct('_id');
    if (!projectIds.length) return 0;
    return TeamMember.countDocuments({ project: { $in: projectIds }, status: { $ne: 'removed' } });
  },
  storageMB: async (userId) => {
    const agg = await Document.aggregate([
      { $lookup: { from: 'bots', localField: 'bot', foreignField: '_id', as: 'botInfo' } },
      { $match: { 'botInfo.owner': userId } },
      { $group: { _id: null, totalBytes: { $sum: { $ifNull: ['$size', 0] } } } },
    ]);
    return agg[0]?.totalBytes ? Math.ceil(agg[0].totalBytes / (1024 * 1024)) : 0;
  },
};

// Core quota check against an arbitrary user's plan. Returns null when within
// limits, or a PlanLimitError to throw/forward. Exposed separately from the
// middleware because some quotas belong to someone other than req.user — e.g.
// a project ADMIN inviting a team member consumes the project OWNER's quota.
const checkQuota = async (userId, resource, delta = 1, entOverride = null) => {
  const ent = entOverride || (await getForUser(userId));
  const limit = ent.limits?.[resource];
  if (limit == null) return null; // unknown resource — don't block

  const current = _liveCount[resource] ? await _liveCount[resource](userId) : (ent.usage?.[resource] || 0);
  if (current + delta <= limit) return null;

  const requiredPlan = await requiredPlanFor({ resource, needed: current + delta });
  return new PlanLimitError({
    resource,
    currentPlan: ent.plan?.slug || 'free',
    requiredPlan,
    current,
    limit,
    message: `You've reached your plan's limit for ${resource} (${current}/${limit}).`,
  });
};

const requireQuota = (resource, delta = 1) => async (req, res, next) => {
  try {
    const err = await checkQuota(req.user?._id, resource, delta, req.entitlements || null);
    if (err) throw err;
    next();
  } catch (e) {
    next(e);
  }
};

// Storage check for any knowledge that lands in Document.size — uploads,
// pasted text, crawled sites, connector docs. Throws a PlanLimitError when
// `incomingBytes` more would exceed the plan; `what` names the thing in the
// message ("this file", "these pages").
const assertStorageFor = async (userId, incomingBytes, what = 'this file', entOverride = null) => {
  const incomingMB = Math.ceil((incomingBytes || 0) / (1024 * 1024)) || 1;
  const ent = entOverride || (await getForUser(userId));
  const limit = ent.limits?.storageMB;
  if (limit == null) return;
  const current = await _liveCount.storageMB(userId);
  if (current + incomingMB <= limit) return;
  const requiredPlan = await requiredPlanFor({ resource: 'storageMB', needed: current + incomingMB });
  throw new PlanLimitError({
    resource: 'storageMB',
    currentPlan: ent.plan?.slug || 'free',
    requiredPlan,
    current,
    limit,
    message: `Adding ${what} (${incomingMB} MB) would exceed your plan's storage limit (${current}/${limit} MB used).`,
  });
};

// Custom guard for storage — the "delta" depends on the incoming file size, so
// requireQuota's static delta doesn't fit. Run this AFTER multer parses req.file.
const requireStorageForUpload = async (req, res, next) => {
  try {
    if (!req.file) return next();
    await assertStorageFor(req.user._id, req.file.size, 'this file', req.entitlements);
    return next();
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

// Knowledge-base work (uploads, re-indexing, crawls, connector syncs) spends
// AI-service tokens exactly like chat does, so it stops at the same monthly
// credit cap. Surfaces as a structured 402 so the dashboard opens the
// top-up/upgrade modal instead of a bare error toast.
const requireCredits = async (req, res, next) => {
  try {
    // Lazy require: widgetService pulls in a lot of the app; avoid a load cycle.
    const { checkTokenLimit } = require('../services/widgetService');
    const gate = await checkTokenLimit(req.user._id);
    if (gate.allowed) return next();
    const ent = req.entitlements || (await getForUser(req.user?._id));
    throw new PlanLimitError({
      resource: 'credits',
      currentPlan: ent.plan?.slug || 'free',
      requiredPlan: await requiredPlanFor({ resource: 'creditsPerMonth', needed: (gate.used || 0) + 1 }),
      current: gate.used,
      limit: gate.limit,
      message: 'Monthly credit limit reached — top up or upgrade your plan to add or index more knowledge.',
    });
  } catch (e) {
    next(e);
  }
};

module.exports = { attach, requireFeature, requireQuota, checkQuota, requireStorageForUpload, assertStorageFor, requireCredits, requireProjectAddon, invalidateAfter };
