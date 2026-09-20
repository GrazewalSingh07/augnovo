const crypto = require('crypto');
const { mongoose } = require('../connection');

const portalLinkSchema = new mongoose.Schema({
  project:        { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  token:          { type: String, unique: true },
  name:           { type: String, trim: true },
  // Unique portal subdomain (<subdomain>.portal.augnovo.com) — generated from
  // the project name with de-dup suffixes, so project names need not be unique
  subdomain:      { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  expiresAt:      { type: Date, default: null },
  isActive:       { type: Boolean, default: true },
  lastAccessedAt: { type: Date, default: null },
}, { timestamps: true });

portalLinkSchema.index({ project: 1 });

// Generate a secure token on create
portalLinkSchema.pre('save', function (next) {
  if (this.isNew && !this.token) {
    this.token = crypto.randomBytes(32).toString('hex');
  }
  next();
});

module.exports = mongoose.models.PortalLink || mongoose.model('PortalLink', portalLinkSchema);
