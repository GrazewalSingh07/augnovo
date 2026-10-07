const { mongoose } = require('../connection');

// A customer's own Google account, connected through OAuth so Sheets and
// Docs are read with THEIR credentials (the n8n model): Google's per-user
// quota is then per customer instead of one shared service account, and the
// customer picks the exact files to share in Google's own file picker.
//
// Only the refresh token is stored (encrypted with BOT_KEY_SECRET via
// packages/db/botKey). Access tokens are minted on demand and never saved.
// Scoped to ONE bot. An agency's bots belong to different clients, so a
// Google account connected for one client's bot must never be visible — or
// usable — on another's. Connecting the same account to a second bot means
// signing in again there, which keeps each client's credentials separate.
const googleConnectionSchema = new mongoose.Schema({
  user:            { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // null only on rows predating per-bot scoping; those are ignored everywhere.
  bot:             { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', default: null },
  googleEmail:     { type: String, default: '' },
  googleSub:       { type: String, default: '' }, // Google's stable account id
  refreshTokenEnc: { type: String, required: true },
  scopes:          [{ type: String }],
  connectedAt:     { type: Date, default: Date.now },
  lastUsedAt:      { type: Date, default: null },
  // Set when Google reports the grant revoked (invalid_grant) — the owner
  // must reconnect; connectors on this account stop until they do.
  revokedAt:       { type: Date, default: null },
  lastError:       { type: String, default: '' },
}, { timestamps: true });

// One row per Google account per bot. The partial filter keeps legacy rows
// (no bot, or no googleSub) out of the unique index.
googleConnectionSchema.index(
  { bot: 1, googleSub: 1 },
  {
    unique: true,
    partialFilterExpression: {
      bot: { $type: 'objectId' },
      googleSub: { $type: 'string', $gt: '' },
    },
  },
);
googleConnectionSchema.index({ user: 1, bot: 1 });

module.exports = mongoose.models.GoogleConnection || mongoose.model('GoogleConnection', googleConnectionSchema);
