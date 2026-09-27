const express = require('express');
const { protect } = require('../middleware/auth');
const { requireFeature, requireCredits } = require('../middleware/entitlements');
const connectorController = require('../controllers/connectorController');

const router = express.Router();
router.use(protect);

router.get('/:botId/connectors', connectorController.list);
router.get('/:botId/connectors/meta', connectorController.meta);
// Adding a connector is Business/Enterprise only. Listing, re-testing and
// removing stay open so a downgraded owner can still see and disconnect.
router.post('/:botId/connectors', requireFeature('connectors'), requireCredits, connectorController.create);
router.post('/:botId/connectors/test', requireFeature('connectors'), connectorController.testConfig);
router.post('/:botId/connectors/sync-docs', requireFeature('connectors'), requireCredits, connectorController.syncDocs);
router.post('/:botId/connectors/:connectorId/test', connectorController.test);
router.delete('/:botId/connectors/:connectorId', connectorController.remove);

module.exports = router;
