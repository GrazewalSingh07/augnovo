const { mongoose } = require('../connection');

// A customer's own Google account, connected through OAuth so Sheets and
// Docs are read with THEIR credentials (the n8n model): Google's per-user
// quota is then per customer instead of one shared service account, and the
// customer picks the exact files to share in Google's own file picker.
//
// Only the refresh token is stored (encrypted with BOT_KEY_SECRET via
// packages/db/botKey). Access tokens are minted on demand and never saved.
const googleConnectionSchema = new mongoose.Schema({
  user:            { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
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

module.exports = mongoose.models.GoogleConnection || mongoose.model('GoogleConnection', googleConnectionSchema);
