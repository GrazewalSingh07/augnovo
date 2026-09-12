const { mongoose } = require('../connection');
const crypto = require('crypto');

const chatSessionSchema = new mongoose.Schema({
  email:       { type: String, required: true, lowercase: true, trim: true },
  botId:       { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  tokenHash:   { type: String, required: true, unique: true },
  expiresAt:   { type: Date, required: true },
  deviceLabel: { type: String, default: 'Unknown device' },
}, { timestamps: true });

chatSessionSchema.index({ email: 1, botId: 1 });
chatSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

chatSessionSchema.statics.hashToken = (raw) =>
  crypto.createHash('sha256').update(raw).digest('hex');

module.exports = mongoose.models.ChatSession || mongoose.model('ChatSession', chatSessionSchema);
