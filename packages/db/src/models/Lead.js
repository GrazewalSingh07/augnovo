const { mongoose } = require('../connection');

const leadSchema = new mongoose.Schema({
  bot:       { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  sessionId: { type: String, required: true },
  fields:    { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

leadSchema.index({ bot: 1, sessionId: 1 }, { unique: true });
leadSchema.index({ bot: 1, createdAt: -1 });

module.exports = mongoose.models.Lead || mongoose.model('Lead', leadSchema);
