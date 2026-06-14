const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { Project, Bot, Document, Message } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

// ── Stats ─────────────────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  const [projects, bots, messages, docs] = await Promise.all([
    Project.countDocuments({ owner: req.user._id }),
    Bot.countDocuments({ owner: req.user._id }),
    Message.countDocuments({ bot: { $in: await Bot.distinct('_id', { owner: req.user._id }) } }),
    Document.countDocuments({ bot: { $in: await Bot.distinct('_id', { owner: req.user._id }) } }),
  ]);
  res.json({ totalProjects: projects, totalBots: bots, totalConversations: messages, totalDocuments: docs });
});

// ── Projects CRUD ─────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  const projects = await Project.find({ owner: req.user._id }).sort({ updatedAt: -1 });
  const withStats = await Promise.all(projects.map(async p => {
    const [botCount, docCount] = await Promise.all([
      Bot.countDocuments({ project: p._id }),
      Document.countDocuments({ bot: { $in: await Bot.distinct('_id', { project: p._id }) } }),
    ]);
    return { ...p.toObject(), botCount, docCount };
  }));
  res.json(withStats);
});

router.post('/', async (req, res) => {
  const { name, clientName, description } = req.body;
  if (!name) return res.status(400).json({ message: 'Project name required' });
  const project = await Project.create({ owner: req.user._id, name, clientName, description });
  res.status(201).json(project);
});

router.get('/:id', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  res.json(project);
});

router.put('/:id', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const { name, clientName, description, status } = req.body;
  if (name) project.name = name;
  if (clientName !== undefined) project.clientName = clientName;
  if (description !== undefined) project.description = description;
  if (status) project.status = status;
  await project.save();
  res.json(project);
});

router.delete('/:id', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  await Bot.deleteMany({ project: project._id });
  await project.deleteOne();
  res.json({ message: 'Project deleted' });
});

// ── Bots within project ───────────────────────────────────────────────────────
router.get('/:id/bots', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const bots = await Bot.find({ project: project._id }).sort({ createdAt: -1 });
  const withStats = await Promise.all(bots.map(async b => {
    const [docCount, msgCount] = await Promise.all([
      Document.countDocuments({ bot: b._id }),
      Message.countDocuments({ bot: b._id }),
    ]);
    return { ...b.toObject(), docCount, msgCount };
  }));
  res.json(withStats);
});

router.post('/:id/bots', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ message: 'Bot name required' });
  const bot = await Bot.create({ owner: req.user._id, project: project._id, name, description });
  res.status(201).json(bot);
});

// ── Bot domain management ─────────────────────────────────────────────────────
router.post('/:projectId/bots/:botId/domains', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const { domain } = req.body;
  if (!domain) return res.status(400).json({ message: 'Domain required' });
  bot.allowedDomains.push({ domain });
  await bot.save();
  res.json(bot.allowedDomains);
});

router.delete('/:projectId/bots/:botId/domains/:domainId', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  bot.allowedDomains = bot.allowedDomains.filter(d => d._id.toString() !== req.params.domainId);
  await bot.save();
  res.json(bot.allowedDomains);
});

// ── Bot update (appearance/settings) ─────────────────────────────────────────
router.put('/:projectId/bots/:botId', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const { name, description, theme, isActive } = req.body;
  if (name) bot.name = name;
  if (description !== undefined) bot.description = description;
  if (theme) bot.theme = { ...bot.theme.toObject(), ...theme };
  if (isActive !== undefined) bot.isActive = isActive;
  await bot.save();
  res.json(bot);
});

router.delete('/:projectId/bots/:botId', async (req, res) => {
  const bot = await Bot.findOneAndDelete({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  res.json({ message: 'Bot deleted' });
});

router.post('/:projectId/bots/:botId/regenerate-key', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  bot.apiKey = uuidv4();
  await bot.save();
  res.json({ apiKey: bot.apiKey });
});

module.exports = router;
