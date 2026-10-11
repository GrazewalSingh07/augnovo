const { mongoose } = require('../connection');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name:          { type: String, maxlength: 80, required: true, trim: true },
  email:         { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone:         { type: String, maxlength: 30, trim: true, default: '' },
  password:      { type: String, required: true },
  emailVerified: { type: Boolean, default: false },
  phoneVerified: { type: Boolean, default: false },
  // Marked true once the user finishes (or dismisses) the setup coach so it
  // doesn't reappear on other devices / after clearing localStorage.
  onboardingCompleted:    { type: Boolean, default: false },
  profileSetupCompleted:  { type: Boolean, default: false },

  // Account type & branding — collected during onboarding, editable in settings
  accountType:    { type: String, enum: ['individual', 'organisation'], default: 'individual' },
  orgName:        { type: String, maxlength: 80, trim: true, default: '' },
  orgLogo:        { type: String, maxlength: 500000, trim: true, default: '' },  // URL (upload in settings)
  orgWebsite:     { type: String, maxlength: 500, trim: true, default: '' },
  orgAccentColor: { type: String, maxlength: 9, trim: true, default: '' },  // hex e.g. #7C3AED
  orgDescription: { type: String, maxlength: 300, trim: true, default: '' },
  // Stripe customer ID — set the first time we start a checkout flow for this
  // user. Living on User (not Subscription) so we never lose track: abandoned
  // checkouts, cancelled subs, plan downgrades, etc. all leave this alone.
  // Prevents the "one Stripe customer per abandoned checkout" leak.
  stripeCustomerId: { type: String, default: null, index: true },
  // Tokens issued before this moment are rejected — set on every password
  // change/reset so a stolen 30-90 day JWT dies with the old password.
  passwordChangedAt: { type: Date, default: null },
  // Set when the account is deleted from Settings. The row is kept (email
  // included) so the address can never register again and deletion can be
  // proven; all personal fields are scrubbed by accountDeletionService.
  deletedAt: { type: Date, default: null, index: true },
  // Set when the owner deactivates the account from Settings. Nothing is
  // removed: projects, bots, knowledge, conversations and leads all stay, the
  // bots and portals just stop serving and the dashboard refuses the login
  // until the owner signs in again — which clears this and brings everything
  // back (accountDeletionService.deactivateAccount / authService.login).
  deactivatedAt: { type: Date, default: null, index: true },
  // Retention after deactivation (accountRetentionService): which "data is
  // deleted in N days" warnings went out ('30d', '7d', '1d'), and when the
  // product data was finally erased.
  purgeWarnings: { type: [String], default: [] },
  purgedAt: { type: Date, default: null },
  // 90% / 100% account-credit alerts already sent this window (see creditAlerts.js)
  creditAlerts: {
    window:  { type: String, default: '' },
    sent90:  { type: Boolean, default: false },
    sent100: { type: Boolean, default: false },
  },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.passwordChangedAt = new Date();
  next();
});

userSchema.methods.matchPassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
