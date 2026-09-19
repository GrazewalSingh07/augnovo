import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import axios from 'axios';
import { useClientAuthStore } from './store';
import { fetchPortalMeta } from './api';

const BASE = import.meta.env.VITE_API_URL || '/api';

const inp = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent transition-colors placeholder:text-dim';

export default function PortalLogin() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { login, token: existingToken } = useClientAuthStore();

  const [meta, setMeta] = useState<{ project: { name: string; logoUrl?: string } } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    if (existingToken) { navigate(`/portal/${token}`); return; }
    fetchPortalMeta(token).then(setMeta).catch(() => {});
  }, [token, existingToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await axios.post(`${BASE}/client-auth/login`, { email, password, portalToken: token });
      login(data.token, data.client);
      navigate(`/portal/${token}`);
    } catch (e: any) {
      setError(e.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const projectName = meta?.project?.name;
  const logoUrl = meta?.project?.logoUrl;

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
          <h1 className="text-white text-xl font-bold">
            {projectName ? `${projectName} Portal` : 'Client Portal'}
          </h1>
          <p className="text-muted text-sm mt-1">Sign in to view your project</p>
        </div>

        {/* Card */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-muted text-xs font-medium">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@company.com"
                className={inp}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-muted text-xs font-medium">Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inp}
                required
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-accent hover:bg-accent-dim disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 mt-1"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : 'Sign in'}
            </button>
          </form>
        </div>

        <p className="text-dim text-xs text-center mt-6">
          First time? Check your email for an invite link.
        </p>
      </div>
    </div>
  );
}
