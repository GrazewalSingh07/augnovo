const express = require('express');
const { Lead, Session, Message } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const botService = require('../services/botService');

const router = express.Router({ mergeParams: true });
router.use(protect);

/**
 * All routes are mounted under /api/bots/:botId/gdpr and scoped so the bot
 * owner can ONLY act on data belonging to their own bot. Matching by:
 *   - email  → Lead.fields.email (case-insensitive), any variant
 *   - session → Session.sessionId OR Session.visitorId
 * Either identifier is accepted; both narrow the query when both are given.
 */
const scoped = async (req, res, next) => {
  try {
    req.bot = await botService.getById(req.params.botId, req.user._id);
    next();
  } catch (e) { next(e); }
};

// Normalize + escape user input for regex
const escapeRegex = (s = '') => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildMatchers = ({ email, sessionId }) => {
  const leadFilter = {};
  const sessionFilter = {};
  if (email) {
    const rx = new RegExp(`^${escapeRegex(email.trim())}$`, 'i');
    // Leads store fields as a Mixed / Map; probe common casings.
    leadFilter.$or = [
      { 'fields.email': rx },
      { 'fields.Email': rx },
      { 'fields.email_address': rx },
    ];
  }
  if (sessionId && typeof sessionId === 'string') {
    if (leadFilter.sessionId === undefined) leadFilter.sessionId = sessionId;
    sessionFilter.$or = [{ sessionId }, { visitorId: sessionId }];
  }
  return { leadFilter, sessionFilter };
};

const collectMatches = async (bot, { email, sessionId }) => {
  const { leadFilter, sessionFilter } = buildMatchers({ email, sessionId });

  const leads = Object.keys(leadFilter).length
    ? await Lead.find({ bot: bot._id, ...leadFilter }).lean()
    : [];

  const sessionIdsFromLeads = leads.map((l) => l.sessionId).filter(Boolean);
  const sessionQuery = { bot: bot._id };
  if (Object.keys(sessionFilter).length && sessionIdsFromLeads.length) {
    sessionQuery.$or = [...(sessionFilter.$or || []), { sessionId: { $in: sessionIdsFromLeads } }];
  } else if (Object.keys(sessionFilter).length) {
    Object.assign(sessionQuery, sessionFilter);
  } else if (sessionIdsFromLeads.length) {
    sessionQuery.sessionId = { $in: sessionIdsFromLeads };
  } else {
    // No identifier at all → nothing matches. Never return everything.
    return { leads: [], sessions: [], messages: [] };
  }

  const sessions = await Session.find(sessionQuery).lean();
  const sessionIds = [...new Set([
    ...sessionIdsFromLeads,
    ...sessions.map((s) => s.sessionId),
  ])].filter(Boolean);

  const messages = sessionIds.length
    ? await Message.find({ bot: bot._id, sessionId: { $in: sessionIds } })
        .sort({ createdAt: 1 })
        .lean()
    : [];

  return { leads, sessions, messages };
};

// GET /api/bots/:botId/gdpr/lookup?email=…&sessionId=… — preview counts
router.get('/lookup', scoped, async (req, res) => {
  const { email, sessionId } = req.query;
  if (!email && !sessionId) {
    return res.status(400).json({ message: 'Provide an email or sessionId to search by.' });
  }
  const { leads, sessions, messages } = await collectMatches(req.bot, { email, sessionId });
  res.json({
    counts: { leads: leads.length, sessions: sessions.length, messages: messages.length },
    // Send a small sample so the UI can show "found records" without a wall of data
    sample: {
      leads: leads.slice(0, 5).map((l) => ({ sessionId: l.sessionId, fields: l.fields, createdAt: l.createdAt })),
      sessions: sessions.slice(0, 5).map((s) => ({ sessionId: s.sessionId, messageCount: s.messageCount, createdAt: s.createdAt })),
    },
  });
});

// POST /api/bots/:botId/gdpr/export — returns a JSON download with all matches
router.post('/export', scoped, async (req, res) => {
  const { email, sessionId } = req.body || {};
  if (!email && !sessionId) {
    return res.status(400).json({ message: 'Provide an email or sessionId.' });
  }
  const { leads, sessions, messages } = await collectMatches(req.bot, { email, sessionId });
  const bundle = {
    generatedAt: new Date().toISOString(),
    bot: { id: req.bot._id, name: req.bot.name },
    identifiers: { email: email || null, sessionId: sessionId || null },
    counts: { leads: leads.length, sessions: sessions.length, messages: messages.length },
    leads,
    sessions,
    messages,
  };
  const filename = `gdpr-${req.bot.name.replace(/\W+/g, '_')}-${(email || sessionId || 'export').replace(/\W+/g, '_')}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(bundle, null, 2));
});

// DELETE /api/bots/:botId/gdpr — cascade delete leads + sessions + messages
router.delete('/', scoped, async (req, res) => {
  const { email, sessionId, confirm } = req.body || {};
  if (!email && !sessionId) {
    return res.status(400).json({ message: 'Provide an email or sessionId.' });
  }
  if (confirm !== 'DELETE') {
    return res.status(400).json({ message: 'Confirm deletion by sending { confirm: "DELETE" }.' });
  }

  const { leads, sessions } = await collectMatches(req.bot, { email, sessionId });
  const sessionIds = [...new Set([
    ...leads.map((l) => l.sessionId),
    ...sessions.map((s) => s.sessionId),
  ])].filter(Boolean);

  const [msgRes, leadRes, sessRes] = await Promise.all([
    sessionIds.length
      ? Message.deleteMany({ bot: req.bot._id, sessionId: { $in: sessionIds } })
      : { deletedCount: 0 },
    leads.length
      ? Lead.deleteMany({ _id: { $in: leads.map((l) => l._id) } })
      : { deletedCount: 0 },
    sessions.length
      ? Session.deleteMany({ _id: { $in: sessions.map((s) => s._id) } })
      : { deletedCount: 0 },
  ]);

  res.json({
    deleted: {
      messages: msgRes.deletedCount || 0,
      leads: leadRes.deletedCount || 0,
      sessions: sessRes.deletedCount || 0,
    },
  });
});

module.exports = router;
