import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Mail, Lock, Phone, ArrowRight } from 'lucide-react';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import { useRegister } from '@/hooks/useAuth';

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
