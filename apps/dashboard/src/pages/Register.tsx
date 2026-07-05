import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Mail, Lock, Phone, ArrowRight } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import { useRegister } from '@/hooks/useAuth';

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
        <input
          {...props}
          type={resolvedType}
          className={`w-full rounded-full text-sm outline-none transition-all py-3.5 pl-11 ${isPassword ? 'pr-11' : 'pr-4'} ${
            hasValue
              ? 'bg-[#151835] border border-[#252952] text-white placeholder:text-gray-400'
              : 'bg-white border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-accent'
          }`}
        />
        {isPassword && (
          <button type="button" tabIndex={-1} onClick={() => setShowPass(s => !s)}
            className={`absolute right-4 transition-colors ${hasValue ? 'text-gray-400 hover:text-gray-300' : 'text-gray-400 hover:text-gray-600'}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              {showPass ? (
                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
              ) : (
                <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>
              )}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [agreed, setAgreed] = useState(false);
  const { register, loading, error } = useRegister();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <AuthLayout>
      <div>
        <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Create</span> <span className="font-semibold">your account</span></h1>
        <p className="text-gray-500 text-sm mb-8">Get started with your AI chatbot platform</p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>
        )}

        <form onSubmit={e => { e.preventDefault(); if (agreed) register(form); }} className="flex flex-col gap-5">
          <LightInput icon={User} label="Full Name" placeholder="Enter your full name" value={form.name} onChange={set('name')} required />
          <LightInput icon={Mail} label="Email" type="email" placeholder="name@company.com" value={form.email} onChange={set('email')} required />
          <LightInput icon={Phone} label="Phone Number" type="tel" placeholder="+91 98765 43210" value={form.phone}
            onChange={e => setForm(f => ({ ...f, phone: e.target.value.replace(/[^\d+\-\s()]/g, '') }))}
            pattern="[\d\s+\-()]{8,15}" title="Enter a valid phone number" required />
          <LightInput icon={Lock} label="Password" type="password" placeholder="Create a strong password" value={form.password} onChange={set('password')} required />

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div onClick={() => setAgreed(a => !a)}
              className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all ${agreed ? 'bg-accent border-accent' : 'bg-white border-gray-300'}`}>
              {agreed && <svg width="10" height="10" viewBox="0 0 8 8" fill="none"><path d="M1.5 4L3.5 6L6.5 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </div>
            <span className="text-sm text-gray-600">
              I agree to the <a href="#" className="text-accent font-medium hover:underline">Terms & Conditions</a> and <a href="#" className="text-accent font-medium hover:underline">Privacy Policy</a>
            </span>
          </label>

          <button type="submit" disabled={!agreed || loading}
            className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
            {loading && <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>}
            Create Account <ArrowRight size={16} />
          </button>
        </form>

        <p className="text-center text-gray-500 text-sm mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-accent font-semibold hover:underline">Login</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
