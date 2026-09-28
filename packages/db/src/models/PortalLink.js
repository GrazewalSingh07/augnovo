const crypto = require('crypto');
const { mongoose } = require('../connection');

const portalLinkSchema = new mongoose.Schema({
  project:        { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  token:          { type: String, unique: true },
  name:           { type: String, maxlength: 80, trim: true },
  // Unique portal subdomain (<subdomain>.portal.augnovo.com) — generated from
  // the project name with de-dup suffixes, so project names need not be unique
  subdomain:      { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  // Customer-owned domain serving this portal (CNAME onto our CloudFront
  // multi-tenant distribution). Absent unless the owner configured one.
  customDomain: {
    domain:      { type: String, lowercase: true, trim: true },
    // pending_dns → pending_cert → active (see backend portalDomainService)
    status:      { type: String, enum: ['pending_dns', 'pending_cert', 'active', 'error'] },
    cnameTarget: { type: String, default: '' },  // where the customer points their CNAME
    cfTenantId:  { type: String, default: '' },  // CloudFront distribution tenant id
    lastError:   { type: String },
    verifiedAt:  { type: Date },
  },
  expiresAt:      { type: Date, default: null },
  isActive:       { type: Boolean, default: true },
  lastAccessedAt: { type: Date, default: null },
}, { timestamps: true });

portalLinkSchema.index({ project: 1 });
// One portal per custom domain; sparse so links without one don't collide
portalLinkSchema.index({ 'customDomain.domain': 1 }, { unique: true, sparse: true });

// Generate a secure token on create
portalLinkSchema.pre('save', function (next) {
  if (this.isNew && !this.token) {
    this.token = crypto.randomBytes(32).toString('hex');
  }
  next();
});

module.exports = mongoose.models.PortalLink || mongoose.model('PortalLink', portalLinkSchema);
