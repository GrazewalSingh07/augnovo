const { wrapController, requireFields } = require('../utils/controllerWrapper');
const widgetService = require('../services/widgetService');

const chat = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['question'], res)) return;
  await widgetService.streamWidgetChat(req.params.botId, req.body, res);
});

const saveLead = wrapController('widget', async (req, res) => {
  const lead = await widgetService.saveLead(req.params.botId, req.body);
  res.json(lead);
});

const validateEmbed = wrapController('widget', async (req, res) => {
  const { apiKey, origin: parentOrigin } = req.body;
  const origin = parentOrigin || req.get('origin') || req.get('referer') || '';
  const config = await widgetService.validateEmbed(apiKey, origin);
  res.json(config);
});

const getConfigBySlug = wrapController('widget', async (req, res) => {
  const config = await widgetService.getWidgetConfigBySlug(req.params.slug);
  res.json(config);
});

const submitFeedback = wrapController('widget', async (req, res) => {
  const result = await widgetService.submitFeedback(req.params.botId, req.body);
  res.json(result);
});

const requestMagicLink = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['email', 'slug'], res)) return;
  const result = await widgetService.requestMagicLink(req.body);
  res.json(result);
});

const verifyMagicLink = wrapController('widget', async (req, res) => {
  if (!requireFields(req.body, ['token'], res)) return;
  const result = await widgetService.verifyMagicLink(req.body);
  res.json(result);
});

module.exports = { chat, saveLead, validateEmbed, getConfigBySlug, submitFeedback, requestMagicLink, verifyMagicLink };
