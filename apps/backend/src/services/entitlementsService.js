const { Subscription, Plan, Project, Bot, Document, CrawledPage, TeamMember, Addon } = require('@augnovo/db');

// Free-tier defaults used as a safety net. If the Free plan is missing from the
// DB (fresh install, seed skipped, DB unreachable at boot), the app still works
// — no user gets accidentally upgraded and no user gets accidentally locked out.
const FREE_DEFAULTS = {
  plan: { slug: 'free', name: 'Free', price: 0 },
  limits: {
    projects: 1,
    bots: 1,
    creditsPerMonth: 50,
    knowledgeSources: 3,
    storageMB: 10,
    pagesPerCrawl: 10,
    teamMembers: 1,
  },
  features: {
    model: 'flash',
    analytics: 'none',
    support: 'community',
    slaGuarantee: false,
    customBranding: false,
    customDomain: false,
    clientPortal: false,
    teamEnabled: false,
    connectors: false,
    docsConnector: false,
  },
};

const _cache = new Map();
const CACHE_TTL_MS = 30_000;
const _cacheGet = (k) => {
  const e = _cache.get(k);
  if (!e) return null;
  if (Date.now() - e.at > CACHE_TTL_MS) { _cache.delete(k); return null; }
  return e.value;
};
const _cacheSet = (k, v) => _cache.set(k, { value: v, at: Date.now() });
const invalidateEntitlements = (userId) => {
  _cache.delete(String(userId));
  // Serving state (bots/portals) follows the subscription — clear it too.
  try { require('./ownerStatus').invalidateOwnerStatus(userId); } catch {}
};

// Everything off: the account's paid plan ended and nothing is granted until
// a plan is bought again (bots, portals, uploads, crawls, team, connectors).
const SUSPENDED_SHAPE = (lastPlan) => ({
  plan: { slug: 'suspended', name: 'Subscription ended', price: 0, isEnterprise: false, previous: { slug: lastPlan.slug, name: lastPlan.name } },
  limits: { projects: 0, bots: 0, creditsPerMonth: 0, knowledgeSources: 0, storageMB: 0, pagesPerCrawl: 0, teamMembers: 0 },
  features: { ...FREE_DEFAULTS.features, analytics: 'none', slaGuarantee: false, customBranding: false, customDomain: false, clientPortal: false, teamEnabled: false, connectors: false, docsConnector: false },
  suspended: true,
});

const _resolvePlanForUser = async (userId) => {
  try {
    const sub = await Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).lean();
    if (sub) {
      const plan = await Plan.findById(sub.plan).lean();
      if (plan) return plan;
    }
    // No live subscription. If the most recent one was a PAID plan that
    // ended, the account is paused — not a Free account.
    const last = await Subscription.findOne({ user: userId }).sort({ createdAt: -1 }).select('plan').lean();
    if (last?.plan) {
      const lastPlan = await Plan.findById(last.plan).select('slug name isFree').lean();
      if (lastPlan && !lastPlan.isFree) return { __suspended: true, lastPlan };
    }
    // Fall back to the Free plan in DB
    const free = await Plan.findOne({ slug: 'free', isActive: true }).lean();
    if (free) return free;
  } catch (e) {
    console.error('entitlements: plan lookup failed, using hardcoded Free defaults:', e.message);
  }
  return null; // signal caller to use FREE_DEFAULTS
};

const _usageForUser = async (userId) => {
  const [projects, bots, storageAgg, teamMembers] = await Promise.all([
    Project.countDocuments({ owner: userId }),
    Bot.countDocuments({ owner: userId, deletedAt: null }),
    Document.aggregate([
      { $lookup: { from: 'bots', localField: 'bot', foreignField: '_id', as: 'botInfo' } },
      { $match: { 'botInfo.owner': userId } },
      { $group: { _id: null, totalBytes: { $sum: { $ifNull: ['$size', 0] } } } },
    ]),
    TeamMember.countDocuments({ owner: userId, status: { $ne: 'removed' } }).catch(() => 0),
  ]);
  const storageMB = storageAgg[0]?.totalBytes ? Math.ceil(storageAgg[0].totalBytes / (1024 * 1024)) : 0;
  return { projects, bots, storageMB, teamMembers };
};

// Cache only the plan/limits/features half (rarely changes). Usage is always
// counted live so deleting a bot immediately frees the quota slot — no waiting
// on a 30s cache TTL for the sidebar / gates to reflect reality.
// Paid add-ons layered on top of the plan. An add-on counts while it is
// 'active' or still running out a paid period ('cancelling' with a future
// endsAt). Account-scoped add-ons flip the matching plan feature on;
// project-scoped ones (custom domain) are checked per project via
// projectHasAddon() because the plan feature alone says nothing.
// An add-on whose charge was never collected (pendingPayment) grants nothing
// until Stripe reports it paid — see stripe.js _settlePendingAddons.
const addonIsLive = (a) => !!a && !a.pendingPayment && (a.status === 'active' || (a.status === 'cancelling' && a.endsAt && new Date(a.endsAt).getTime() > Date.now()));

