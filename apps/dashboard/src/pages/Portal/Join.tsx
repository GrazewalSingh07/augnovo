import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { CheckCircle, User as UserIcon, Lock, ArrowRight } from 'lucide-react';
import axios from 'axios';
import AuthLayout from '@/components/auth/AuthLayout';
import LightInput from '@/components/auth/LightInput';
import PortalLeftPanel from './components/PortalLeftPanel';
import { useClientAuthStore } from './store';
import { usePortalToken } from './host';

const BASE = import.meta.env.VITE_API_URL || '/api';

const GradientButton = ({ loading, children, onClick, type = 'submit' }: {
  loading: boolean; children: React.ReactNode; onClick?: () => void; type?: 'submit' | 'button';
}) => (
  <button type={type} onClick={onClick} disabled={loading}
    className="w-full py-3.5 rounded-full text-white font-semibold text-sm bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
    {loading && <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>}
    {children}
  </button>
);

export default function PortalJoin() {
  const { to } = usePortalToken();
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') || '';
  const navigate = useNavigate();
  const { login } = useClientAuthStore();

  const [info, setInfo] = useState<{ email: string; name: string; linked: boolean; projectName: string; logoUrl?: string | null } | null>(null);
  const [infoError, setInfoError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  // Set when the address already has a portal login — we show a sign-in link
  // instead of letting them retry a password they can't set.
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!inviteToken) return;
    axios.get(`${BASE}/client-auth/invite-info`, { params: { token: inviteToken } })
      .then((r) => { setInfo(r.data); if (r.data.name) setName(r.data.name); })
      .catch((e) => setInfoError(e.response?.data?.message || 'Invalid or expired invite link'));
  }, [inviteToken]);

  const finish = (data: any) => {
    login(data.token, data.client);
    setDone(true);
    setTimeout(() => navigate(to()), 1200);
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setAlreadyRegistered(false);
    if (password !== confirm) { setError('Passwords do not match'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      const { data } = await axios.post(`${BASE}/client-auth/set-password`, { inviteToken, name, password });
      finish(data);
    } catch (e: any) {
      if (e.response?.status === 409 && e.response?.data?.code === 'ALREADY_REGISTERED') {
        setAlreadyRegistered(true);
        setError(e.response?.data?.message || 'This email already has portal access.');
      } else {
        setError(e.response?.data?.message || 'Failed to set up access');
      }
    } finally { setLoading(false); }
  };

  const handleAcceptLinked = async () => {
    setError(''); setLoading(true);
    try {
      const { data } = await axios.post(`${BASE}/client-auth/accept-linked`, { inviteToken });
      finish(data);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to accept the invite');
    } finally { setLoading(false); }
  };

  const body = () => {
    if (!inviteToken || infoError) {
      return (
        <>
          <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Invalid</span> <span className="font-semibold">invite</span></h1>
          <p className="text-gray-500 text-sm">{infoError || 'Please check your email for the correct link.'}</p>
        </>
      );
    }

    if (done) {
      return (
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-green-50 border border-green-200 flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={28} className="text-green-500" />
          </div>
          <p className="text-gray-900 font-semibold text-lg">You're all set!</p>
          <p className="text-gray-500 text-sm mt-1">Redirecting to your portal…</p>
        </div>
      );
    }

    if (info?.linked) {
      // Existing Augnovo member — no second password, account gets linked
      return (
        <>
          <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Welcome</span> <span className="font-semibold">back</span></h1>
          <p className="text-gray-500 text-sm mb-8">
            You've been invited to the <span className="font-semibold text-gray-700">{info.projectName || 'client'}</span> portal.
            This email already has an Augnovo account, so no new password is needed — your accounts will be linked.
          </p>

          <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mb-6 text-sm text-gray-700">
            Continuing as <span className="font-semibold">{info.email}</span>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">
              {error}
              {alreadyRegistered && (
                <> <button type="button" onClick={() => navigate(to('/login'))} className="font-semibold underline hover:text-red-700">Sign in instead</button></>
              )}
            </div>
          )}

          <GradientButton type="button" loading={loading} onClick={handleAcceptLinked}>
            Open the portal <ArrowRight size={16} />
          </GradientButton>

          <p className="text-center text-gray-400 text-xs mt-6">
            Next time, sign in to the portal with your Augnovo password.
          </p>
        </>
      );
    }

    return (
      <>
        <h1 className="text-[30px] text-gray-900 mb-1"><span className="font-light">Set up</span> <span className="font-semibold">your access</span></h1>
        <p className="text-gray-500 text-sm mb-8">
          {info?.projectName ? <>You've been invited to the <span className="font-semibold text-gray-700">{info.projectName}</span> portal.</> : 'Welcome to your client portal.'}
          {' '}Choose a password to finish setting up.
        </p>

        {error && <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl mb-5">{error}</div>}

        <form onSubmit={handleSetPassword} className="flex flex-col gap-6">
          <LightInput icon={UserIcon} label="Your name" placeholder="Jane Smith" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          <LightInput icon={Lock} label="Password" type="password" placeholder="Min. 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          <LightInput icon={Lock} label="Confirm password" type="password" placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
          <GradientButton loading={loading}>Set up access <ArrowRight size={16} /></GradientButton>
        </form>
      </>
    );
  };

  return (
    <AuthLayout left={<PortalLeftPanel projectName={info?.projectName} logoUrl={info?.logoUrl} />}>
      {body()}
    </AuthLayout>
  );
}
