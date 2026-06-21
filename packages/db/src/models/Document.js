const { mongoose } = require('../connection');

const documentSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  filename:     { type: String, required: true },
  originalName: { type: String, required: true },
  mimeType:     { type: String },
  size:         { type: Number },
  status:       { type: String, enum: ['processing', 'ready', 'failed'], default: 'processing' },
  fileUrl:      { type: String },
  s3Key:        { type: String },
  aiDocId:      { type: String },
  pageCount:    { type: Number },
  docTitle:     { type: String },
  errorMessage: { type: String },
}, { timestamps: true });

module.exports = mongoose.models.Document || mongoose.model('Document', documentSchema);
