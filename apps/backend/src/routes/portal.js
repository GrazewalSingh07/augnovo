const express = require('express');
const rateLimit = require('express-rate-limit');
const { PortalLink, Project, Bot, BotAnalyticsSnapshot, Session, Lead } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireFeature } = require('../middleware/entitlements');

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

  const link = await PortalLink.create({
    project: projectId,
    name,
    expiresAt: expiresAt || null,
  });

  res.status(201).json(link);
});

// GET /api/portal/links/:projectId — list portal links for a project
router.get('/links/:projectId', portalGate, async (req, res) => {
  // Verify project ownership
  const project = await Project.findOne({ _id: req.params.projectId, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const links = await PortalLink.find({ project: req.params.projectId })
    .sort({ createdAt: -1 })
    .lean();

  res.json(links);
});

// PATCH /api/portal/links/:linkId — toggle active status
router.patch('/links/:linkId', portalGate, async (req, res) => {
  const link = await PortalLink.findById(req.params.linkId);
  if (!link) return res.status(404).json({ message: 'Link not found' });

  // Verify ownership via project
  const project = await Project.findOne({ _id: link.project, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Link not found' });

  if (req.body.isActive !== undefined) link.isActive = req.body.isActive;
  if (req.body.name !== undefined) link.name = req.body.name;
  await link.save();

  res.json(link);
});

// DELETE /api/portal/links/:linkId — delete a portal link
router.delete('/links/:linkId', portalGate, async (req, res) => {
  const link = await PortalLink.findById(req.params.linkId);
  if (!link) return res.status(404).json({ message: 'Link not found' });

  // Verify ownership via project
  const project = await Project.findOne({ _id: link.project, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Link not found' });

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

  const bots = await Bot.find({ project: link.project, deletedAt: null, isActive: true }).select('_id name description type isActive theme.botName').lean();

  // Update last accessed timestamp (fire and forget)
  PortalLink.updateOne({ _id: link._id }, { lastAccessedAt: new Date() }).exec();

  return { link, project, bots };
}

// All /:token/* routes go through the rate limiter.
router.use('/:token', portalTokenLimiter);

// GET /api/portal/:token — validate token, return project info + bot list
router.get('/:token', async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;

  const { project, bots } = result;
  res.json({
    project: {
      _id: project._id,
      name: project.name,
      clientName: project.clientName,
      description: project.description,
      industry: project.industry,
    },
    bots: bots.map(b => ({
      _id: b._id,
      name: b.name,
      description: b.description,
      type: b.type,
      isActive: b.isActive,
    })),
  });
});

// GET /api/portal/:token/analytics — analytics overview for all project bots
router.get('/:token/analytics', async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;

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
router.get('/:token/sessions', async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;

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
router.get('/:token/leads', async (req, res) => {
  const result = await resolvePortalToken(req.params.token, res);
  if (!result) return;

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

module.exports = router;
