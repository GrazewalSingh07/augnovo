const { mongoose } = require('../connection');

const tokenUsageSchema = new mongoose.Schema({
  user:             { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bot:              { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  project:          { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
  sessionId:        { type: String },
  inputTokens:      { type: Number, required: true, default: 0 },
  outputTokens:     { type: Number, required: true, default: 0 },
  totalTokens:      { type: Number, required: true, default: 0 },
  model:            { type: String, default: '' },
  credits:          { type: Number, default: 0 },
  source:           { type: String, enum: ['widget', 'preview', 'api'], default: 'widget' },

  // Analytics fields
  estimatedCostUsd: { type: Number, default: 0 },
  latencyMs:        { type: Number, default: null },
}, { timestamps: true });

// Fast lookups for aggregation
tokenUsageSchema.index({ user: 1, createdAt: -1 });
tokenUsageSchema.index({ bot: 1, createdAt: -1 });
tokenUsageSchema.index({ user: 1, bot: 1, createdAt: -1 });
tokenUsageSchema.index({ project: 1, createdAt: -1 });

module.exports = mongoose.models.TokenUsage || mongoose.model('TokenUsage', tokenUsageSchema);
