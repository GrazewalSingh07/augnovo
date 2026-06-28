const { mongoose } = require('../connection');

const sessionSchema = new mongoose.Schema({
  bot:       { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  sessionId: { type: String, required: true },
  tags:      [{ type: String, trim: true, lowercase: true }],
  source:    { type: String, enum: ['widget', 'preview', 'api'], default: 'widget' },
  summary:   { type: String, default: '' },
}, { timestamps: true });

sessionSchema.index({ bot: 1, sessionId: 1 }, { unique: true });
sessionSchema.index({ bot: 1, tags: 1 });

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
