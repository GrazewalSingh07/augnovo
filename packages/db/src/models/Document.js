const { mongoose } = require('../connection');

const documentSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  filename:     { type: String, required: true },
  originalName: { type: String, required: true },
  mimeType:     { type: String },
  size:         { type: Number },
  status:       { type: String, enum: ['queued', 'processing', 'ready', 'failed'], default: 'queued' },
  fileUrl:      { type: String },
  s3Key:        { type: String },
  aiDocId:      { type: String },
  // Exact word count for documents we converted to Markdown (Google Docs,
  // CSV, text) — Google's own pagination isn't exposed, so pages would only
  // ever be a guess; words are shown instead.
  wordCount:    { type: Number, default: 0 },
  pageCount:    { type: Number },
  docTitle:     { type: String },
  errorMessage: { type: String },
  // Indexed document data from PageIndex — persisted so it survives AI service restarts
  indexedData:  { type: mongoose.Schema.Types.Mixed, default: null },
  // Where the file came from. Connector-sourced docs (Google Docs) are
  // owned by their connector: re-synced by it, deleted with it.
  source:       { type: String, enum: ['upload', 'google_docs', 'word'], default: 'upload' },
  connector:    { type: mongoose.Schema.Types.ObjectId, ref: 'Connector' },
}, { timestamps: true });

module.exports = mongoose.models.Document || mongoose.model('Document', documentSchema);
