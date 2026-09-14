import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Loader2, CheckCircle } from 'lucide-react';
import axios from 'axios';
import { useClientAuthStore } from './store';
import { fetchPortalMeta } from './api';

const BASE = import.meta.env.VITE_API_URL || '/api';

export default function PortalJoin() {
  const { token } = useParams<{ token: string }>();
  const [params] = useSearchParams();
  const inviteToken = params.get('invite') || '';
  const navigate = useNavigate();
  const { login } = useClientAuthStore();

  const [meta, setMeta] = useState<any>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (token) fetchPortalMeta(token).then(setMeta).catch(() => {});
  }, [token]);

  if (!inviteToken) {
    return (
      <div className="min-h-screen bg-[#0a0a14] flex items-center justify-center">
        <p className="text-white/50 text-sm">Invalid invite link. Please check your email.</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('Passwords do not match'); return; }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      const { data } = await axios.post(`${BASE}/client-auth/set-password`, { inviteToken, name, password });
      login(data.token, data.client);
      setDone(true);
      setTimeout(() => navigate(`/portal/${token}`), 1500);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Failed to set up access');
    } finally {
      setLoading(false);
    }
  };

  const projectName = meta?.project?.name;
  const logoUrl = meta?.project?.logoUrl;
  const inp = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-purple-500/50 placeholder:text-white/30 transition-colors';

  if (done) {
    return (
      <div className="min-h-screen bg-[#0a0a14] flex items-center justify-center">
        <div className="text-center">
          <CheckCircle size={40} className="text-green-400 mx-auto mb-4" />
          <p className="text-white font-semibold">Access set up! Redirecting...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a14] flex items-center justify-center p-4">
      <div className="w-full max-w-[380px]">
        <div className="text-center mb-8">
          {logoUrl ? (
            <img src={logoUrl} alt={projectName} className="h-12 mx-auto mb-4 object-contain" />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mx-auto mb-4">
              <span className="text-purple-300 text-xl font-bold">{projectName?.[0] || 'P'}</span>
            </div>
          )}
          <h1 className="text-white text-xl font-bold">Set up your access</h1>
          <p className="text-white/40 text-sm mt-1">
            {projectName ? `You've been invited to ${projectName}` : 'Welcome to your client portal'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="text-white/50 text-xs block mb-1.5">Your Name</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Jane Smith" className={inp} />
          </div>
          <div>
            <label className="text-white/50 text-xs block mb-1.5">Password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Min. 8 characters" className={inp} required />
          </div>
          <div>
            <label className="text-white/50 text-xs block mb-1.5">Confirm Password</label>
            <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Repeat password" className={inp} required />
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading || !password || !confirm}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : 'Set up access'}
          </button>
        </form>
      </div>
    </div>
  );
}
