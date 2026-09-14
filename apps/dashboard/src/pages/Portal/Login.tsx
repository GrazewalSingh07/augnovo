import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import axios from 'axios';
import { useClientAuthStore } from './store';
import { fetchPortalMeta } from './api';

const BASE = import.meta.env.VITE_API_URL || '/api';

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
    // If already logged in, go to portal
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

  const inp = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-purple-500/50 placeholder:text-white/30 transition-colors';

  return (
    <div className="min-h-screen bg-[#0a0a14] flex items-center justify-center p-4">
      <div className="w-full max-w-[380px]">
        {/* Branding */}
        <div className="text-center mb-8">
          {logoUrl ? (
            <img src={logoUrl} alt={projectName} className="h-12 mx-auto mb-4 object-contain" />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mx-auto mb-4">
              <span className="text-purple-300 text-xl font-bold">{projectName?.[0] || 'P'}</span>
            </div>
          )}
          <h1 className="text-white text-xl font-bold">{projectName ? `${projectName} Portal` : 'Client Portal'}</h1>
          <p className="text-white/40 text-sm mt-1">Sign in to view your project</p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="text-white/50 text-xs block mb-1.5">Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" className={inp} required />
          </div>
          <div>
            <label className="text-white/50 text-xs block mb-1.5">Password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" className={inp} required />
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : 'Sign in'}
          </button>
        </form>

        <p className="text-white/20 text-xs text-center mt-8">
          First time? Check your email for an invite link to set up access.
        </p>
      </div>
    </div>
  );
}
