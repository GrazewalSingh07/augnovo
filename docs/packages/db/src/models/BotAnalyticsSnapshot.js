const { mongoose } = require('../connection');

/**
 * Pre-computed analytics snapshot per bot.
 * Refreshed by cron every 10 minutes.
 * All dashboard reads hit this — zero aggregation at query time.
 */
const botAnalyticsSnapshotSchema = new mongoose.Schema({
  bot:     { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  period:  { type: String, enum: ['7d', '14d', '30d', '90d'], required: true },

  // Token metrics
  inputTokens:      { type: Number, default: 0 },
  outputTokens:     { type: Number, default: 0 },
  totalTokens:      { type: Number, default: 0 },
  estimatedCostUsd: { type: Number, default: 0 },
  requests:         { type: Number, default: 0 },

  // Session metrics
  totalSessions:    { type: Number, default: 0 },
  uniqueVisitors:   { type: Number, default: 0 },
  avgDurationSec:   { type: Number, default: 0 },
  avgMessages:      { type: Number, default: 0 },

  // Feedback
  thumbsUp:         { type: Number, default: 0 },
  thumbsDown:       { type: Number, default: 0 },

  // Other
  leadsCaptured:    { type: Number, default: 0 },
  avgLatencyMs:     { type: Number, default: 0 },

  // Breakdowns (denormalized for instant read)
  bySource:    [{ source: String, count: Number }],
  byDevice:    [{ device: String, count: Number }],
  byCountry:   [{ country: String, count: Number }],
  byPage:      [{ page: String, count: Number }],
  topQuestions: [{ question: String, count: Number }],

  // Recent negative feedback (last 20)
  recentNegative: [{
    content:   String,
    sessionId: String,
    date:      Date,
  }],

  refreshedAt: { type: Date, default: Date.now },
}, { timestamps: true });

botAnalyticsSnapshotSchema.index({ bot: 1, period: 1 }, { unique: true });
botAnalyticsSnapshotSchema.index({ project: 1, period: 1 });

module.exports = mongoose.models.BotAnalyticsSnapshot || mongoose.model('BotAnalyticsSnapshot', botAnalyticsSnapshotSchema);
