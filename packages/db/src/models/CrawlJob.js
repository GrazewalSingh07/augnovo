const { mongoose } = require('../connection');

const crawlJobSchema = new mongoose.Schema({
  bot:          { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  url:          { type: String, required: true },
  status:       { type: String, enum: ['pending', 'crawling', 'completed', 'failed'], default: 'pending' },
  maxPages:     { type: Number, default: 50 },
  maxDepth:     { type: Number, default: 3 },
  pagesFound:   { type: Number, default: 0 },
  pagesCrawled: { type: Number, default: 0 },
  pagesIndexed: { type: Number, default: 0 },
  errorMessage: { type: String, default: null },

  // Recrawl settings
  recrawlSchedule: { type: String, enum: ['manual', 'daily', 'weekly', 'monthly', null], default: 'manual' },
  lastCompletedAt: { type: Date, default: null },
  nextRecrawlAt:   { type: Date, default: null },
}, { timestamps: true });

crawlJobSchema.index({ bot: 1, createdAt: -1 });
crawlJobSchema.index({ status: 1 });
crawlJobSchema.index({ nextRecrawlAt: 1, recrawlSchedule: 1 });

module.exports = mongoose.models.CrawlJob || mongoose.model('CrawlJob', crawlJobSchema);
