const { mongoose } = require('../connection');

const portalIssueSchema = new mongoose.Schema({
  project:       { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  clientAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientAccount', required: true },
  raisedByName:  { type: String, default: '' },  // denormalised for display
  title:         { type: String, required: true, trim: true },
  description:   { type: String, default: '' },
  status:        { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open' },
  priority:      { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  resolvedAt:    { type: Date, default: null },
}, { timestamps: true });

portalIssueSchema.index({ project: 1, status: 1 });
portalIssueSchema.index({ clientAccount: 1 });

module.exports = mongoose.models.PortalIssue || mongoose.model('PortalIssue', portalIssueSchema);
