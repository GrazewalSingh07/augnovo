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
}, { timestamps: true });

module.exports = mongoose.models.Project || mongoose.model('Project', projectSchema);
