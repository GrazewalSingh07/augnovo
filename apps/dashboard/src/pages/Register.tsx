import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Mail, Lock, ArrowRight } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import { useRegister } from '@/hooks/useAuth';
import type { RegisterPayload } from '@/types/auth';

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

const AppleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
  </svg>
);

function LightInput({ icon: Icon, label, ...props }: {
  icon: React.ElementType;
  label: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const [showPass, setShowPass] = useState(false);
  const isPassword = props.type === 'password';
  const resolvedType = isPassword ? (showPass ? 'text' : 'password') : props.type;

  const hasValue = typeof props.value === 'string' && props.value.length > 0;
  const filled = hasValue;

  return (
    <div className="flex flex-col gap-2">
      <label className="text-[14px] font-normal text-gray-900">{label}</label>
      <div className="relative flex items-center">
        <Icon size={16} className={`absolute left-4 pointer-events-none z-10 ${filled ? 'text-gray-400' : 'text-gray-400'}`} />
        <input
          {...props}
          type={resolvedType}
          className={`w-full rounded-full text-sm outline-none transition-all py-3.5 pl-11 ${isPassword ? 'pr-11' : 'pr-4'} ${
            filled
              ? 'bg-[#151835] border border-[#252952] text-white placeholder:text-gray-400'
              : 'bg-white border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-accent'
          }`}
        />
        {isPassword && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPass(s => !s)}
            className={`absolute right-4 transition-colors ${filled ? 'text-gray-400 hover:text-gray-300' : 'text-gray-400 hover:text-gray-600'}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {showPass ? (
                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
              ) : (
                <>
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

export default function Register() {
  const [form, setForm] = useState<RegisterPayload>({ name: '', email: '', password: '' });
  const [agreed, setAgreed] = useState(false);
  const { register, loading, error } = useRegister();
  const set = (k: keyof RegisterPayload) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <AuthLayout>
      <div>
        <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Create</span> <span className="font-semibold">your account</span></h1>
        <p className="text-gray-500 text-sm mb-8">Get started with secure candidate verification</p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">
            {error}
          </div>
        )}

        <form onSubmit={e => { e.preventDefault(); if (agreed) register(form); }} className="flex flex-col gap-6">
          <LightInput icon={User} label="Full Name" placeholder="Enter your full name" value={form.name} onChange={set('name')} required />
          <LightInput icon={Mail} label="Work Email" type="email" placeholder="name@company.com" value={form.email} onChange={set('email')} required />
          <LightInput icon={Lock} label="Password" type="password" placeholder="Create a strong password" value={form.password} onChange={set('password')} required />

          {/* Terms checkbox */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              onClick={() => setAgreed(a => !a)}
              className={[
                'w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all',
                agreed
                  ? 'bg-accent border-accent'
                  : 'bg-white border-gray-300',
              ].join(' ')}
            >
              {agreed && (
                <svg width="10" height="10" viewBox="0 0 8 8" fill="none">
                  <path d="M1.5 4L3.5 6L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <span className="text-sm text-gray-600">
              I agree to the{' '}
              <a href="#" className="text-accent font-medium hover:underline">Terms & Conditions</a>
              {' '}and{' '}
              <a href="#" className="text-accent font-medium hover:underline">Privacy Policy</a>
            </span>
          </label>

          <button
            type="submit"
            disabled={!agreed || loading}
            className="w-full py-3.5 rounded-xl text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            ) : null}
            Create Account <ArrowRight size={16} />
          </button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3 my-6">
          <div className="flex-1 h-px bg-gray-200" />
          <span className="text-gray-400 text-xs">OR</span>
          <div className="flex-1 h-px bg-gray-200" />
        </div>

        {/* Social buttons — side by side */}
        <div className="grid grid-cols-2 gap-3">
          <button className="flex items-center justify-center gap-2 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors">
            <GoogleIcon /> Sign in with Google
          </button>
          <button className="flex items-center justify-center gap-2 py-3 rounded-xl border border-gray-200 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors">
            <AppleIcon /> Sign in with Apple
          </button>
        </div>

        <p className="text-center text-gray-500 text-sm mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-accent font-semibold hover:underline">Login</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
