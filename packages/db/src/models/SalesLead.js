const { mongoose } = require('../connection');

const salesLeadSchema = new mongoose.Schema({
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  name:        { type: String, required: true, trim: true },
  email:       { type: String, required: true, trim: true, lowercase: true },
  company:     { type: String, trim: true, default: '' },
  phone:       { type: String, trim: true, default: '' },
  message:     { type: String, trim: true, default: '' },
  source:      { type: String, enum: ['enterprise', 'contact', 'demo'], default: 'enterprise' },
  status:      { type: String, enum: ['new', 'contacted', 'qualified', 'closed'], default: 'new' },
  notes:       { type: String, default: '' },
}, { timestamps: true });

salesLeadSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.SalesLead || mongoose.model('SalesLead', salesLeadSchema);
