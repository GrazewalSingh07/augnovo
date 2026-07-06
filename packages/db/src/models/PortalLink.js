const crypto = require('crypto');
const { mongoose } = require('../connection');

const portalLinkSchema = new mongoose.Schema({
  project:        { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  token:          { type: String, unique: true },
  name:           { type: String, trim: true },
  expiresAt:      { type: Date, default: null },
  isActive:       { type: Boolean, default: true },
  lastAccessedAt: { type: Date, default: null },
}, { timestamps: true });

portalLinkSchema.index({ token: 1 }, { unique: true });
portalLinkSchema.index({ project: 1 });

// Generate a secure token on create
portalLinkSchema.pre('save', function (next) {
  if (this.isNew && !this.token) {
    this.token = crypto.randomBytes(32).toString('hex');
  }
  next();
});

module.exports = mongoose.models.PortalLink || mongoose.model('PortalLink', portalLinkSchema);
