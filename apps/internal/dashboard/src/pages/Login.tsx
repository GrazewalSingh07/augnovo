import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import api from '@/services/api';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const login = useAuth((s) => s.login);
  const nav = useNavigate();

  const handleCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/login', { username, password });
      setStep('otp');
    } catch {
      setError('Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/verify-otp', { username, otp });
      login(data.token, data.admin);
      nav('/');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Invalid OTP');
      if (err?.response?.data?.message?.includes('log in again')) {
        setStep('credentials');
        setOtp('');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen flex items-center justify-center bg-[#0a0a14]">
      {step === 'credentials' ? (
        <form onSubmit={handleCredentials} className="w-80 space-y-4">
          <h1 className="text-white text-xl font-bold text-center mb-6">Augnovo Internal</h1>
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <input maxLength={200}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            autoComplete="username"
            className="w-full bg-[#1a1a2e] border border-white/10 rounded-lg px-4 py-3 text-white text-sm outline-none focus:border-indigo-500"
          />
          <input maxLength={128}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="w-full bg-[#1a1a2e] border border-white/10 rounded-lg px-4 py-3 text-white text-sm outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg py-3 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {loading ? 'Sending OTP...' : 'Continue'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleOtp} className="w-80 space-y-4">
          <h1 className="text-white text-xl font-bold text-center mb-2">Augnovo Internal</h1>
          <p className="text-gray-400 text-sm text-center mb-6">OTP sent to admin email. Enter it below.</p>
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <input maxLength={200}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit OTP"
            inputMode="numeric"
            autoFocus
            className="w-full bg-[#1a1a2e] border border-white/10 rounded-lg px-4 py-3 text-white text-sm outline-none focus:border-indigo-500 tracking-widest text-center font-mono text-lg"
          />
          <button
            type="submit"
            disabled={loading || otp.length < 6}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg py-3 text-sm font-medium disabled:opacity-50 transition-colors"
          >
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
          <button
            type="button"
            onClick={() => { setStep('credentials'); setOtp(''); setError(''); }}
            className="w-full text-gray-500 text-xs hover:text-gray-300 transition-colors"
          >
            ← Back to login
          </button>
        </form>
      )}
    </div>
  );
}