const _resolveAddons = async (userId) => {
  try {
    const [sub, catalog] = await Promise.all([
      Subscription.findOne({ user: userId, status: { $in: ['active', 'trialing', 'past_due'] } }).select('addons').lean(),
      Addon.find({}).select('key featureKey freeForAll isTest isActive').lean(),
    ]);
    // What an add-on GRANTS is its featureKey, never its key — that is what
    // lets a £1 test clone behave exactly like the real one.
    const grants = Object.fromEntries(catalog.map((a) => [a.key, a.featureKey]));
    // Add-ons Heimdall has made free for everyone grant their feature to
    // every account, held or not.
    const freeFeatures = [...new Set(catalog.filter((a) => a.freeForAll && a.isActive !== false && !a.isTest).map((a) => a.featureKey))];
    const live = (sub?.addons || []).filter(addonIsLive);
    const byFeature = (feature) => live.find((a) => (grants[a.key] || a.key) === feature) || null;
    const projects = await Project.find({ owner: userId, 'customDomainAddon.status': { $in: ['active', 'cancelling'] } })
      .select('customDomainAddon').lean();
    const conn = byFeature('connectors');
    const docs = byFeature('docsConnector');
    return {
      connectors: conn ? { status: conn.status, endsAt: conn.endsAt || null } : null,
      docsConnector: docs ? { status: docs.status, endsAt: docs.endsAt || null } : null,
      // Surfaced so the UI can say "awaiting payment" instead of "not added"
      pendingPayment: (sub?.addons || []).some((a) => a.pendingPayment) || projects.some((p) => p.customDomainAddon?.pendingPayment),
      customDomainProjects: projects.filter((p) => addonIsLive(p.customDomainAddon)).map((p) => String(p._id)),
      freeFeatures,
    };
  } catch (e) {
    console.error('entitlements: add-on lookup failed:', e.message);
    return { connectors: null, docsConnector: null, customDomainProjects: [], freeFeatures: [] };
  }
};

const _resolvePlanShape = async (userId) => {
  const [planDoc, addons] = await Promise.all([_resolvePlanForUser(userId), _resolveAddons(userId)]);
  if (planDoc?.__suspended) {
    const shape = SUSPENDED_SHAPE(planDoc.lastPlan);
    shape.addons = { connectors: null, docsConnector: null, customDomainProjects: [], pendingPayment: false, freeFeatures: [] };
    return shape;
  }
  const shape = planDoc
    ? {
      plan: { slug: planDoc.slug, name: planDoc.name, price: planDoc.price, isEnterprise: !!planDoc.isEnterprise },
      limits: { ...FREE_DEFAULTS.limits, ...(planDoc.limits || {}) },
      features: { ...FREE_DEFAULTS.features, ...(planDoc.features || {}) },
    }
    : { plan: FREE_DEFAULTS.plan, limits: { ...FREE_DEFAULTS.limits }, features: { ...FREE_DEFAULTS.features } };
  if (addons.connectors) shape.features.connectors = true;
  if (addons.docsConnector) shape.features.docsConnector = true;
  for (const f of addons.freeFeatures || []) {
    if (f === 'connectors' || f === 'docsConnector') shape.features[f] = true;
  }
  shape.addons = addons;
  return shape;
};

// Live (uncached) per-project check for the custom-domain add-on.
// Per-project add-on check. `key` is the FEATURE ("customDomain"), so a £1
// test clone satisfies it exactly like the real add-on does.
const projectHasAddon = async (userId, projectId, key = 'customDomain') => {
  if (key !== 'customDomain') return false;
  const project = await Project.findOne({ _id: projectId, owner: userId }).select('customDomainAddon').lean();
  if (!project) return false;
  if (addonIsLive(project.customDomainAddon)) return true;
  // Free for everyone (Heimdall toggle): any project the owner has qualifies.
  return !!(await Addon.exists({ featureKey: 'customDomain', freeForAll: true, isActive: true, isTest: { $ne: true } }));
};

const getForUser = async (userId) => {
  if (!userId) return { ...FREE_DEFAULTS, usage: { projects: 0, bots: 0, storageMB: 0, teamMembers: 0 } };

  const cacheKey = String(userId);
  let shape = _cacheGet(cacheKey);
  if (!shape) {
    shape = await _resolvePlanShape(userId);
    _cacheSet(cacheKey, shape);
  }
  const usage = await _usageForUser(userId);
  return { ...shape, usage };
};

/**
 * Return the slug of the cheapest plan whose feature/limit satisfies the check.
 * Used in PlanLimitError payloads so the frontend can nudge users to the right
 * upgrade instead of showing a generic "upgrade" CTA.
 */
const requiredPlanFor = async ({ feature, resource, needed }) => {
  const paidPlans = await Plan.find({ isActive: true, isFree: false, isEnterprise: false })
    .sort({ price: 1 })
    .lean();
  for (const p of paidPlans) {
    if (feature) {
      const v = p.features?.[feature];
      if (feature === 'analytics') { if (v && v !== 'none') return p.slug; }
      else if (v === true) return p.slug;
    }
    if (resource && needed != null) {
      const limit = p.limits?.[resource];
      if (limit && limit >= needed) return p.slug;
    }
  }
  return 'business';
};

module.exports = { getForUser, invalidateEntitlements, requiredPlanFor, projectHasAddon, addonIsLive, FREE_DEFAULTS };
