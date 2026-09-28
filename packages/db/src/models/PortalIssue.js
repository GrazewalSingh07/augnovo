const { mongoose } = require('../connection');

const portalIssueSchema = new mongoose.Schema({
  project:       { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  bot:           { type: mongoose.Schema.Types.ObjectId, ref: 'Bot', default: null },
  botName:       { type: String, maxlength: 60, default: '' }, // denormalised for display
  clientAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientAccount', required: true },
  raisedByName:  { type: String, maxlength: 120, default: '' }, // denormalised for display
  title:         { type: String, maxlength: 150, required: true, trim: true },
  description:   { type: String, maxlength: 2000, default: '' },
  status:        { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open' },
  priority:      { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  resolvedAt:    { type: Date, default: null },
}, { timestamps: true });

portalIssueSchema.index({ project: 1, status: 1 });
portalIssueSchema.index({ clientAccount: 1 });
portalIssueSchema.index({ bot: 1 });

module.exports = mongoose.models.PortalIssue || mongoose.model('PortalIssue', portalIssueSchema);
