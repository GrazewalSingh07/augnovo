const crypto = require('crypto');
const { mongoose } = require('../connection');

const clientInviteSchema = new mongoose.Schema({
  clientAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientAccount', required: true },
  project:       { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  token:         { type: String, unique: true },
  expiresAt:     { type: Date, required: true },
  used:          { type: Boolean, default: false },
}, { timestamps: true });

clientInviteSchema.index({ token: 1 });
clientInviteSchema.index({ clientAccount: 1 });

clientInviteSchema.pre('save', function (next) {
  if (this.isNew && !this.token) {
    this.token = crypto.randomBytes(32).toString('hex');
  }
  next();
});

module.exports = mongoose.models.ClientInvite || mongoose.model('ClientInvite', clientInviteSchema);
