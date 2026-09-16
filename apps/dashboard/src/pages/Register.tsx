import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { User, Mail, Phone, ArrowRight, ArrowLeft, KeyRound } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import PasswordField, { ConfirmPasswordField, passwordIsAcceptable } from '@/components/auth/PasswordField';
import { sendEmailOtp, registerUser, checkEmailAvailability } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';
import { useResendCooldown } from '@/hooks/useResendCooldown';

// Sent every time a code goes out — keeps the user from spamming Resend
// even before the backend rate-limits them.
const RESEND_COOLDOWN_SECONDS = 30;

// Two-step registration: details → OTP verify + create. The OTP step also
// hosts the "Resend" affordance so users don't have to go back to fix a typo
// unless the email itself was wrong.

type Step = 'details' | 'verify';

export default function Register() {
  const [step, setStep] = useState<Step>('details');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [accountType, setAccountType] = useState<'individual' | 'organisation'>('individual');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailTaken, setEmailTaken] = useState(false);
  const nav = useNavigate();
  const [params] = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const resend = useResendCooldown();

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const passwordsMatch = form.password === confirmPassword;
  const detailsValid =
    form.name.trim().length >= 2 &&
    /^\S+@\S+\.\S+$/.test(form.email.trim()) &&
    passwordIsAcceptable(form.password) &&
    passwordsMatch &&
    agreed &&
    !emailTaken;

  const sendCode = async () => {
    setError('');
    setLoading(true);
    try {
      await sendEmailOtp(form.email.trim().toLowerCase(), 'register');
      setStep('verify');
      resend.start(RESEND_COOLDOWN_SECONDS);
    } catch (e: any) {
      // Server returned a rate-limit — reflect the exact wait time in UI
      const retry = e.response?.data?.retryAfterSeconds;
      if (retry) resend.start(retry);
      setError(e.response?.data?.message || 'Could not send the verification code. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const verifyAndCreate = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await registerUser({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || undefined,
        password: form.password,
        otp,
        accountType,
      });
      setAuth(data.token, data.user);
      nav(params.get('redirect') || '/billing?scrollToPlans=1', { replace: true });
    } catch (e: any) {
      setError(e.response?.data?.message || 'Could not verify. Check the code and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div>
        {step === 'verify' && (
          <button
            onClick={() => { setStep('details'); setError(''); }}
            className="text-gray-400 hover:text-gray-600 flex items-center gap-1 text-sm mb-6"
          >
            <ArrowLeft size={14} /> Back
          </button>
        )}

        {step === 'details' ? (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1">
              <span className="font-light">Create</span> <span className="font-semibold">your account</span>
            </h1>
            <p className="text-gray-500 text-sm mb-8">Get started with your AI chatbot platform</p>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>
            )}

            <form onSubmit={(e) => { e.preventDefault(); if (detailsValid) sendCode(); }} className="flex flex-col gap-4">
              <LightInput icon={User} label="Full Name" placeholder="Enter your full name" value={form.name} onChange={set('name')} required />
              <LightInput icon={Mail} label="Email" type="email" placeholder="name@company.com"
                value={form.email}
                onChange={(e) => { set('email')(e); setEmailTaken(false); setError(''); }}
                onBlur={async () => {
                  if (/^\S+@\S+\.\S+$/.test(form.email.trim())) {
                    try { await checkEmailAvailability(form.email.trim()); setEmailTaken(false); setError(''); }
                    catch (e: any) { setEmailTaken(true); setError(e.response?.data?.message || 'This email is already registered.'); }
                  } else {
                    setEmailTaken(false);
                  }
                }}
                required />
              <LightInput
                icon={Phone}
                label="Phone Number (optional)"
                type="tel"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/[^\d+\-\s()]/g, '') }))}
                pattern="[\d\s+\-()]{6,20}"
                title="Enter a valid phone number"
              />

              {/* Account type */}
              <div>
                <p className="text-gray-500 text-xs font-medium mb-2">I'm signing up as</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['individual', 'organisation'] as const).map((t) => (
                    <button
                      key={t} type="button"
                      onClick={() => setAccountType(t)}
                      className={`py-2.5 px-4 rounded-xl border text-sm font-medium transition-all capitalize ${
                        accountType === t
                          ? 'border-accent bg-accent/10 text-accent'
                          : 'border-gray-200 text-gray-500 hover:border-gray-300'
                      }`}
                    >
                      {t === 'individual' ? '👤 Individual' : '🏢 Organisation'}
                    </button>
                  ))}
                </div>
              </div>

              <PasswordField value={form.password} onChange={set('password')} />
              <ConfirmPasswordField value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} original={form.password} />

              <label className="flex items-start gap-3 cursor-pointer select-none mt-1">
                <div
                  onClick={() => setAgreed((a) => !a)}
                  className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all mt-0.5 ${
                    agreed ? 'bg-accent border-accent' : 'bg-white border-gray-300'
                  }`}
                >
                  {agreed && (
                    <svg width="10" height="10" viewBox="0 0 8 8" fill="none">
                      <path d="M1.5 4L3.5 6L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
                <span className="text-sm text-gray-600">
                  I agree to the{' '}
                  <Link to="/terms" target="_blank" className="text-accent font-medium hover:underline">Terms &amp; Conditions</Link>{' '}
                  and{' '}
                  <Link to="/privacy" target="_blank" className="text-accent font-medium hover:underline">Privacy Policy</Link>
                </span>
              </label>

              <button
                type="submit"
                disabled={!detailsValid || loading}
                className="w-full py-3.5 mt-2 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && (
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                )}
                Send verification code <ArrowRight size={16} />
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1">
              <span className="font-light">Verify</span> <span className="font-semibold">your email</span>
            </h1>
            <p className="text-gray-500 text-sm mb-8">
              We sent a 6-digit code to <span className="text-gray-900 font-medium">{form.email}</span>
            </p>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>
            )}

            <form
              onSubmit={(e) => { e.preventDefault(); if (otp.length === 6) verifyAndCreate(); }}
              className="flex flex-col gap-5"
            >
              <LightInput
                icon={KeyRound}
                label="Verification Code"
                placeholder="Enter 6-digit code"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="one-time-code"
                required
              />

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && (
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                )}
                Verify &amp; Create Account <ArrowRight size={16} />
              </button>

              <button
                type="button"
                onClick={() => { setError(''); sendCode(); }}
                disabled={loading || resend.disabled}
                className="text-accent text-sm hover:underline text-center disabled:opacity-40 disabled:no-underline"
              >
                {resend.disabled ? `Resend in ${resend.remaining}s` : 'Resend code'}
              </button>
            </form>
          </>
        )}

        <p className="text-center text-gray-500 text-sm mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-accent font-semibold hover:underline">Login</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
