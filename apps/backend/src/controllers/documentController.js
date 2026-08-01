const path = require('path');
const multer = require('multer');
const { wrapController } = require('../utils/controllerWrapper');
const documentService = require('../services/documentService');

const upload = multer({
  storage: multer.diskStorage({
    destination: documentService.uploadDir,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
  }),
  fileFilter: (req, file, cb) => {
    const allowedMime = ['application/pdf', 'text/plain', 'text/markdown', 'application/octet-stream'];
    const allowedExt = ['.pdf', '.txt', '.md', '.markdown'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedMime.includes(file.mimetype) || allowedExt.includes(ext)) return cb(null, true);
    cb(new Error(`Only PDF, TXT, and Markdown files supported (got mime="${file.mimetype}", ext="${ext}")`));
  },
  limits: { fileSize: 50 * 1024 * 1024 },
});

const list = wrapController('document', async (req, res) => {
  const docs = await documentService.list(req.params.botId, req.user._id);
  res.json(docs);
});

const uploadDoc = wrapController('document', async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'File required (PDF, TXT, or Markdown)' });
  const doc = await documentService.create(req.params.botId, req.user._id, req.file);
  res.status(201).json(doc);
});

const remove = wrapController('document', async (req, res) => {
  await documentService.remove(req.params.docId, req.params.botId, req.user._id);
  res.json({ message: 'Document deleted' });
});

const reprocess = wrapController('document', async (req, res) => {
  const doc = await documentService.reprocess(req.params.docId, req.params.botId, req.user._id);
  res.json(doc);
});

module.exports = { upload, list, uploadDoc, remove, reprocess };
