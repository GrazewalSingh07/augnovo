const { mongoose } = require('../connection');

const subscriptionSchema = new mongoose.Schema({
  user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
  status:  { type: String, enum: ['active', 'cancelled', 'past_due', 'trialing', 'expired'], default: 'active' },

  // ── Razorpay (active gateway) ─────────────────────────────────────────────
  razorpay: {
    subscriptionId: { type: String, default: null }, // rzp subscription ID
    planId:         { type: String, default: null }, // rzp plan ID used
    paymentId:      { type: String, default: null }, // first/latest payment ID
    // Legacy order-based fields (kept for backward compat)
    orderId:        { type: String, default: null },
  },

  // ── Stripe (dead code — kept for potential future use) ────────────────────
  stripe: {
    subscriptionId: { type: String, default: null },
    customerId:     { type: String, default: null },
  },

  interval:            { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
  currentPeriodStart:  { type: Date, default: Date.now },
  currentPeriodEnd:    { type: Date, default: null },
  cancelledAt:         { type: Date, default: null },
  cancelAtPeriodEnd:   { type: Boolean, default: false },
}, { timestamps: true });

subscriptionSchema.index({ user: 1, status: 1 });
subscriptionSchema.index({ 'razorpay.subscriptionId': 1 }, { sparse: true });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
