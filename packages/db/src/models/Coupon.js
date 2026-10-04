const { mongoose } = require('../connection');

const couponSchema = new mongoose.Schema({
  code:        { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: { type: String, maxlength: 200, default: '' },

  // 'percentage' = % off, 'fixed' = £ off flat
  type:        { type: String, enum: ['percentage', 'fixed'], required: true },
  value:       { type: Number, required: true },  // 20 = 20% or £20

  // Stripe duration: once | repeating | forever
  duration:          { type: String, enum: ['once', 'repeating', 'forever'], default: 'once' },
  durationInMonths:  { type: Number, default: null }, // only used when duration='repeating'

  maxUses:     { type: Number, default: null },    // null = unlimited
  usedCount:   { type: Number, default: 0 },

  // What this coupon is for. A plan coupon discounts a subscription, an
  // add-on coupon an add-on item, a top-up coupon a credit purchase — never
  // the others. appliesTo narrows WITHIN the kind (plan slugs or add-on
  // keys); empty = every plan / every add-on of that kind.
  kind:        { type: String, enum: ['plan', 'addon', 'topup'], default: 'plan' },
  appliesTo:   [{ type: String }],

  isActive:    { type: Boolean, default: true },
  expiresAt:   { type: Date, default: null },

  // Track per-user usage to prevent double-dipping
  usedBy:      [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

  // Stripe sync — set when the coupon is pushed to Stripe
  stripeCouponId: { type: String, default: null },
}, { timestamps: true });

couponSchema.index({ code: 1 });

module.exports = mongoose.models.Coupon || mongoose.model('Coupon', couponSchema);
