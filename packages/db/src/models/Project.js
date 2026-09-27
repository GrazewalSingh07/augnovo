const { mongoose } = require('../connection');

const projectSchema = new mongoose.Schema({
  owner:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  clientName:    { type: String, trim: true },
  contactName:   { type: String, trim: true },
  contactEmail:  { type: String, trim: true, lowercase: true },
  description:   { type: String, trim: true },
  industry:      { type: String, trim: true },
  website:       { type: String, trim: true },
  logoUrl:       { type: String, trim: true },
  brief:         { type: String, trim: true },
  customDomain: {
    domain:    { type: String, trim: true, lowercase: true },
    verified:  { type: Boolean, default: false },
    cname:     { type: String },
  },
  status:      { type: String, enum: ['active', 'inactive'], default: 'active' },

  // Credits the owner allocates to this project per monthly window — the
  // client portal shows consumption against THIS number (never the account
  // total), and the project's bots pause when it's exhausted. 0 = no
  // per-project cap (bots fall back to the account-level limit only).
  monthlyCreditLimit: { type: Number, default: 0, min: 0 },

  // Per-project "custom domain" add-on (£/project/month on the owner's
  // subscription). 'cancelling' keeps access until endsAt, then the
  // lifecycle job removes the domain and the CloudFront tenant.
  customDomainAddon: {
    status:    { type: String, enum: ['none', 'active', 'cancelling'], default: 'none' },
    startedAt: { type: Date, default: null },
    endsAt:    { type: Date, default: null },
  },
  // 90% / 100% allocation alerts already sent this window (see creditAlerts.js)
  creditAlerts: {
    window:  { type: String, default: '' },  // monthly window start, YYYY-MM-DD
    sent90:  { type: Boolean, default: false },
    sent100: { type: Boolean, default: false },
  },
}, { timestamps: true });

module.exports = mongoose.models.Project || mongoose.model('Project', projectSchema);
