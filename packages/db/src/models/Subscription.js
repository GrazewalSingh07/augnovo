const { mongoose } = require('../connection');

const subscriptionSchema = new mongoose.Schema({
  user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  plan:    { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
  status:  { type: String, enum: ['active', 'cancelled', 'past_due', 'trialing', 'expired'], default: 'active' },
  stripe: {
    subscriptionId: { type: String, default: null },
    customerId:     { type: String, default: null },
  },
  razorpay: {
    orderId:    { type: String, default: null },
    paymentId:  { type: String, default: null },
  },
  currentPeriodStart:  { type: Date, default: Date.now },
  currentPeriodEnd:    { type: Date, default: null },
  cancelledAt:         { type: Date, default: null },
  cancelAtPeriodEnd:   { type: Boolean, default: false },
}, { timestamps: true });

subscriptionSchema.index({ user: 1, status: 1 });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', subscriptionSchema);
