const express = require('express');
const widgetController = require('../controllers/widgetController');

const router = express.Router();

router.post('/:botId/chat', widgetController.chat);
router.get('/:botId/config', widgetController.getConfig);

module.exports = router;
