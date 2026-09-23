const express = require('express');
const { protect } = require('../middleware/auth');
const connectorController = require('../controllers/connectorController');

const router = express.Router();
router.use(protect);

router.get('/:botId/connectors', connectorController.list);
router.get('/:botId/connectors/meta', connectorController.meta);
router.post('/:botId/connectors', connectorController.create);
router.post('/:botId/connectors/test', connectorController.testConfig);
router.post('/:botId/connectors/:connectorId/test', connectorController.test);
router.delete('/:botId/connectors/:connectorId', connectorController.remove);

module.exports = router;
