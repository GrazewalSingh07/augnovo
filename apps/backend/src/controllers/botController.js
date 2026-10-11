const { wrapController, requireFields } = require('../utils/controllerWrapper');
const botService = require('../services/botService');
const { Lead, Message, Session } = require('@augnovo/db');

const list = wrapController('bot', async (req, res) => {
  const bots = await botService.list(req.user._id);
  res.json(bots);
});

const create = wrapController('bot', async (req, res) => {
  if (!requireFields(req.body, ['name'], res)) return;
  const bot = await botService.create(req.user._id, req.body);
  res.status(201).json(bot);
});

const getById = wrapController('bot', async (req, res) => {
  const bot = await botService.getById(req.params.id, req.user._id);
  const msgCount = await Message.countDocuments({ bot: req.params.id });
  res.json({ ...bot.toObject(), msgCount });
});

const update = wrapController('bot', async (req, res) => {
  const bot = await botService.update(req.params.id, req.user._id, req.body);
  res.json(bot);
});

const remove = wrapController('bot', async (req, res) => {
  await botService.remove(req.params.id, req.user._id);
  res.json({ message: 'Bot deleted' });
});

const regenerateKey = wrapController('bot', async (req, res) => {
  const result = await botService.regenerateKey(req.params.id, req.user._id);
  res.json(result);
});

const getLeads = wrapController('bot', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const skip = (page - 1) * limit;

  const [leads, total] = await Promise.all([
    Lead.find({ bot: req.params.id }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Lead.countDocuments({ bot: req.params.id }),
  ]);
  const results = await Promise.all(leads.map(async (lead) => {
    const msgCount = await Message.countDocuments({ bot: req.params.id, sessionId: lead.sessionId });
    return { ...lead.toObject(), messageCount: msgCount };
  }));
  res.json({ leads: results, total, page, pages: Math.ceil(total / limit) });
});

// A conversation is unread until the owner opens it, and again whenever a
// message arrives after that. The owner's own test chats never count.
const isUnread = (source, readAt, lastMessageAt) =>
  source !== 'preview' && (!readAt || (lastMessageAt && new Date(lastMessageAt) > new Date(readAt)));

// Live count for the "Leads & Chats" tab badge. endedAt is bumped on every
// message, so it doubles as last-message time.
const UNREAD_MATCH = {
  source: { $ne: 'preview' },
  $expr: { $or: [{ $eq: ['$readAt', null] }, { $gt: ['$endedAt', '$readAt'] }] },
};

const getUnreadCount = wrapController('bot', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const count = await Session.countDocuments({ bot: req.params.id, ...UNREAD_MATCH });
  res.json({ unread: count });
});

const markSessionRead = wrapController('bot', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const session = await Session.findOneAndUpdate(
    { bot: req.params.id, sessionId: req.params.sessionId },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  if (!session) return res.status(404).json({ message: 'Session not found' });
  res.json({ readAt: session.readAt });
});

