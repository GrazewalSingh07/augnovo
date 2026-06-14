import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Mail, Lock, ArrowRight } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useRegister } from '@/hooks/useAuth';
import type { RegisterPayload } from '@/types/auth';

const GoogleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" className="shrink-0">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

const AppleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
  </svg>
);

export default function Register() {
  const [form, setForm] = useState<RegisterPayload>({ name: '', email: '', password: '' });
  const [agreed, setAgreed] = useState(false);
  const { register, loading, error } = useRegister();
  const set = (k: keyof RegisterPayload) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <AuthLayout>
      <div>
        <h1 className="text-2xl font-bold text-white mb-1">Create your account</h1>
        <p className="text-muted text-sm mb-7">Get started with secure candidate verification</p>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-5">
            {error}
          </div>
        )}

        <form onSubmit={e => { e.preventDefault(); if (agreed) register(form); }} className="flex flex-col gap-4">
          <Input icon={User}  placeholder="Enter your full name"       value={form.name}     onChange={set('name')}     required />
          <Input icon={Mail}  type="email" placeholder="name@company.com" value={form.email}    onChange={set('email')}    required />
          <Input icon={Lock}  type="password" placeholder="Create a strong password" value={form.password} onChange={set('password')} required />

          {/* Terms checkbox */}
          <label className="flex items-start gap-3 cursor-pointer select-none">
            <div
              onClick={() => setAgreed(a => !a)}
              className={[
                'w-4 h-4 rounded-full border shrink-0 mt-0.5 flex items-center justify-center transition-all',
                agreed
                  ? 'bg-accent border-accent'
                  : 'bg-input-bg border-input-border',
              ].join(' ')}
            >
              {agreed && (
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                  <path d="M1.5 4L3.5 6L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <span className="text-xs text-muted leading-relaxed">
              I agree to the{' '}
              <a href="#" className="text-accent hover:underline">Terms & Conditions</a>
              {' '}and{' '}
              <a href="#" className="text-accent hover:underline">Privacy Policy</a>
            </span>
          </label>

          <Button type="submit" loading={loading} disabled={!agreed} size="lg" className="w-full mt-1">
            Create Account <ArrowRight size={15} />
          </Button>
        </form>

        {/* Divider */}
        <div className="flex items-center gap-3 my-5">
          <div className="flex-1 h-px bg-border" />
          <span className="text-dim text-xs">OR</span>
          <div className="flex-1 h-px bg-border" />
        </div>

        {/* Social buttons */}
        <div className="flex flex-col gap-3">
          <Button variant="outline" size="lg" className="w-full">
            <GoogleIcon /> Sign in with Google
          </Button>
          <Button variant="outline" size="lg" className="w-full">
            <AppleIcon /> Sign in with Apple
          </Button>
        </div>

        <p className="text-center text-muted text-xs mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-accent font-medium hover:underline">Login</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
