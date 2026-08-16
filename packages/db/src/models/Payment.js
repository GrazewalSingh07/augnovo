const { mongoose } = require('../connection');

const paymentSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subscription: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', default: null },
  amount:       { type: Number, required: true },
  currency:     { type: String, default: 'usd' },
  status:       { type: String, enum: ['succeeded', 'failed', 'pending', 'refunded'], default: 'pending' },
  stripe: {
    paymentIntentId: { type: String, default: null },
    invoiceId:       { type: String, default: null },
  },
  razorpay: {
    orderId:   { type: String, default: null },
    paymentId: { type: String, default: null },
  },
  description: { type: String, default: '' },
}, { timestamps: true });

paymentSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
