const express = require('express');
const widgetController = require('../controllers/widgetController');

const router = express.Router();

router.post('/:botId/chat', widgetController.chat);
router.get('/:botId/config', widgetController.getConfig);
router.get('/slug/:slug/config', widgetController.getConfigBySlug);

module.exports = router;
