const { mongoose } = require('../connection');

const crawledPageSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  url:          { type: String, required: true },
  title:        { type: String, default: '' },
  markdown:     { type: String, default: '' },
  contentHash:  { type: String, default: '' },
  status:       { type: String, enum: ['discovered', 'crawled', 'indexed', 'failed', 'excluded'], default: 'discovered' },
  pageCount:    { type: Number, default: 1 },
  wordCount:    { type: Number, default: 0 },
  aiDocId:      { type: String, default: null },
  indexedData:  { type: mongoose.Schema.Types.Mixed, default: null },
  errorMessage: { type: String, default: null },
  lastCrawledAt:{ type: Date, default: null },
}, { timestamps: true });

crawledPageSchema.index({ bot: 1, url: 1 }, { unique: true });
crawledPageSchema.index({ bot: 1, status: 1 });

module.exports = mongoose.models.CrawledPage || mongoose.model('CrawledPage', crawledPageSchema);
