const express = require('express');
const { protect } = require('../middleware/auth');
const { requireStorageForUpload, requireCredits } = require('../middleware/entitlements');
const documentController = require('../controllers/documentController');

const router = express.Router();
router.use(protect);

router.get('/:botId/documents', documentController.list);
router.post('/:botId/documents', documentController.upload.single('file'), requireStorageForUpload, requireCredits, documentController.uploadDoc);
router.post('/:botId/documents/:docId/reprocess', requireCredits, documentController.reprocess);
router.delete('/:botId/documents/:docId', documentController.remove);

module.exports = router;
