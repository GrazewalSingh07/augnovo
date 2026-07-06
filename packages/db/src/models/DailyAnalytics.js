const { mongoose } = require('../connection');

const dailyAnalyticsSchema = new mongoose.Schema({
  bot:               { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  project:           { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  date:              { type: Date, required: true },

  // Session metrics
  sessions:          { type: Number, default: 0 },
  newVisitors:       { type: Number, default: 0 },
  returningVisitors: { type: Number, default: 0 },

  // Message metrics
  messages:          { type: Number, default: 0 },
  userMessages:      { type: Number, default: 0 },
  botMessages:       { type: Number, default: 0 },

  // Token metrics
  inputTokens:       { type: Number, default: 0 },
  outputTokens:      { type: Number, default: 0 },
  totalTokens:       { type: Number, default: 0 },
  estimatedCostUsd:  { type: Number, default: 0 },
  requests:          { type: Number, default: 0 },

  // Performance metrics
  avgLatencyMs:      { type: Number, default: 0 },
  avgSessionDuration:{ type: Number, default: 0 },

  // Quality metrics
  thumbsUp:          { type: Number, default: 0 },
  thumbsDown:        { type: Number, default: 0 },
  fallbackCount:     { type: Number, default: 0 },
  leadsCaptured:     { type: Number, default: 0 },

  // Breakdown by source
  sessionsBySource: {
    widget:  { type: Number, default: 0 },
    preview: { type: Number, default: 0 },
    api:     { type: Number, default: 0 },
  },

  // Breakdown by device
  sessionsByDevice: {
    desktop: { type: Number, default: 0 },
    mobile:  { type: Number, default: 0 },
    tablet:  { type: Number, default: 0 },
  },

  // Top countries (top 10)
  topCountries: [{ country: String, count: Number }],
}, { timestamps: true });

dailyAnalyticsSchema.index({ bot: 1, date: 1 }, { unique: true });
dailyAnalyticsSchema.index({ project: 1, date: 1 });
dailyAnalyticsSchema.index({ date: -1 });

module.exports = mongoose.models.DailyAnalytics || mongoose.model('DailyAnalytics', dailyAnalyticsSchema);
