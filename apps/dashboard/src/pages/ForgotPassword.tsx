import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, ArrowRight, ArrowLeft, KeyRound } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import api from '@/services/client';

function LightInput({ icon: Icon, label, ...props }: {
  icon: React.ElementType;
  label: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const [showPass, setShowPass] = useState(false);
  const isPassword = props.type === 'password';
  const resolvedType = isPassword ? (showPass ? 'text' : 'password') : props.type;
  const hasValue = typeof props.value === 'string' && props.value.length > 0;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-[14px] font-normal text-gray-900">{label}</label>
      <div className="relative flex items-center">
        <Icon size={16} className="absolute left-4 text-gray-400 pointer-events-none z-10" />
        <input {...props} type={resolvedType}
          className={`w-full rounded-full text-sm outline-none transition-all py-3.5 pl-11 ${isPassword ? 'pr-11' : 'pr-4'} ${
            hasValue ? 'bg-[#151835] border border-[#252952] text-white placeholder:text-gray-400' : 'bg-white border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-accent'
          }`} />
        {isPassword && (
          <button type="button" tabIndex={-1} onClick={() => setShowPass(s => !s)}
            className={`absolute right-4 transition-colors ${hasValue ? 'text-gray-400 hover:text-gray-300' : 'text-gray-400 hover:text-gray-600'}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {showPass ? <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" /> : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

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
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to send OTP');
    } finally { setLoading(false); }
  };

  const verifyAndReset = async () => {
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    if (newPassword.length < 6) { setError('Password must be at least 6 characters'); return; }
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
              <LightInput icon={Mail} label="Email" type="email" placeholder="Enter your email" value={email} onChange={e => setEmail(e.target.value)} required />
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

            <div className="flex flex-col gap-6">
              <LightInput icon={KeyRound} label="Verification Code" placeholder="Enter 6-digit code" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="off" required />
              <LightInput icon={Lock} label="New Password" type="password" placeholder="Create a new password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" required />
              <LightInput icon={Lock} label="Confirm Password" type="password" placeholder="Confirm your new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" required />

              <button onClick={verifyAndReset} disabled={loading || otp.length !== 6}
                className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
                {loading ? 'Resetting...' : 'Reset Password'} <ArrowRight size={16} />
              </button>

              <button onClick={() => { setError(''); sendOtp(); }} className="text-accent text-sm hover:underline text-center">
                Resend code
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
