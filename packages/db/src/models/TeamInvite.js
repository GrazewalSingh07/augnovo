const { mongoose } = require('../connection');
const crypto = require('crypto');

const teamInviteSchema = new mongoose.Schema({
  project:   { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  email:     { type: String, required: true, lowercase: true, trim: true },
  role:      { type: String, enum: ['admin', 'editor', 'viewer'], required: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  token:     { type: String, unique: true, default: () => crypto.randomBytes(32).toString('hex') },
  status:    { type: String, enum: ['pending', 'accepted', 'expired'], default: 'pending' },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
}, { timestamps: true });

teamInviteSchema.index({ token: 1 }, { unique: true });
teamInviteSchema.index({ project: 1, email: 1 });

module.exports = mongoose.models.TeamInvite || mongoose.model('TeamInvite', teamInviteSchema);
