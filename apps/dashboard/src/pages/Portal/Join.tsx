import { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Loader2, CheckCircle } from 'lucide-react';
import axios from 'axios';
import { useClientAuthStore } from './store';
import { fetchPortalMeta } from './api';

const BASE = import.meta.env.VITE_API_URL || '/api';
const inp = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent transition-colors placeholder:text-dim';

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
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <p className="text-white font-medium mb-1">Invalid invite link</p>
          <p className="text-muted text-sm">Please check your email for the correct link.</p>
        </div>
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

  if (done) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={28} className="text-green-400" />
          </div>
          <p className="text-white font-semibold text-lg">You're all set!</p>
          <p className="text-muted text-sm mt-1">Redirecting to your portal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-[400px]">

        {/* Project branding */}
        <div className="text-center mb-8">
          {logoUrl ? (
            <img src={logoUrl} alt={projectName} className="h-12 mx-auto mb-4 object-contain" />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mx-auto mb-4">
              <span className="text-accent text-xl font-bold">{projectName?.[0]?.toUpperCase() || 'P'}</span>
            </div>
          )}
          <h1 className="text-white text-xl font-bold">Set up your access</h1>
          <p className="text-muted text-sm mt-1">
            {projectName ? `You've been invited to ${projectName}` : 'Welcome to your client portal'}
          </p>
        </div>

        {/* Card */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-muted text-xs font-medium">Your Name</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Jane Smith"
                className={inp}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-muted text-xs font-medium">Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className={inp}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-muted text-xs font-medium">Confirm Password</label>
              <input
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="Repeat password"
                className={inp}
                required
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading || !password || !confirm}
              className="w-full bg-accent hover:bg-accent-dim disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 mt-1"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : 'Set up access'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