const getSessions = wrapController('bot', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const { tag, from, to, sort = 'newest' } = req.query;

  // Build date filter
  const dateMatch = {};
  if (from) dateMatch.$gte = new Date(from);
  if (to) dateMatch.$lte = new Date(to);

  const matchStage = { bot: require('mongoose').Types.ObjectId.createFromHexString(req.params.id) };
  if (from || to) matchStage.createdAt = dateMatch;

  const sessions = await Message.aggregate([
    { $match: matchStage },
    { $group: {
      _id: '$sessionId',
      messageCount: { $sum: 1 },
      firstMessage: { $min: '$createdAt' },
      lastMessage: { $max: '$createdAt' },
      lastContent: { $last: '$content' },
      lastRole: { $last: '$role' },
    }},
    { $sort: sort === 'oldest' ? { firstMessage: 1 } : sort === 'most-messages' ? { messageCount: -1 } : { lastMessage: -1 } },
    { $limit: 200 },
  ]);

  // Attach lead + session (tags) info
  const sessionIds = sessions.map(s => s._id);
  const [leads, sessionDocs] = await Promise.all([
    Lead.find({ bot: req.params.id, sessionId: { $in: sessionIds } }),
    Session.find({ bot: req.params.id, sessionId: { $in: sessionIds } }),
  ]);
  const leadMap = Object.fromEntries(leads.map(l => [l.sessionId, l]));
  const sessionMap = Object.fromEntries(sessionDocs.map(s => [s.sessionId, s]));

  let results = sessions.map(s => {
    const doc = sessionMap[s._id];
    const source = doc?.source || (s._id === 'preview' ? 'preview' : 'widget');
    return {
      sessionId: s._id,
      messageCount: s.messageCount,
      firstMessage: s.firstMessage,
      lastMessage: s.lastMessage,
      lastContent: s.lastContent,
      lastRole: s.lastRole,
      tags: doc?.tags || (s._id === 'preview' ? ['test'] : []),
      source,
      summary: doc?.summary || '',
      lead: leadMap[s._id] ? leadMap[s._id].fields || {} : null,
      userEmail: doc?.userEmail || null,
      readAt: doc?.readAt || null,
      unread: isUnread(source, doc?.readAt, s.lastMessage),
    };
  });

  // Filter by tag
  if (tag) {
    results = results.filter(s => s.tags.includes(tag.toLowerCase()));
  }

  res.json(results);
});

const updateSession = wrapController('bot', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const V = require('../utils/validate');
  const tags = V.strArray(req.body.tags, 'Tags', { maxItems: 20, maxLen: 30 });
  if (!tags) return res.status(400).json({ message: 'Tags must be a list' });
  // No upsert: tagging can't conjure a session that never happened.
  const session = await Session.findOneAndUpdate(
    { bot: req.params.id, sessionId: req.params.sessionId },
    { tags: [...new Set(tags.map(t => t.toLowerCase()))] },
    { new: true },
  );
  if (!session) return res.status(404).json({ message: 'Session not found' });
  res.json(session);
});

const generateSummary = wrapController('bot', async (req, res) => {
  const bot = await botService.getById(req.params.id, req.user._id);
  const { sessionId } = req.params;

  // Summaries hit the paid LLM — enforce the same credit ceiling as chat
  // (this was the one AI endpoint with no gate at all).
  const { checkTokenLimit } = require('./../services/widgetService');
  const gate = await checkTokenLimit(bot.owner);
  if (!gate.allowed) {
    return res.status(402).json({ message: 'Monthly credit limit reached.', code: 'PLAN_LIMIT_EXCEEDED' });
  }

  const messages = await Message.find({ bot: req.params.id, sessionId }).sort({ createdAt: 1, _id: 1 }).limit(50);
  if (!messages.length) return res.json({ summary: '' });

  const conversation = messages.map(m => `${m.role}: ${m.content}`).join('\n');

  try {
    const { aiPost } = require('../services/aiServiceClient');
    const { data } = await aiPost('/summarize', { conversation }, { timeout: 30000 });
    const summary = data.summary || '';

    await Session.findOneAndUpdate(
      { bot: req.params.id, sessionId },
      { summary },
      { upsert: true },
    );
    res.json({ summary });
  } catch (e) {
    res.status(500).json({ message: 'Failed to generate summary' });
  }
});

const addDomain = wrapController('bot', async (req, res) => {
  const { domain } = req.body;
  if (!domain) return res.status(400).json({ message: 'Domain is required' });
  const domains = await botService.addDomain(req.params.id, req.user._id, domain.trim().toLowerCase());
  res.json(domains);
});

const removeDomain = wrapController('bot', async (req, res) => {
  const domains = await botService.removeDomain(req.params.id, req.user._id, req.params.domainId);
  res.json(domains);
});

const deploy = wrapController('bot', async (req, res) => {
  const bot = await botService.deploy(req.params.id, req.user._id);
  res.json(bot);
});

module.exports = { list, create, getById, update, remove, regenerateKey, getLeads, getSessions, getUnreadCount, markSessionRead, updateSession, generateSummary, addDomain, removeDomain, deploy, isUnread, UNREAD_MATCH };
