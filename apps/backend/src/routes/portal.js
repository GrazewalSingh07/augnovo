const express = require('express');
const V = require('../utils/validate');
const rateLimit = require('express-rate-limit');
const { PortalLink, Project, Bot, BotAnalyticsSnapshot, Session, Lead, PortalIssue, ClientAccount, ChatSession, User } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { clientProtect, tryClientAuth } = require('../middleware/clientAuth');
const { requireFeature } = require('../middleware/entitlements');
const { projectHasAddon } = require('../services/entitlementsService');
const billing = require('../services/billing');
const { ensureSubdomain } = require('../utils/portalSubdomain');
const portalDomainService = require('../services/portalDomainService');
const { isOwnerServing } = require('../services/ownerStatus');

// Data routes require a logged-in portal client WITH access to the link's
// project. The bare portal token stopped being sufficient once guessable
// subdomains resolve to it (and it closes the token-in-URL exposure too).
const assertClientAccess = (req, res, result) => {
  if (!req.client?.projects?.map(String).includes(String(result.link.project))) {
    res.status(403).json({ message: 'Access denied' });
    return false;
  }
  return true;
};

const router = express.Router();

// Rate limit public token routes. Portal tokens are the only credential a
// client sees for their read-only dashboard — brute-forcing them would be
// costly for us in DB queries. 60 req/min per IP+token is well above the
// dashboard's polling rate but low enough to make guessing infeasible.
const portalTokenLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => `${req.ip}:${req.params.token || ''}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please slow down.' },
});
// Portal management (create/list/toggle/delete links) is gated by the
// `clientPortal` feature. Public token access below is intentionally NOT gated
// so existing links keep serving even if the owner later downgrades.
const portalGate = [protect, requireFeature('clientPortal')];

// ============================================================
// PROTECTED ROUTES — for generating / managing portal links
// ============================================================

// POST /api/portal/links — create a portal link
router.post('/links', portalGate, async (req, res) => {
  const { projectId, name, expiresAt } = req.body;
  if (!projectId || !name) {
    return res.status(400).json({ message: 'projectId and name are required' });
  }

  // Verify project ownership
  const project = await Project.findOne({ _id: projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  // One portal per project — it is generated from the project name and is
  // what invites, custom domains and the Client Portals page all key on.
  const existing = await PortalLink.findOne({ project: projectId }).lean();
  if (existing) {
    return res.status(409).json({ message: 'This project already has a portal', link: existing });
  }

  const link = await PortalLink.create({
    project: projectId,
    name,
    expiresAt: expiresAt || null,
  });
  await ensureSubdomain(link, project.name);

  res.status(201).json(link);
});

// GET /api/portal/links/:projectId — list portal links for a project
router.get('/links/:projectId', portalGate, async (req, res) => {
  // Verify project ownership
  const project = await Project.findOne({ _id: req.params.projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  let links = await PortalLink.find({ project: req.params.projectId })
    .sort({ createdAt: -1 });

  // A project has ONE portal, generated from its name. Create it on first
  // view so the project page always has a link to show and share.
  if (!links.length) {
    const link = await PortalLink.create({ project: project._id, name: `${project.name} Portal` });
    await ensureSubdomain(link, project.name);
    links = [link];
  }

  // Lazy backfill: links created before subdomains existed get one now
  for (const link of links) {
    if (!link.subdomain) await ensureSubdomain(link, project.name);
  }

  res.json(links.map((l) => l.toObject()));
});

// GET /api/portal/links — every portal across the owner's projects (the
// "Client Portals" page). Declared after /links/:projectId is fine: the
// literal path has no param to be confused with.
router.get('/links', portalGate, async (req, res) => {
  const projects = await Project.find({ owner: req.user._id }).select('_id name clientName').lean();
  const byId = Object.fromEntries(projects.map((p) => [String(p._id), p]));
  const links = await PortalLink.find({ project: { $in: projects.map((p) => p._id) } })
    .sort({ createdAt: -1 })
    .lean();
  const clients = await ClientAccount.aggregate([
    { $match: { projects: { $in: projects.map((p) => p._id) } } },
    { $unwind: '$projects' },
    { $group: { _id: '$projects', count: { $sum: 1 } } },
  ]);
  const clientCount = Object.fromEntries(clients.map((c) => [String(c._id), c.count]));
  res.json(links.map((l) => ({
    ...l,
    project: byId[String(l.project)] || { _id: l.project, name: 'Unknown project' },
    clientCount: clientCount[String(l.project)] || 0,
  })));
});

// PATCH /api/portal/links/:linkId — toggle active status
router.patch('/links/:linkId', portalGate, async (req, res) => {
  const link = await PortalLink.findById(req.params.linkId);
  if (!link) return res.status(404).json({ message: 'Link not found' });

  // Verify ownership via project
  const project = await Project.findOne({ _id: link.project, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Link not found' });

  if (req.body.isActive !== undefined) link.isActive = !!req.body.isActive;
  if (req.body.name !== undefined) {
    try { link.name = V.str(req.body.name, 'Portal name', { max: 80, required: true }); } catch (e) { return res.status(400).json({ message: e.message }); }
  }
  await link.save();

  res.json(link);
});

// ── Custom domains (customer CNAMEs their own domain onto the portal) ────────
// Attaching a domain IS buying the per-project Custom domain add-on: we start
// paying AWS for the CloudFront tenant the moment the domain is attached, so
// the customer's £/month starts at the same moment (prorated today). A project
// that already has the add-on (replacing its domain, or re-attaching inside a
// paid period) is not charged again. Verify/remove are only portalGate.
router.post('/links/:linkId/custom-domain', portalGate, async (req, res, next) => {
  let charged = false;
  let projectId = null;
  try {
    const link = await PortalLink.findById(req.params.linkId).select('project').lean();
    const owned = link && await Project.exists({ _id: link.project, owner: req.user._id });
    if (!link || !owned) return res.status(404).json({ message: 'Portal link not found' });
    projectId = link.project;
    // Validate BEFORE charging — never bill for a domain we then reject.
    const domain = portalDomainService.normalizeDomain(req.body?.domain);
    const taken = await PortalLink.findOne({ 'customDomain.domain': domain, _id: { $ne: link._id } }).select('_id').lean();
    if (taken) return res.status(400).json({ message: 'That domain is already connected to another portal' });

    if (!(await projectHasAddon(req.user._id, projectId))) {
      const addonKey = await billing.resolveAddonKey(req.user._id, 'customDomain');
      const result = await billing.addAddon(req.user._id, addonKey, { projectId, returnTo: req.body?.returnTo });
      charged = true;
      // The bank wants the cardholder to confirm the charge. Nothing is
      // usable before it is paid, so the domain is NOT attached yet: the
      // modal sends them to pay, and they attach it once the add-on is on.
      if (result?.paymentRequired) {
        return res.json({
          paymentRequired: true, attached: false, payUrl: result.payUrl, amountDue: result.amountDue,
          message: `${result.message} Come back and connect ${domain} once the payment has gone through.`,
        });
      }
    }
    const updated = await portalDomainService.setCustomDomain(req.params.linkId, req.user._id, domain);
    res.json(updated);
  } catch (e) {
    // No refunds: if the attach failed after the add-on was bought, the
    // add-on stays on the project (paid) and the customer retries the attach
    // — projectHasAddon is true now, so nothing is charged again.
    if (charged && projectId) {
      e.message = `${e.message} The custom-domain add-on is active on this project; try connecting the domain again.`;
    }
    next(e);
  }
});

// POST /api/portal/links/:linkId/custom-domain/verify — re-check DNS/cert
router.post('/links/:linkId/custom-domain/verify', portalGate, async (req, res, next) => {
  try {
    const link = await portalDomainService.verifyCustomDomain(req.params.linkId, req.user._id);
    res.json(link);
  } catch (e) { next(e); }
});

// DELETE /api/portal/links/:linkId/custom-domain — disconnect the domain
router.delete('/links/:linkId/custom-domain', portalGate, async (req, res, next) => {
  try {
    const link = await portalDomainService.removeCustomDomain(req.params.linkId, req.user._id);
    // No domain → nothing to pay for: the add-on ends at period end (no refund).
    if (link?.project) {
      const addonKey = await billing.resolveAddonKey(req.user._id, 'customDomain');
      await billing.removeAddon(req.user._id, addonKey, { projectId: link.project }).catch((err) => {
        // "not on your plan" just means there was nothing to cancel
        if (err?.status !== 400) console.error('[portal-domain] add-on cancel after disconnect:', err.message);
      });
    }
    res.json(link);
  } catch (e) { next(e); }
});

// DELETE /api/portal/links/:linkId — delete a portal link
router.delete('/links/:linkId', portalGate, async (req, res) => {
  const link = await PortalLink.findById(req.params.linkId);
  if (!link) return res.status(404).json({ message: 'Link not found' });

  // Verify ownership via project
  const project = await Project.findOne({ _id: link.project, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Link not found' });

  // Every project has exactly one portal, created with it. It can be turned
  // off but not deleted; only stray extras on older projects can go.
  const others = await PortalLink.countDocuments({ project: link.project, _id: { $ne: link._id } });
  if (others === 0) return res.status(400).json({ message: 'A project always has its portal. Turn it off instead of deleting it.' });

  await link.deleteOne();
  res.json({ success: true });
});

// ============================================================
// PUBLIC ROUTES — accessed via token (no auth required)
// ============================================================

/**
 * Shared helper: validate portal token and return { link, project, bots }.
 * Returns null and sends an error response if invalid.
 */
async function resolvePortalToken(token, res) {
  const link = await PortalLink.findOne({ token });
  if (!link || !link.isActive) {
    res.status(404).json({ message: 'Portal link not found or inactive' });
    return null;
  }

  // Check expiry
  if (link.expiresAt && new Date(link.expiresAt) < new Date()) {
    res.status(410).json({ message: 'Portal link has expired' });
    return null;
  }

  const project = await Project.findById(link.project).lean();
  if (!project) {
    res.status(404).json({ message: 'Project not found' });
    return null;
  }
  // A deactivated owner's portals are offline until they log back in; a
  // lapsed subscriber's until they subscribe again.
  if (!(await isOwnerServing(project.owner))) {
    res.status(404).json({ message: 'This portal is currently unavailable' });
    return null;
  }

  const bots = await Bot.find({ project: link.project, deletedAt: null, isActive: true })
    .select('_id name description type isActive deploymentMode theme.botName publishedTheme.botName publishedTheme.primaryColor publishedTheme.backgroundColor publishedTheme.avatarUrl publishedTheme.welcomeMessage')
    .lean();

  // Update last accessed timestamp (fire and forget — but always .catch():
  // an unhandled rejection here would crash the process on Node >= 15)
  PortalLink.updateOne({ _id: link._id }, { lastAccessedAt: new Date() })
    .catch((err) => console.error('[portal] lastAccessedAt write failed:', err.message));

  return { link, project, bots };
}

// All /:token/* routes go through the rate limiter.
router.use('/:token', portalTokenLimiter);

// GET /api/portal/resolve-domain?host=acme.portal.augnovo.com — maps a portal
// subdomain to its token so the SPA can serve the portal at the domain root.
// Declared before GET /:token so "resolve-domain" isn't swallowed as a token.
router.get('/resolve-domain', async (req, res) => {
  const host = String(req.query.host || '').toLowerCase();
  // Accept <sub>.portal.augnovo.com and <sub>.portal.localhost[:port] (dev)
  const m = host.match(/^([a-z0-9-]{2,63})\.portal\.(augnovo\.com|localhost(:\d+)?)$/);

  // Anything else may be a customer's own domain CNAMEd onto the portal.
  // Status isn't checked here: DNS/TLS already gate who can reach us on that
  // host, and resolving during pending_dns lets owners preview before verify.
  const link = m
    ? await PortalLink.findOne({ subdomain: m[1], isActive: true }).select('token expiresAt').lean()
    : await portalDomainService.findLinkByCustomDomain(host).select('token expiresAt').lean();

  if (!link) return res.status(404).json({ message: 'Portal not found' });
  if (link.expiresAt && new Date(link.expiresAt) < new Date()) {
    return res.status(410).json({ message: 'Portal link has expired' });
  }
  res.json({ token: link.token });
});

// Declared BEFORE the /:token routes: otherwise Express matches the literal
// segment "client" as a token and answers "Portal link not found".
// GET /api/portal/client/issues — all issues raised by the authenticated client across all their projects
router.get('/client/issues', clientProtect, async (req, res) => {
  const projectIds = req.client.projects;
  if (!projectIds?.length) return res.json([]);

  const issues = await PortalIssue.find({ clientAccount: req.client._id })
    .sort({ createdAt: -1 })
    .lean();

  // Populate project names
  const projects = await Project.find({ _id: { $in: projectIds } }).select('name').lean();
  const projectMap = Object.fromEntries(projects.map(p => [p._id.toString(), p.name]));

  res.json(issues.map(i => ({
    ...i,
    projectName: projectMap[i.project?.toString()] || 'Unknown Project',
  })));
});

// GET /api/portal/:token — validate token. Anonymous viewers get login-screen
// branding ONLY: portal tokens are discoverable (guessable subdomains resolve
// to them via /resolve-domain), so the project details and bot roster require
// a logged-in client with access to this project — same rule as every data
// route below.
router.get('/:token', async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;

  const { link, project, bots } = result;

  const client = await tryClientAuth(req);
  const hasAccess = client?.projects?.map(String).includes(String(link.project));
  if (!hasAccess) {
    return res.json({
      project: {
        name: project.name,
        clientName: project.clientName,
        logoUrl: project.logoUrl || null,
      },
      requiresLogin: true,
      bots: [],
    });
  }

  // Who the client turns to (credits, access, issues): the project's named
  // contact, else the account owner. The client pays the agency, not us.
  const owner = await User.findById(project.owner).select('name email orgName').lean();
  const contact = {
    name: project.contactName || owner?.orgName || owner?.name || '',
    email: project.contactEmail || owner?.email || '',
  };

  res.json({
    project: {
      _id: project._id,
      name: project.name,
      clientName: project.clientName,
      description: project.description,
      industry: project.industry,
      logoUrl: project.logoUrl || null,
    },
    contact,
    bots: bots.map(b => ({
      _id: b._id,
      name: b.name,
      description: b.description,
      type: b.type,
      isActive: b.isActive,
      deploymentMode: b.deploymentMode || 'embed',
      // Published (client-facing) chat settings — safe display fields only
      settings: {
        botName: b.publishedTheme?.botName || b.theme?.botName || b.name,
        primaryColor: b.publishedTheme?.primaryColor || null,
        backgroundColor: b.publishedTheme?.backgroundColor || null,
        avatarUrl: b.publishedTheme?.avatarUrl || null,
        welcomeMessage: b.publishedTheme?.welcomeMessage || null,
      },
    })),
  });
});

// GET /api/portal/:token/usage — AI credit consumption for the client's view.
// STRICTLY PROJECT-SCOPED: consumption is summed over this project's bots
// only, and the percentage is against the credits the owner ALLOCATED to
// this project (monthlyCreditLimit) — never the account-wide plan allowance,
// which is none of the client's business.
router.get('/:token/usage', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;

  const { Subscription, TokenUsage } = require('@augnovo/db');
  const { monthlyWindowStart } = require('../utils/billingPeriod');

  // Window aligned to the owner's billing cycle so it matches enforcement
  const sub = await Subscription.findOne({
    user: result.project.owner,
    status: { $in: ['active', 'trialing', 'past_due'] },
  }).lean();
  const windowStart = monthlyWindowStart(sub);
  const botIds = result.bots.map(b => b._id);

  const perBotAgg = await TokenUsage.aggregate([
    { $match: { bot: { $in: botIds }, createdAt: { $gte: windowStart } } },
    { $group: { _id: '$bot', credits: { $sum: '$credits' }, requests: { $sum: 1 } } },
  ]);
  // The project total is what the cap enforces (widgetService
  // checkProjectCreditLimit): every bot in the project, deleted or paused
  // ones included — not only the bots listed on the portal.
  const projectAgg = await TokenUsage.aggregate([
    { $match: { project: result.project._id, createdAt: { $gte: windowStart } } },
    { $group: { _id: null, credits: { $sum: '$credits' } } },
  ]);
  const used = projectAgg[0]?.credits || 0;
  const limit = result.project.monthlyCreditLimit > 0 ? result.project.monthlyCreditLimit : null;
  const percent = limit ? Math.min(Math.round((used / limit) * 1000) / 10, 100) : null;

  res.json({
    windowStart,
    creditsUsed: used,            // this project's bots only
    creditsLimit: limit,          // credits allocated to this project (null = no allocation set)
    percentUsed: percent,
    perBot: perBotAgg.map(b => ({ botId: b._id, credits: b.credits, requests: b.requests })),
  });
});

// GET /api/portal/:token/analytics — analytics overview for all project bots
router.get('/:token/analytics', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;

  const { bots } = result;
  const botIds = bots.map(b => b._id);
  const period = req.query.period || '30d';

  const snaps = await BotAnalyticsSnapshot.find({
    bot: { $in: botIds },
    period,
  }).lean();

  const botMap = Object.fromEntries(bots.map(b => [b._id.toString(), b.name]));
  const snapMap = Object.fromEntries(snaps.map(s => [s.bot.toString(), s]));

  const perBot = botIds.map(id => {
    const s = snapMap[id.toString()] || {};
    return {
      botId: id,
      botName: botMap[id.toString()] || 'Unknown',
      tokens: s.totalTokens || 0,
      cost: Math.round((s.estimatedCostUsd || 0) * 10000) / 10000,
      requests: s.requests || 0,
      sessions: s.totalSessions || 0,
      leads: s.leadsCaptured || 0,
      feedback: {
        thumbsUp: s.thumbsUp || 0,
        thumbsDown: s.thumbsDown || 0,
      },
      avgLatency: s.avgLatencyMs || 0,
    };
  }).sort((a, b) => b.sessions - a.sessions);

  const totals = perBot.reduce((acc, b) => ({
    tokens: acc.tokens + b.tokens,
    cost: acc.cost + b.cost,
    requests: acc.requests + b.requests,
    sessions: acc.sessions + b.sessions,
    leads: acc.leads + b.leads,
    thumbsUp: acc.thumbsUp + b.feedback.thumbsUp,
    thumbsDown: acc.thumbsDown + b.feedback.thumbsDown,
  }), { tokens: 0, cost: 0, requests: 0, sessions: 0, leads: 0, thumbsUp: 0, thumbsDown: 0 });

  res.json({
    totals: {
      ...totals,
      cost: Math.round(totals.cost * 10000) / 10000,
    },
    perBot,
  });
});

// GET /api/portal/:token/sessions — recent sessions across all project bots
router.get('/:token/sessions', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;

  const { bots } = result;
  const botIds = bots.map(b => b._id);
  const botMap = Object.fromEntries(bots.map(b => [b._id.toString(), b.name]));

  const sessions = await Session.find({ bot: { $in: botIds } })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json(sessions.map(s => ({
    _id: s._id,
    botId: s.bot,
    botName: botMap[s.bot.toString()] || 'Unknown',
    sessionId: s.sessionId,
    source: s.source,
    summary: s.summary,
    messageCount: s.messageCount,
    durationSeconds: s.durationSeconds,
    outcome: s.outcome,
    country: s.country,
    deviceType: s.deviceType,
    createdAt: s.createdAt,
  })));
});

// GET /api/portal/:token/leads — recent leads across all project bots
router.get('/:token/leads', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;

  const { bots } = result;
  const botIds = bots.map(b => b._id);
  const botMap = Object.fromEntries(bots.map(b => [b._id.toString(), b.name]));

  const leads = await Lead.find({ bot: { $in: botIds } })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json(leads.map(l => ({
    _id: l._id,
    botId: l.bot,
    botName: botMap[l.bot.toString()] || 'Unknown',
    sessionId: l.sessionId,
    fields: l.fields,
    createdAt: l.createdAt,
  })));
});

// ── Bot detail (portal drill-down: conversations, leads, knowledge) ──────────

// Validates that :botId belongs to the portal's project; returns the bot or null
const resolvePortalBot = (result, botId) =>
  result.bots.find((b) => b._id.toString() === botId) || null;

// GET /api/portal/:token/bots/:botId/sessions — sessions for one bot
router.get('/:token/bots/:botId/sessions', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;
  const bot = resolvePortalBot(result, req.params.botId);
  if (!bot) return res.status(404).json({ message: 'Bot not found in this project' });

  const sessions = await Session.find({ bot: bot._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.json(sessions.map(s => ({
    _id: s._id,
    sessionId: s.sessionId,
    summary: s.summary,
    messageCount: s.messageCount,
    durationSeconds: s.durationSeconds,
    outcome: s.outcome,
    country: s.country,
    deviceType: s.deviceType,
    createdAt: s.createdAt,
  })));
});

// GET /api/portal/:token/bots/:botId/sessions/:sessionId/messages — transcript
router.get('/:token/bots/:botId/sessions/:sessionId/messages', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;
  const bot = resolvePortalBot(result, req.params.botId);
  if (!bot) return res.status(404).json({ message: 'Bot not found in this project' });

  const { Message } = require('@augnovo/db');
  const messages = await Message.find({ bot: bot._id, sessionId: req.params.sessionId })
    .sort({ createdAt: 1 })
    .limit(200)
    .select('role content feedback createdAt')
    .lean();

  res.json(messages);
});

// GET /api/portal/:token/bots/:botId/leads — leads for one bot
router.get('/:token/bots/:botId/leads', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;
  const bot = resolvePortalBot(result, req.params.botId);
  if (!bot) return res.status(404).json({ message: 'Bot not found in this project' });

  const leads = await Lead.find({ bot: bot._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.json(leads.map(l => ({
    _id: l._id,
    sessionId: l.sessionId,
    fields: l.fields,
    createdAt: l.createdAt,
  })));
});

// GET /api/portal/:token/bots/:botId/documents — knowledge base list
// (names and status only — never file URLs, storage keys, or indexed content)
router.get('/:token/bots/:botId/documents', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;
  const bot = resolvePortalBot(result, req.params.botId);
  if (!bot) return res.status(404).json({ message: 'Bot not found in this project' });

  const { Document } = require('@augnovo/db');
  const docs = await Document.find({ bot: bot._id })
    .sort({ createdAt: -1 })
    .select('originalName docTitle mimeType size status pageCount createdAt')
    .lean();

  res.json(docs);
});

// ── Issues (client raises, owner manages) ────────────────────────────────────

// GET /api/portal/:token/bots/:botId/app-users — PWA logged-in users for one bot
router.get('/:token/bots/:botId/app-users', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;

  const bot = result.bots.find(b => b._id.toString() === req.params.botId);
  if (!bot) return res.status(404).json({ message: 'Bot not found in this portal' });

  const sessions = await ChatSession.find({ botId: bot._id })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  res.json(sessions.map(s => ({
    _id: s._id,
    email: s.email,
    deviceLabel: s.deviceLabel,
    expiresAt: s.expiresAt,
    createdAt: s.createdAt,
  })));
});

// GET /api/portal/:token/issues — list issues (owner or client)
router.get('/:token/issues', clientProtect, async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;
  if (!assertClientAccess(req, res, result)) return;
  const issues = await PortalIssue.find({ project: result.project._id })
    .sort({ createdAt: -1 }).lean();
  res.json(issues);
});

// POST /api/portal/:token/issues — client raises an issue
router.post('/:token/issues', clientProtect, async (req, res) => {
  let title; let description; let priority;
  try {
    title = V.str(req.body.title, 'Title', { max: 150, required: true });
    description = V.str(req.body.description, 'Description', { max: 2000, multiline: true }) || '';
    priority = V.oneOf(req.body.priority, 'Priority', ['low', 'medium', 'high']);
  } catch (e) { return res.status(400).json({ message: e.message }); }
  const { botId } = req.body;

  const link = await PortalLink.findOne({ token: req.params.token, isActive: true });
  if (!link) return res.status(404).json({ message: 'Portal not found' });

  if (!req.client.projects.map(String).includes(String(link.project))) {
    return res.status(403).json({ message: 'Access denied' });
  }

  // Validate botId belongs to this project if provided
  let bot = null;
  if (botId) {
    bot = await Bot.findOne({ _id: botId, project: link.project }).lean();
    if (!bot) return res.status(400).json({ message: 'Bot not found in this project' });
  }

  const issue = await PortalIssue.create({
    project: link.project,
    bot: bot ? bot._id : null,
    botName: bot ? (bot.theme?.botName || bot.name) : '',
    clientAccount: req.client._id,
    raisedByName: req.client.name || req.client.email,
    title: title.trim(),
    description: description || '',
    priority: priority || 'medium',
  });
  res.status(201).json(issue);

  // Tell the agency: owner + the project's named contact, reply-to the client.
  // Fire-and-forget — the issue is saved regardless of mail.
  notifyIssueRaised(link, issue, req.client).catch((e) => console.error('[portal-issue] notify failed:', e.message));
});

const notifyIssueRaised = async (link, issue, client) => {
  const { sendBrandedEmail, escapeHtml } = require('../utils/email');
  const project = await Project.findById(link.project).select('name owner contactEmail').lean();
  const owner = project && await User.findById(project.owner).select('email name').lean();
  const to = [...new Set([owner?.email, project?.contactEmail].filter(Boolean).map((e) => e.toLowerCase()))];
  if (!to.length) return;
  const dashboard = (process.env.DASHBOARD_URL || 'https://app.augnovo.com').replace(/\/$/, '');
  const pr = { high: 'High', medium: 'Medium', low: 'Low' }[issue.priority] || 'Medium';
  await sendBrandedEmail({
    to,
    replyTo: client.email,
    subject: `[${pr}] New issue on ${project.name}: ${issue.title}`,
    preheader: `${issue.raisedByName} raised an issue on the ${project.name} portal.`,
    heading: 'A client raised an issue',
    intro: `<strong>${escapeHtml(issue.raisedByName)}</strong> raised a <strong>${pr.toLowerCase()}</strong>-priority issue on the <strong>${escapeHtml(project.name)}</strong> portal${issue.botName ? ` about <strong>${escapeHtml(issue.botName)}</strong>` : ''}.`,
    bodyHtml: `
      <p style="margin:0 0 6px;font-weight:600;color:#1b1740;">${escapeHtml(issue.title)}</p>
      ${issue.description ? `<p style="margin:0 0 16px;white-space:pre-line;color:#5b5875;">${escapeHtml(issue.description)}</p>` : ''}
      <p style="margin:0;color:#7c79a0;font-size:12px;">Reply to this email to respond to ${escapeHtml(client.email)} directly.</p>`,
    cta: { label: 'Open in Client Portals', url: `${dashboard}/portals/${link._id}` },
    footerNote: `You received this because you own the ${escapeHtml(project.name)} project on Augnovo.`,
  });
};

// PATCH /api/portal/:token/issues/:issueId — owner updates status
router.patch('/:token/issues/:issueId', protect, async (req, res) => {
  const link = await PortalLink.findOne({ token: req.params.token });
  if (!link) return res.status(404).json({ message: 'Portal not found' });

  const project = await Project.findOne({ _id: link.project, owner: req.user._id });
  if (!project) return res.status(403).json({ message: 'Access denied' });

  // Scope to the token's project — an arbitrary global issueId must not be mutable
  const issue = await PortalIssue.findOne({ _id: req.params.issueId, project: link.project });
  if (!issue) return res.status(404).json({ message: 'Issue not found' });

  if (req.body.status) {
    issue.status = req.body.status;
    if (req.body.status === 'resolved') issue.resolvedAt = new Date();
  }
  if (req.body.priority) issue.priority = req.body.priority;
  await issue.save();
  res.json(issue);
});

// GET /api/portal/project/:projectId/issues — owner lists all issues for a project
router.get('/project/:projectId/issues', protect, async (req, res) => {
  const project = await Project.findOne({ _id: req.params.projectId, owner: req.user._id });
  if (!project) return res.status(403).json({ message: 'Access denied' });
  const issues = await PortalIssue.find({ project: req.params.projectId })
    .sort({ createdAt: -1 }).lean();
  res.json(issues);
});


module.exports = router;
