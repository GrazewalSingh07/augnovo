const path = require('path');
const multer = require('multer');
const { wrapController } = require('../utils/controllerWrapper');
const documentService = require('../services/documentService');

const upload = multer({
  storage: multer.diskStorage({
    destination: documentService.uploadDir,
    // basename + charset whitelist — the client-supplied name must never be
    // able to steer the write path (e.g. "../../etc/x.md")
    filename: (req, file, cb) => {
      const safe = path.basename(file.originalname).replace(/[^\w.\- ]/g, '_').slice(0, 120) || 'upload';
      cb(null, `${Date.now()}-${safe}`);
    },
  }),
  fileFilter: (req, file, cb) => {
    // Excel labels a saved CSV 'application/vnd.ms-excel', and browsers vary
    // between text/csv and application/csv — the extension is what decides.
    const allowedMime = new Set([
      'application/pdf', 'text/plain', 'text/markdown',
      'text/csv', 'application/csv', 'text/tab-separated-values', 'application/vnd.ms-excel',
    ]);
    const allowedExt = new Set(['.pdf', '.txt', '.md', '.markdown', '.csv', '.tsv']);
    const ext = path.extname(file.originalname).toLowerCase();
    // Extension is the authoritative check — MIME can be spoofed or sent as octet-stream
    if (!allowedExt.has(ext)) {
      return cb(new Error(`Only PDF, CSV, TXT, and Markdown files supported (got ext="${ext}")`));
    }
    if (!allowedMime.has(file.mimetype) && file.mimetype !== 'application/octet-stream') {
      return cb(new Error(`Unexpected MIME type "${file.mimetype}" for extension "${ext}"`));
    }
    cb(null, true);
  },
  limits: { fileSize: 50 * 1024 * 1024 },
});

const list = wrapController('document', async (req, res) => {
  const docs = await documentService.list(req.params.botId, req.user._id);
  res.json(docs);
});

const uploadDoc = wrapController('document', async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'File required (PDF, CSV, TXT, or Markdown)' });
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
