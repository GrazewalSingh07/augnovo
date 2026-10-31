const { mongoose } = require('../connection');

// A customer's own Microsoft account (personal or work/school), connected
// through Microsoft sign-in so Excel workbooks and Word documents in their
// OneDrive are read with THEIR credentials — the same model as
// GoogleConnection: only the refresh token is stored (encrypted with
// BOT_KEY_SECRET via packages/db/botKey), access tokens are minted on demand,
// and the row is scoped to ONE bot so an agency's clients never see each
// other's accounts.
const microsoftConnectionSchema = new mongoose.Schema({
  user:            { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bot:             { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', required: true },
  email:           { type: String, default: '' },
  // Entra object id — stable per account, unlike the e-mail
  microsoftSub:    { type: String, default: '' },
  // '9188040d-6c67-4c5b-b112-36a304b66dad' is the consumer (personal) tenant
  tenantId:        { type: String, default: '' },
  accountType:     { type: String, enum: ['personal', 'work'], default: 'personal' },
  refreshTokenEnc: { type: String, required: true },
  scopes:          [{ type: String }],
  connectedAt:     { type: Date, default: Date.now },
  lastUsedAt:      { type: Date, default: null },
  // Set when Microsoft reports the grant gone (invalid_grant) — the owner
  // must reconnect; connectors on this account stop until they do.
  revokedAt:       { type: Date, default: null },
  lastError:       { type: String, default: '' },
}, { timestamps: true });

microsoftConnectionSchema.index(
  { bot: 1, microsoftSub: 1 },
  { unique: true, partialFilterExpression: { microsoftSub: { $type: 'string', $gt: '' } } },
);
microsoftConnectionSchema.index({ user: 1, bot: 1 });

module.exports = mongoose.models.MicrosoftConnection || mongoose.model('MicrosoftConnection', microsoftConnectionSchema);
