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

const getConfig = wrapController('widget', async (req, res) => {
  const config = await widgetService.getWidgetConfig(req.params.botId, req.query.apiKey);
  res.json(config);
});

const getConfigBySlug = wrapController('widget', async (req, res) => {
  const config = await widgetService.getWidgetConfigBySlug(req.params.slug);
  res.json(config);
});

module.exports = { chat, saveLead, getConfig, getConfigBySlug };
