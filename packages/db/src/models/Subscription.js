const { mongoose } = require('../connection');

const subscriptionSchema = new mongoose.Schema({
  user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
  status:  { type: String, enum: ['active', 'cancelled', 'past_due', 'trialing', 'expired'], default: 'active' },

  // ── Razorpay (parked — see billingServiceRazorpay.js) ────────────────────
  razorpay: {
    subscriptionId: { type: String, default: null },
    planId:         { type: String, default: null },
    paymentId:      { type: String, default: null },
    orderId:        { type: String, default: null },
  },

  // ── Stripe ────────────────────────────────────────────────────────────────
  stripe: {
    subscriptionId: { type: String, default: null },
    customerId:     { type: String, default: null },
  },

  // ── Attribution ───────────────────────────────────────────────────────────
  couponUsed: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
  offerUsed:  { type: mongoose.Schema.Types.ObjectId, ref: 'Offer',  default: null },

  interval:            { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
  currentPeriodStart:  { type: Date, default: Date.now },
  currentPeriodEnd:    { type: Date, default: null },
  cancelledAt:         { type: Date, default: null },
  cancelAtPeriodEnd:   { type: Boolean, default: false },
  cancelReason:        { type: String, default: null },

  // Extra credits purchased via one-time top-up — added to monthly allowance
  bonusCredits:        { type: Number, default: 0 },
  // Track credit usage alerts sent this billing period
  creditAlert50Sent:   { type: Boolean, default: false },
  creditAlert90Sent:   { type: Boolean, default: false },
  creditAlert100Sent:  { type: Boolean, default: false },

  // Scheduled plan change (downgrade) — applied at next renewal via webhook
  pendingPlanChange: {
    planId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
    priceId:   { type: String, default: null },  // Stripe price ID for the new plan
    interval:  { type: String, default: null },
    type:      { type: String, enum: ['downgrade', 'upgrade'], default: null },
    effectiveDate: { type: Date, default: null },
  },
}, { timestamps: true });

subscriptionSchema.index({ user: 1, status: 1 });
subscriptionSchema.index({ 'stripe.subscriptionId': 1 }, { sparse: true });
subscriptionSchema.index({ 'razorpay.subscriptionId': 1 }, { sparse: true });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
