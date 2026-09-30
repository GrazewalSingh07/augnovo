import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, ArrowRight, ArrowLeft, KeyRound } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import PasswordField, { ConfirmPasswordField, passwordIsAcceptable } from '@/components/auth/PasswordField';
import api from '@/services/client';
import { useResendCooldown } from '@/hooks/useResendCooldown';

const RESEND_COOLDOWN_SECONDS = 30;

export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const resend = useResendCooldown();

  const sendOtp = async () => {
    if (!email) return;
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/forgot-password', { email });
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setStep('otp');
      resend.start(RESEND_COOLDOWN_SECONDS);
    } catch (e: any) {
      const retry = e.response?.data?.retryAfterSeconds;
      if (retry) resend.start(retry);
      setError(e.response?.data?.message || 'Failed to send OTP');
    } finally { setLoading(false); }
  };

  const verifyAndReset = async () => {
    if (!passwordIsAcceptable(newPassword)) { setError('Please meet the password requirements below.'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/reset-password', { email, code: otp, newPassword });
      setStep('done');
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to reset password');
    } finally { setLoading(false); }
  };

  return (
    <AuthLayout>
      <div>
        <Link to="/login" className="text-gray-400 hover:text-gray-600 flex items-center gap-1 text-sm mb-6">
          <ArrowLeft size={14} /> Back to login
        </Link>

        {step === 'email' && (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Forgot</span> <span className="font-semibold">password?</span></h1>
            <p className="text-gray-500 text-sm mb-8">Enter your email and we'll send you a verification code.</p>

            {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

            <form onSubmit={e => { e.preventDefault(); sendOtp(); }} className="flex flex-col gap-6">
              <LightInput icon={Mail} label="Email" type="email" maxLength={100} placeholder="Enter your email" value={email} onChange={e => setEmail(e.target.value)} required />
              <button type="submit" disabled={loading}
                className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
                {loading ? 'Sending...' : 'Send Verification Code'} <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}

        {step === 'otp' && (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Enter</span> <span className="font-semibold">verification code</span></h1>
            <p className="text-gray-500 text-sm mb-8">We sent a 6-digit code to <span className="text-gray-900 font-medium">{email}</span></p>

            {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

            <div className="flex flex-col gap-5">
              <LightInput icon={KeyRound} label="Verification Code" placeholder="Enter 6-digit code" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="one-time-code" required />
              <PasswordField label="New password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
              <ConfirmPasswordField value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} original={newPassword} />

              <button
                onClick={verifyAndReset}
                disabled={loading || otp.length !== 6 || !passwordIsAcceptable(newPassword) || newPassword !== confirmPassword}
                className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? 'Resetting...' : 'Reset Password'} <ArrowRight size={16} />
              </button>

              <button
                onClick={() => { setError(''); sendOtp(); }}
                disabled={loading || resend.disabled}
                className="text-accent text-sm hover:underline text-center disabled:opacity-40 disabled:no-underline"
              >
                {resend.disabled ? `Resend in ${resend.remaining}s` : 'Resend code'}
              </button>
            </div>
          </>
        )}

        {step === 'done' && (
          <div className="text-center py-8">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><path d="M20 6L9 17l-5-5"/></svg>
            </div>
            <h1 className="text-[24px] text-gray-900 font-semibold mb-2">Password reset!</h1>
            <p className="text-gray-500 text-sm mb-6">Your password has been changed successfully.</p>
            <button onClick={() => nav('/login')}
              className="px-8 py-3 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90">
              Go to Login
            </button>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
