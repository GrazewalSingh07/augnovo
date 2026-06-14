const { mongoose } = require('../connection');

const messageSchema = new mongoose.Schema({
  bot:       { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  sessionId: { type: String, required: true },
  role:      { type: String, enum: ['user', 'assistant'], required: true },
  content:   { type: String, required: true },
}, { timestamps: true });

messageSchema.index({ bot: 1, sessionId: 1, createdAt: 1 });

module.exports = mongoose.models.Message || mongoose.model('Message', messageSchema);
