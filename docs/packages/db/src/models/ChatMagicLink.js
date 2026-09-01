const { mongoose } = require('../connection');
const crypto = require('crypto');

const chatMagicLinkSchema = new mongoose.Schema({
  email:     { type: String, required: true, lowercase: true, trim: true },
  botId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  used:      { type: Boolean, default: false },
}, { timestamps: true });

chatMagicLinkSchema.index({ email: 1, botId: 1 });
chatMagicLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

chatMagicLinkSchema.statics.hashToken = (raw) =>
  crypto.createHash('sha256').update(raw).digest('hex');

module.exports = mongoose.models.ChatMagicLink || mongoose.model('ChatMagicLink', chatMagicLinkSchema);
