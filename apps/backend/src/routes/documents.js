const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { Bot, Document } = require('@augnovo/db');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  fileFilter: (req, file, cb) =>
    file.mimetype === 'application/pdf' ? cb(null, true) : cb(new Error('Only PDF files supported')),
  limits: { fileSize: 50 * 1024 * 1024 },
});

router.get('/:botId/documents', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  res.json(await Document.find({ bot: bot._id }).sort({ createdAt: -1 }));
});

router.post('/:botId/documents', upload.single('file'), async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  if (!req.file) return res.status(400).json({ message: 'PDF file required' });

  const doc = await Document.create({
    bot: bot._id,
    filename: req.file.filename,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
  });

  processDocument(doc, req.file, bot._id.toString()).catch(console.error);
  res.status(201).json(doc);
});

async function processDocument(doc, file, botId) {
  try {
    const form = new FormData();
    form.append('file', fs.createReadStream(file.path), { filename: file.originalname, contentType: file.mimetype });
    form.append('bot_id', botId);
    const { data } = await axios.post(`${process.env.AI_SERVICE_URL || 'http://localhost:8000'}/index`, form, {
      headers: form.getHeaders(), timeout: 300000,
    });
    await Document.findByIdAndUpdate(doc._id, { status: 'ready', aiDocId: data.doc_id, pageCount: data.page_count, docTitle: data.doc_title });
  } catch (err) {
    await Document.findByIdAndUpdate(doc._id, { status: 'failed', errorMessage: err.message });
  } finally {
    fs.unlink(file.path, () => {});
  }
}

router.delete('/:botId/documents/:docId', async (req, res) => {
  const bot = await Bot.findOne({ _id: req.params.botId, owner: req.user._id });
  if (!bot) return res.status(404).json({ message: 'Bot not found' });
  const doc = await Document.findOneAndDelete({ _id: req.params.docId, bot: bot._id });
  if (!doc) return res.status(404).json({ message: 'Document not found' });
  res.json({ message: 'Document deleted' });
});

module.exports = router;
