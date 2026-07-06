const { mongoose } = require('../connection');

const teamMemberSchema = new mongoose.Schema({
  project:   { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  user:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role:      { type: String, enum: ['owner', 'admin', 'editor', 'viewer'], required: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  invitedAt: { type: Date, default: Date.now },
  status:    { type: String, enum: ['pending', 'active', 'removed'], default: 'active' },
}, { timestamps: true });

teamMemberSchema.index({ project: 1, user: 1 }, { unique: true });
teamMemberSchema.index({ user: 1, status: 1 });

module.exports = mongoose.models.TeamMember || mongoose.model('TeamMember', teamMemberSchema);
