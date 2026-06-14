const { wrapController, requireFields } = require('../utils/controllerWrapper');
const botService = require('../services/botService');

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

module.exports = { list, create, getById, update, remove, regenerateKey };
