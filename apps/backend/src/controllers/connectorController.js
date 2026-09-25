const { wrapController } = require('../utils/controllerWrapper');
const connectorService = require('../services/connectorService');

const list = wrapController('connector', async (req, res) => {
  const connectors = await connectorService.list(req.params.botId, req.user._id);
  res.json(connectors);
});

const create = wrapController('connector', async (req, res) => {
  const result = await connectorService.create(req.params.botId, req.user._id, req.body || {});
  res.status(201).json(result);
});

// Dry-run check for the "Test connection" button in the add-connector modal
const testConfig = wrapController('connector', async (req, res) => {
  const preview = await connectorService.testConfig(req.params.botId, req.user._id, req.body || {});
  res.json(preview);
});

const test = wrapController('connector', async (req, res) => {
  const result = await connectorService.test(req.params.connectorId, req.params.botId, req.user._id);
  res.json(result);
});

const remove = wrapController('connector', async (req, res) => {
  await connectorService.remove(req.params.connectorId, req.params.botId, req.user._id);
  res.json({ message: 'Connector deleted' });
});

// Knowledge Base tab opened — refresh connected Docs whose revision changed
const syncDocs = wrapController('connector', async (req, res) => {
  res.json(await connectorService.syncDocsForBot(req.params.botId, req.user._id));
});

// Tells the dashboard how Sheets access is configured (service-account email
// to share with, or link-sharing when only an API key is set)
const meta = wrapController('connector', async (req, res) => {
  res.json(await connectorService.meta(req.params.botId, req.user._id));
});

module.exports = { list, create, testConfig, test, remove, meta, syncDocs };
