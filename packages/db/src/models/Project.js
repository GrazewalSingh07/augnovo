const { mongoose } = require('../connection');

const projectSchema = new mongoose.Schema({
  owner:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name:        { type: String, maxlength: 80, required: true, trim: true },
  slug:        { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  clientName:    { type: String, maxlength: 80, trim: true },
  contactName:   { type: String, maxlength: 80, trim: true },
  contactEmail:  { type: String, maxlength: 200, trim: true, lowercase: true },
  description:   { type: String, maxlength: 500, trim: true },
  industry:      { type: String, maxlength: 60, trim: true },
  website:       { type: String, maxlength: 500, trim: true },
  logoUrl:       { type: String, maxlength: 500, trim: true },
  brief:         { type: String, maxlength: 2000, trim: true },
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
    // Charge not collected yet — grants nothing until the invoice is paid
    pendingPayment:    { type: Boolean, default: false },
    pendingInvoiceUrl: { type: String, default: null },
  },
  // 90% / 100% allocation alerts already sent this window (see creditAlerts.js)
  creditAlerts: {
    window:  { type: String, default: '' },  // monthly window start, YYYY-MM-DD
    sent90:  { type: Boolean, default: false },
    sent100: { type: Boolean, default: false },
  },
}, { timestamps: true });

module.exports = mongoose.models.Project || mongoose.model('Project', projectSchema);
