const { mongoose } = require('../connection');

const otpSchema = new mongoose.Schema({
  target:    { type: String, required: true },  // email or phone number
  code:      { type: String, required: true },
  type:      { type: String, enum: ['email', 'phone'], required: true },
  purpose:   { type: String, enum: ['register', 'reset-password', 'verify', 'client-reset'], required: true },
  attempts:  { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });

otpSchema.index({ target: 1, purpose: 1 });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // Auto-delete expired

module.exports = mongoose.models.Otp || mongoose.model('Otp', otpSchema);
