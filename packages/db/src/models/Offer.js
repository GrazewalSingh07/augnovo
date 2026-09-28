const { mongoose } = require('../connection');

const offerSchema = new mongoose.Schema({
  title:       { type: String, maxlength: 120, required: true, trim: true },
  description: { type: String, maxlength: 300, default: '' },
  ctaText:     { type: String, maxlength: 40, default: 'Upgrade Now' },
  ctaUrl:      { type: String, maxlength: 500, default: '/billing?scrollToPlans=1' },

  // Controls the banner color theme on the dashboard
  style: { type: String, enum: ['promo', 'info', 'success', 'warning'], default: 'promo' },

  // Optional coupon code shown on the billing page when this offer is live
  couponCode: { type: String, default: '' },

  // Per-interval percentage discounts shown visually on billing plan cards.
  // User still needs to enter the coupon code at checkout — these are display-only.
  monthlyDiscount: { type: Number, default: 0 },  // % off monthly price
  yearlyDiscount:  { type: Number, default: 0 },  // % off yearly price

  // When true: treat the plan's CURRENT price as the discounted price and back-calculate
  // a higher "was" price to cross out. Pure marketing anchor — no actual price change.
  showCurrentAsDiscounted: { type: Boolean, default: false },

  // Which plan slugs this offer targets — empty array means all paid plans
  appliesTo: [{ type: String }],

  startsAt:  { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  isActive:  { type: Boolean, default: true },
}, { timestamps: true });

offerSchema.index({ startsAt: 1, expiresAt: 1, isActive: 1 });

module.exports = mongoose.models.Offer || mongoose.model('Offer', offerSchema);
