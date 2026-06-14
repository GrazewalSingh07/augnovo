const express = require('express');
const { protect } = require('../middleware/auth');
const documentController = require('../controllers/documentController');

const router = express.Router();
router.use(protect);

router.get('/:botId/documents', documentController.list);
router.post('/:botId/documents', documentController.upload.single('file'), documentController.uploadDoc);
router.delete('/:botId/documents/:docId', documentController.remove);

module.exports = router;
