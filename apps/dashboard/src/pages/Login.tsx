import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Lock, ArrowRight } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import { useLogin } from '@/hooks/useAuth';

type LoginForm = { email: string; password: string };

export default function Login() {
  const [form, setForm] = useState<LoginForm>({ email: '', password: '' });
  const [rememberMe, setRememberMe] = useState(false);
  const { login, loading, error } = useLogin();
  const set = (k: keyof LoginForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <AuthLayout>
      <div>
        <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Welcome</span> <span className="font-semibold">back</span></h1>
        <p className="text-gray-500 text-sm mb-8">Login to your account to continue</p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>
        )}

        <form onSubmit={e => { e.preventDefault(); login({ ...form, rememberMe }); }} className="flex flex-col gap-6">
          <LightInput icon={Mail} label="Email" type="email" placeholder="Enter your email" value={form.email} onChange={set('email')} maxLength={100} autoComplete="email" required />

          <div className="flex flex-col gap-2">
            <LightInput icon={Lock} label="Password" type="password" placeholder="Enter your password" value={form.password} onChange={set('password')} autoComplete="current-password" required />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <div
                  onClick={() => setRememberMe(v => !v)}
                  className={`w-4 h-4 rounded border-2 shrink-0 flex items-center justify-center transition-all ${rememberMe ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] border-accent' : 'bg-white border-gray-300'}`}
                >
                  {rememberMe && (
                    <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                      <path d="M1.5 4L3.5 6L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
                <span className="text-sm text-gray-500">Keep me signed in</span>
              </label>
              <Link to="/forgot-password" className="text-sm text-accent font-semibold hover:underline">
                Forgot password?
              </Link>
            </div>
          </div>

          <button type="submit" disabled={loading}
            className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>}
            Login <ArrowRight size={16} />
          </button>
        </form>

        <p className="text-center text-gray-500 text-sm mt-6">
          New to Augnovo?{' '}
          <Link to="/register" className="text-accent font-semibold hover:underline">Create Account</Link>
        </p>
        <p className="text-center text-gray-400 text-xs mt-4">
          <Link to="/terms" target="_blank" className="hover:underline">Terms of Service</Link>
          {' · '}
          <Link to="/privacy" target="_blank" className="hover:underline">Privacy Policy</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
