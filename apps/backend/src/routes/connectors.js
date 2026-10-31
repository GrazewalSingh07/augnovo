const express = require('express');
const { protect } = require('../middleware/auth');
const { requireFeature, requireCredits } = require('../middleware/entitlements');
const connectorController = require('../controllers/connectorController');

const router = express.Router();
router.use(protect);

router.get('/:botId/connectors', connectorController.list);
router.get('/:botId/connectors/meta', connectorController.meta);
// Sheets and Docs are separate add-ons: the gate follows the connector type
// in the body. Listing, re-testing and removing stay open so a lapsed owner
// can still see and disconnect.
const requireConnectorFeature = (req, res, next) =>
  requireFeature(['google_docs', 'word'].includes(req.body?.type) ? 'docsConnector' : 'connectors')(req, res, next);
router.post('/:botId/connectors', requireConnectorFeature, requireCredits, connectorController.create);
router.post('/:botId/connectors/test', requireConnectorFeature, connectorController.testConfig);
router.post('/:botId/connectors/sync-docs', requireFeature('docsConnector'), requireCredits, connectorController.syncDocs);
router.post('/:botId/connectors/:connectorId/test', connectorController.test);
router.delete('/:botId/connectors/:connectorId', connectorController.remove);

module.exports = router;
