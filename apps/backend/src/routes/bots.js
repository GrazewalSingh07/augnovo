const express = require('express');
const { TokenUsage, Message, BotTemplate, Bot, Lead, ChatSession, Session } = require('@augnovo/db');
const { protect } = require('../middleware/auth');
const { requireQuota } = require('../middleware/entitlements');
const botController = require('../controllers/botController');
const botService = require('../services/botService');

const router = express.Router();
router.use(protect);

// All leads across all bots owned by the user
router.get('/leads/all', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const skip = (page - 1) * limit;

  const userBots = await Bot.find({ owner: req.user._id, deletedAt: null }).select('_id name').lean();
  const botIds = userBots.map(b => b._id);
  const botNameMap = Object.fromEntries(userBots.map(b => [b._id.toString(), b.name]));

  const [leads, total] = await Promise.all([
    Lead.find({ bot: { $in: botIds } }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Lead.countDocuments({ bot: { $in: botIds } }),
  ]);

  // Unread = the owner has not opened that conversation since its last message
  const { isUnread } = botController;
  const sessionDocs = await Session.find({ bot: { $in: botIds }, sessionId: { $in: leads.map(l => l.sessionId) } })
    .select('bot sessionId source readAt endedAt').lean();
  const sessionKey = (bot, sid) => `${bot}:${sid}`;
  const sessionMap = Object.fromEntries(sessionDocs.map(s => [sessionKey(s.bot, s.sessionId), s]));

  const result = leads.map(l => {
    const sess = sessionMap[sessionKey(l.bot, l.sessionId)];
    return {
      ...l,
      botName: botNameMap[l.bot?.toString()] || 'Unknown',
      unread: sess ? isUnread(sess.source, sess.readAt, sess.endedAt || l.createdAt) : false,
    };
  });

  res.json({ leads: result, total, page, pages: Math.ceil(total / limit) });
});

// --- Templates (must come before /:id to avoid matching "templates" as an id) ---
router.get('/templates', async (req, res) => {
  const templates = await BotTemplate.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });
  res.json(templates);
});

router.post('/from-template/:templateId', requireQuota('bots', 1), async (req, res) => {
  const template = await BotTemplate.findById(req.params.templateId);
  if (!template) return res.status(404).json({ message: 'Template not found' });

  const { name, projectId } = req.body;
  let { slug } = req.body;
  if (!projectId) return res.status(400).json({ message: 'A bot must belong to a project' });
  if (slug) {
    try { slug = require('../utils/slug').requireSlug(slug); } catch (e) { return res.status(400).json({ message: e.message }); }
  }

  // The target project must belong to the caller — otherwise a bot can be
  // planted inside another tenant's project (and their portal)
  const { Project } = require('@augnovo/db');
  const ownsProject = await Project.findOne({ _id: projectId, owner: req.user._id }).select('_id').lean();
  if (!ownsProject) return res.status(404).json({ message: 'Project not found' });

  const displayName = slug
    ? slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : (name || template.name);

  // Verify slug uniqueness if provided
  if (slug) {
    const existing = await Bot.findOne({ slug });
    if (existing) {
      return res.status(400).json({ message: `Slug "${slug}" is already taken. Try a different name.` });
    }
  }

  const bot = await Bot.create({
    owner: req.user._id,
    project: projectId,
    name: name || template.name,
    slug: slug || undefined,
    description: template.description,
    type: template.type || 'general',
    customInstructions: template.customInstructions || '',
    theme: { ...(template.theme || {}), botName: displayName },
    leadCapture: template.leadCapture || undefined,
    isActive: true,
  });
  res.status(201).json(bot);
});

router.get('/', botController.list);
router.post('/', requireQuota('bots', 1), botController.create);

// --- Clone ---
router.post('/:id/clone', requireQuota('bots', 1), async (req, res) => {
  const bot = await botService.clone(req.params.id, req.user._id, req.body);
  res.status(201).json(bot);
});

router.get('/:id', botController.getById);
router.put('/:id', botController.update);
router.delete('/:id', botController.remove);
router.post('/:id/regenerate-key', botController.regenerateKey);

