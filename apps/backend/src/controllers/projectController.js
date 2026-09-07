const { wrapController, requireFields } = require('../utils/controllerWrapper');
const projectService = require('../services/projectService');
const botService = require('../services/botService');
const { Message, Session, Bot } = require('@augnovo/db');

const getStats = wrapController('project', async (req, res) => {
  const stats = await projectService.getStats(req.user._id);
  res.json(stats);
});

const list = wrapController('project', async (req, res) => {
  const projects = await projectService.list(req.user._id);
  res.json(projects);
});

const create = wrapController('project', async (req, res) => {
  if (!requireFields(req.body, ['name'], res)) return;
  const project = await projectService.create(req.user._id, req.body);
  res.status(201).json(project);
});

const getById = wrapController('project', async (req, res) => {
  const project = await projectService.getById(req.params.id, req.user._id);
  const botIds = await Bot.distinct('_id', { project: project._id });
  const [messageCount, conversationCount] = await Promise.all([
    Message.countDocuments({ bot: { $in: botIds } }),
    Session.countDocuments({ bot: { $in: botIds } }),
  ]);
  res.json({ ...project.toObject(), messageCount, conversationCount });
});

const update = wrapController('project', async (req, res) => {
  const project = await projectService.update(req.params.id, req.user._id, req.body);
  res.json(project);
});

const remove = wrapController('project', async (req, res) => {
  await projectService.remove(req.params.id, req.user._id);
  res.json({ message: 'Project deleted' });
});

const getDeleteImpact = wrapController('project', async (req, res) => {
  const impact = await projectService.getDeleteImpact(req.params.id, req.user._id);
  res.json(impact);
});

const listBots = wrapController('project', async (req, res) => {
  const bots = await projectService.listBots(req.params.id, req.user._id);
  res.json(bots);
});

const createBot = wrapController('project', async (req, res) => {
  if (!requireFields(req.body, ['name'], res)) return;
  const bot = await projectService.createBot(req.user._id, req.params.id, req.body);
  res.status(201).json(bot);
});

const addDomain = wrapController('project', async (req, res) => {
  if (!requireFields(req.body, ['domain'], res)) return;
  const domains = await botService.addDomain(req.params.botId, req.user._id, req.body.domain);
  res.json(domains);
});

const removeDomain = wrapController('project', async (req, res) => {
  const domains = await botService.removeDomain(req.params.botId, req.user._id, req.params.domainId);
  res.json(domains);
});

const updateBot = wrapController('project', async (req, res) => {
  const bot = await botService.update(req.params.botId, req.user._id, req.body);
  res.json(bot);
});

const deleteBot = wrapController('project', async (req, res) => {
  await botService.remove(req.params.botId, req.user._id);
  res.json({ message: 'Bot deleted' });
});

const setDomain = wrapController('project', async (req, res) => {
  if (!requireFields(req.body, ['domain'], res)) return;
  const project = await projectService.setDomain(req.params.id, req.user._id, req.body.domain);
  res.json(project);
});

const removeDomainFromProject = wrapController('project', async (req, res) => {
  const project = await projectService.removeDomainFromProject(req.params.id, req.user._id);
  res.json(project);
});

const regenerateKey = wrapController('project', async (req, res) => {
  const result = await botService.regenerateKey(req.params.botId, req.user._id);
  res.json(result);
});

module.exports = {
  getStats, list, create, getById, update, remove, getDeleteImpact,
  listBots, createBot, addDomain, removeDomain, updateBot, deleteBot, regenerateKey,
  setDomain, removeDomainFromProject,
};
