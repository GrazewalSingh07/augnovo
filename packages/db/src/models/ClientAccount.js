const bcrypt = require('bcryptjs');
const { mongoose } = require('../connection');

const clientAccountSchema = new mongoose.Schema({
  email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
  name:     { type: String, maxlength: 80, trim: true, default: '' },
  passwordChangedAt: { type: Date, default: null },
  password: { type: String, default: null },  // null until they set it via invite

  // Which projects this client can access
  projects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Project' }],

  // Which Augnovo user invited them first
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  // Set when the invited email already belongs to an Augnovo dashboard user —
  // the client can then sign in to portals with their existing Augnovo
  // password instead of creating a second one.
  linkedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  isActive:      { type: Boolean, default: true },
  firstLoginAt:  { type: Date, default: null },
  lastLoginAt:   { type: Date, default: null },
}, { timestamps: true });

clientAccountSchema.index({ email: 1 });
clientAccountSchema.index({ projects: 1 });

clientAccountSchema.methods.matchPassword = async function (entered) {
  if (!this.password) return false;
  return bcrypt.compare(entered, this.password);
};

clientAccountSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  // Existing sessions must not survive a password set/reset
  if (!this.isNew) this.passwordChangedAt = new Date();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

module.exports = mongoose.models.ClientAccount || mongoose.model('ClientAccount', clientAccountSchema);
