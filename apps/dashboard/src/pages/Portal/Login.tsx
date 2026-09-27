import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Lock, KeyRound, ArrowRight, ArrowLeft } from 'lucide-react';
import axios from 'axios';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import PortalLeftPanel from './components/PortalLeftPanel';
import { useClientAuthStore } from './store';
import { fetchPortalMeta } from './api';
import { usePortalToken } from './host';

const BASE = import.meta.env.VITE_API_URL || '/api';

const GradientButton = ({ loading, children }: { loading: boolean; children: React.ReactNode }) => (
  <button type="submit" disabled={loading}
    className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
    {loading && <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>}
    {children}
  </button>
);

type Mode = 'login' | 'forgot' | 'reset';

export default function PortalLogin() {
  const { token, to } = usePortalToken();
  const navigate = useNavigate();
  const { login, token: existingToken } = useClientAuthStore();

  const [meta, setMeta] = useState<{ project: { name: string; logoUrl?: string } } | null>(null);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    if (existingToken) { navigate(to()); return; }
    fetchPortalMeta(token).then(setMeta).catch(() => {});
  }, [token, existingToken]);

  const projectName = meta?.project?.name;

  const run = async (fn: () => Promise<void>) => {
    setError(''); setNotice(''); setLoading(true);
    try { await fn(); } catch (e: any) {
      setError(e.response?.data?.message || 'Something went wrong — please try again');
    } finally { setLoading(false); }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { data } = await axios.post(`${BASE}/client-auth/login`, { email, password, portalToken: token });
      login(data.token, data.client);
      navigate(to());
    });
  };

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { data } = await axios.post(`${BASE}/client-auth/forgot-password`, { email });
      setNotice(data.message || 'If an account exists, a reset code has been sent.');
      setMode('reset');
    });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirm) { setError('Passwords do not match'); return; }
    run(async () => {
      await axios.post(`${BASE}/client-auth/reset-password`, { email, code, newPassword });
      setMode('login');
      setPassword('');
      setNotice('Password reset — log in with your new password.');
    });
  };

  return (
    <AuthLayout left={<PortalLeftPanel projectName={projectName} logoUrl={meta?.project?.logoUrl} />}>
      <div>
        {mode === 'login' && (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Client</span> <span className="font-semibold">Portal</span></h1>
            <p className="text-gray-500 text-sm mb-8">
              {projectName ? <>Sign in to view the <span className="font-semibold text-gray-700">{projectName}</span> portal</> : 'Sign in to view your project portal'}
            </p>

            {notice && <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-xl mb-5">{notice}</div>}
            {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

            <form onSubmit={handleLogin} className="flex flex-col gap-6">
              <LightInput icon={Mail} label="Email" type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              <div className="flex flex-col gap-2">
                <LightInput icon={Lock} label="Password" type="password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
                <div className="flex justify-end">
                  <button type="button" onClick={() => { setMode('forgot'); setError(''); setNotice(''); }} className="text-sm text-accent font-semibold hover:underline">
                    Forgot password?
                  </button>
                </div>
              </div>
              <GradientButton loading={loading}>Login <ArrowRight size={16} /></GradientButton>
            </form>

            <p className="text-center text-gray-400 text-xs mt-6">
              Have an Augnovo account with this email? You can sign in with your Augnovo password.
            </p>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Forgot</span> <span className="font-semibold">password</span></h1>
            <p className="text-gray-500 text-sm mb-8">Enter your email and we'll send you a reset code.</p>

            {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

            <form onSubmit={handleForgot} className="flex flex-col gap-6">
              <LightInput icon={Mail} label="Email" type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              <GradientButton loading={loading}>Send reset code <ArrowRight size={16} /></GradientButton>
            </form>

            <button onClick={() => { setMode('login'); setError(''); }} className="mt-6 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1.5 mx-auto">
              <ArrowLeft size={14} /> Back to login
            </button>
          </>
        )}

        {mode === 'reset' && (
          <>
            <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Reset</span> <span className="font-semibold">password</span></h1>
            <p className="text-gray-500 text-sm mb-2">Enter the 6-digit code we emailed to <span className="font-semibold text-gray-700">{email}</span> and choose a new password.</p>
            <p className="text-gray-400 text-xs mb-8">No code after a minute? Check spam — and if you normally sign in to this portal with your Augnovo account password, reset that at <a href="https://app.augnovo.com/forgot-password" target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">app.augnovo.com</a> instead.</p>

            {notice && <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-xl mb-5">{notice}</div>}
            {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

            <form onSubmit={handleReset} className="flex flex-col gap-6">
              <LightInput icon={KeyRound} label="Reset code" inputMode="numeric" placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} required />
              <LightInput icon={Lock} label="New password" type="password" placeholder="Min. 8 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
              <LightInput icon={Lock} label="Confirm new password" type="password" placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
              <GradientButton loading={loading}>Reset password <ArrowRight size={16} /></GradientButton>
            </form>

            <button onClick={() => { setMode('login'); setError(''); }} className="mt-6 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1.5 mx-auto">
              <ArrowLeft size={14} /> Back to login
            </button>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