// Icon upload — stores image in S3, saves permanent public URL to bot.theme.pwaIconUrl
const multer = require('multer');
const iconUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.post('/:id/icon', iconUpload.single('icon'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file provided' });
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(req.file.mimetype)) return res.status(400).json({ message: 'Only PNG, JPEG or WebP allowed' });
    // Magic-byte check — the client's Content-Type is not trusted; without
    // this, arbitrary payloads get hosted on our S3 under an image key
    const buf = req.file.buffer;
    const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isWebp = buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    if (!isPng && !isJpeg && !isWebp) return res.status(400).json({ message: 'File content is not a valid PNG, JPEG or WebP image' });
    const { Bot } = require('@augnovo/db');
    const bot = await Bot.findOne({ _id: req.params.id, owner: req.user.id });
    if (!bot) return res.status(404).json({ message: 'Bot not found' });
    const { uploadBufferToS3 } = require('../utils/s3');
    const { url } = await uploadBufferToS3(req.file.buffer, req.file.mimetype, 'bot-icons');
    await Bot.findByIdAndUpdate(bot._id, { $set: { 'theme.pwaIconUrl': url } });
    res.json({ url });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});
router.get('/:id/leads', botController.getLeads);
router.get('/:id/sessions', botController.getSessions);
router.get('/:id/sessions/unread-count', botController.getUnreadCount);
router.put('/:id/sessions/:sessionId/read', botController.markSessionRead);
router.put('/:id/sessions/:sessionId', botController.updateSession);
router.post('/:id/sessions/:sessionId/summary', botController.generateSummary);
router.post('/:id/deploy', botController.deploy);
router.post('/:id/domains', botController.addDomain);
router.delete('/:id/domains/:domainId', botController.removeDomain);

// Message feedback (from dashboard)
router.post('/:id/messages/:messageId/feedback', async (req, res) => {
  await botService.getById(req.params.id, req.user._id);
  const { feedback } = req.body;
  if (!['thumbs_up', 'thumbs_down', null].includes(feedback)) {
    return res.status(400).json({ message: 'Invalid feedback value' });
  }
  const msg = await Message.findOneAndUpdate(
    { _id: req.params.messageId, bot: req.params.id },
    { feedback },
    { new: true },
  );
  if (!msg) return res.status(404).json({ message: 'Message not found' });
  res.json({ success: true, feedback });
});

// Active PWA users (ChatSessions) for a bot
router.get('/:id/chat-sessions', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.id, owner: req.user._id, deletedAt: null });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const sessions = await ChatSession.find({ botId: req.params.id, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .lean();
  res.json(sessions.map(s => ({
    email: s.email,
    deviceLabel: s.deviceLabel,
    loggedInAt: s.createdAt,
    expiresAt: s.expiresAt,
  })));
});

// Bot token usage
router.get('/:id/token-usage', async (req, res) => {
  await botService.getById(req.params.id, req.user._id); // ownership check (404s otherwise)
  // Billing-anchored window — same as the project meter and credit
  // enforcement, so every screen shows the same number.
  const { Subscription } = require('@augnovo/db');
  const { monthlyWindowStart } = require('../utils/billingPeriod');
  const sub = await Subscription.findOne({ user: req.user._id, status: { $in: ['active', 'trialing', 'past_due'] } }).lean();
  const windowStart = monthlyWindowStart(sub);
  const usage = await TokenUsage.aggregate([
    { $match: { bot: require('mongoose').Types.ObjectId.createFromHexString(req.params.id), createdAt: { $gte: windowStart } } },
    { $group: { _id: null, input: { $sum: '$inputTokens' }, output: { $sum: '$outputTokens' }, total: { $sum: '$totalTokens' }, credits: { $sum: '$credits' }, requests: { $sum: 1 } } },
  ]);
  res.json({ windowStart, ...(usage[0] || { input: 0, output: 0, total: 0, credits: 0, requests: 0 }) });
});

module.exports = router;
