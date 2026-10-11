const { mongoose } = require('../connection');

const sessionSchema = new mongoose.Schema({
  bot:             { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  sessionId:       { type: String, required: true },
  tags:            [{ type: String, trim: true, lowercase: true }],
  source:          { type: String, enum: ['widget', 'preview', 'api'], default: 'widget' },
  // PWA bots: the signed-in user's email (from the chat access token), so
  // the owner's chat history names the person instead of "Anonymous visitor".
  userEmail:       { type: String, default: null },
  summary:         { type: String, default: '' },
  // When the owner last opened this conversation in the dashboard. Unread =
  // never opened, or a message (endedAt) arrived after it was last opened.
  readAt:          { type: Date, default: null },

  // Analytics fields
  endedAt:         { type: Date, default: null },
  durationSeconds: { type: Number, default: 0 },
  messageCount:    { type: Number, default: 0 },
  outcome:         { type: String, enum: ['resolved', 'escalated', 'abandoned', 'lead_captured', null], default: null },

  // Visitor metadata (sent from widget)
  visitorId:       { type: String, default: null },
  pageUrl:         { type: String, default: null },
  referrerUrl:     { type: String, default: null },
  deviceType:      { type: String, enum: ['desktop', 'mobile', 'tablet', null], default: null },
  browser:         { type: String, default: null },
  country:         { type: String, default: null },
}, { timestamps: true });

sessionSchema.index({ bot: 1, sessionId: 1 }, { unique: true });
sessionSchema.index({ bot: 1, tags: 1 });
sessionSchema.index({ bot: 1, createdAt: -1 });
sessionSchema.index({ bot: 1, source: 1, createdAt: -1 });

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
