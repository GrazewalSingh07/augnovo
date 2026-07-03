const { mongoose } = require('../connection');

const planSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true },
  slug:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  price:       { type: Number, required: true, default: 0 },
  interval:    { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
  isActive:    { type: Boolean, default: true },
  isFree:      { type: Boolean, default: false },
  sortOrder:   { type: Number, default: 0 },
  limits: {
    bots:             { type: Number, default: 1 },
    messagesPerMonth: { type: Number, default: 1000 },
    knowledgeSources: { type: Number, default: 5 },
  },
  features: {
    analytics:              { type: String, enum: ['basic', 'advanced'], default: 'basic' },
    prioritySupport:        { type: Boolean, default: false },
    slaGuarantee:           { type: Boolean, default: false },
    dedicatedSuccessManager: { type: Boolean, default: false },
    customBranding:         { type: Boolean, default: false },
  },
  stripe: {
    productId:      { type: String, default: null },
    monthlyPriceId: { type: String, default: null },
    yearlyPriceId:  { type: String, default: null },
  },
}, { timestamps: true });

module.exports = mongoose.models.Plan || mongoose.model('Plan', planSchema);
