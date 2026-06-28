const { wrapController, requireFields } = require('../utils/controllerWrapper');
const botService = require('../services/botService');
const { Lead, Message } = require('@augnovo/db');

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
  res.json(bot);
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
  const leads = await Lead.find({ bot: req.params.id }).sort({ createdAt: -1 });
  // Attach message count per session
  const results = await Promise.all(leads.map(async (lead) => {
    const msgCount = await Message.countDocuments({ bot: req.params.id, sessionId: lead.sessionId });
    return { ...lead.toObject(), messageCount: msgCount };
  }));
  res.json(results);
});

module.exports = { list, create, getById, update, remove, regenerateKey, getLeads };
