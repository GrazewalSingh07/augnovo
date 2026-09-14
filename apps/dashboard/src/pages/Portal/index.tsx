import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bot, MessageSquare, Users, BarChart3, AlertCircle, LogOut } from 'lucide-react';
import { useClientAuthStore } from './store';
import { fetchPortalMeta, fetchPortalAnalytics, fetchPortalSessions, fetchPortalLeads, fetchPortalIssues } from './api';
import PortalIssues from './components/PortalIssues';

const TABS = [
  { key: 'overview', label: 'Overview', icon: BarChart3 },
  { key: 'conversations', label: 'Conversations', icon: MessageSquare },
  { key: 'leads', label: 'Leads', icon: Users },
  { key: 'issues', label: 'Issues', icon: AlertCircle },
];

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-xl p-5">
      <p className="text-white/50 text-xs uppercase tracking-wider mb-1">{label}</p>
      <p className="text-white text-2xl font-bold">{value}</p>
    </div>
  );
}

export default function PortalDashboard() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { token: clientToken, client, logout } = useClientAuthStore();
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    if (!clientToken) navigate(`/portal/${token}/login`);
  }, [clientToken, token]);

  const { data: meta } = useQuery({
    queryKey: ['portal-meta', token],
    queryFn: () => fetchPortalMeta(token!),
    enabled: !!token,
  });

  const { data: analytics } = useQuery({
    queryKey: ['portal-analytics', token],
    queryFn: () => fetchPortalAnalytics(token!),
    enabled: !!token && tab === 'overview',
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ['portal-sessions', token],
    queryFn: () => fetchPortalSessions(token!),
    enabled: !!token && tab === 'conversations',
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['portal-leads', token],
    queryFn: () => fetchPortalLeads(token!),
    enabled: !!token && tab === 'leads',
  });

  const project = meta?.project;
  const bots = meta?.bots || [];
  const logoUrl = project?.logoUrl;

  const handleLogout = () => { logout(); navigate(`/portal/${token}/login`); };

  return (
    <div className="min-h-screen bg-[#0a0a14] text-white">
      {/* Header */}
      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            <img src={logoUrl} alt={project?.name} className="h-8 object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-purple-600/30 flex items-center justify-center">
              <span className="text-purple-300 text-sm font-bold">{project?.name?.[0] || 'P'}</span>
            </div>
          )}
          <div>
            <p className="text-white font-semibold text-sm">{project?.name || 'Client Portal'}</p>
            {project?.clientName && <p className="text-white/40 text-xs">{project.clientName}</p>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-white/40 text-xs">{client?.name || client?.email}</span>
          <button onClick={handleLogout} className="flex items-center gap-1.5 text-white/40 hover:text-white text-xs transition-colors">
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </header>

      {/* Tab nav */}
      <div className="border-b border-white/10 px-6">
        <div className="flex gap-6">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors ${
                tab === key ? 'border-purple-500 text-white' : 'border-transparent text-white/40 hover:text-white/70'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-8">

        {/* Overview tab */}
        {tab === 'overview' && (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              <StatCard label="Total Sessions" value={analytics?.totals?.sessions ?? '—'} />
              <StatCard label="Total Messages" value={analytics?.totals?.requests ?? '—'} />
              <StatCard label="Leads Captured" value={analytics?.totals?.leads ?? '—'} />
              <StatCard label="Active Bots" value={bots.length} />
            </div>

            <h2 className="text-white font-semibold mb-4">Your Bots</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bots.map((b: any) => (
                <div key={b._id} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-purple-600/20 flex items-center justify-center shrink-0">
                    <Bot size={16} className="text-purple-400" />
                  </div>
                  <div>
                    <p className="text-white text-sm font-medium">{b.name}</p>
                    {b.description && <p className="text-white/40 text-xs mt-0.5">{b.description}</p>}
                  </div>
                  <div className={`ml-auto text-[10px] px-2 py-0.5 rounded-full ${b.isActive ? 'bg-green-500/20 text-green-400' : 'bg-white/10 text-white/40'}`}>
                    {b.isActive ? 'Active' : 'Inactive'}
                  </div>
                </div>
              ))}
              {bots.length === 0 && <p className="text-white/40 text-sm">No bots yet.</p>}
            </div>

            {analytics?.perBot?.length > 0 && (
              <>
                <h2 className="text-white font-semibold mt-8 mb-4">Usage by Bot</h2>
                <div className="bg-white/5 border border-white/10 rounded-xl overflow-hidden">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-white/10 text-white/40 text-xs uppercase">
                        <th className="text-left px-5 py-3">Bot</th>
                        <th className="text-left px-5 py-3">Sessions</th>
                        <th className="text-left px-5 py-3">Messages</th>
                        <th className="text-left px-5 py-3">Leads</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.perBot.map((b: any) => (
                        <tr key={b.botId} className="border-b border-white/5">
                          <td className="px-5 py-3 text-white text-sm">{b.botName}</td>
                          <td className="px-5 py-3 text-white/60 text-sm">{b.sessions}</td>
                          <td className="px-5 py-3 text-white/60 text-sm">{b.requests}</td>
                          <td className="px-5 py-3 text-white/60 text-sm">{b.leads}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Conversations tab */}
        {tab === 'conversations' && (
          <div className="bg-white/5 border border-white/10 rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10 text-white/40 text-xs uppercase">
                  <th className="text-left px-5 py-3">Bot</th>
                  <th className="text-left px-5 py-3">Summary</th>
                  <th className="text-left px-5 py-3">Messages</th>
                  <th className="text-left px-5 py-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {sessions.length === 0 ? (
                  <tr><td colSpan={4} className="px-5 py-10 text-center text-white/30 text-sm">No conversations yet</td></tr>
                ) : sessions.map((s: any) => (
                  <tr key={s._id} className="border-b border-white/5">
                    <td className="px-5 py-3 text-white text-sm">{s.botName}</td>
                    <td className="px-5 py-3 text-white/60 text-sm max-w-[240px] truncate">{s.summary || '—'}</td>
                    <td className="px-5 py-3 text-white/60 text-sm">{s.messageCount}</td>
                    <td className="px-5 py-3 text-white/40 text-xs">{new Date(s.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Leads tab */}
        {tab === 'leads' && (
          <div className="bg-white/5 border border-white/10 rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10 text-white/40 text-xs uppercase">
                  <th className="text-left px-5 py-3">Bot</th>
                  <th className="text-left px-5 py-3">Fields</th>
                  <th className="text-left px-5 py-3">Date</th>
                </tr>
              </thead>
              <tbody>
                {leads.length === 0 ? (
                  <tr><td colSpan={3} className="px-5 py-10 text-center text-white/30 text-sm">No leads yet</td></tr>
                ) : leads.map((l: any) => (
                  <tr key={l._id} className="border-b border-white/5">
                    <td className="px-5 py-3 text-white text-sm">{l.botName}</td>
                    <td className="px-5 py-3 text-white/60 text-sm">
                      {Object.entries(l.fields || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—'}
                    </td>
                    <td className="px-5 py-3 text-white/40 text-xs">{new Date(l.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Issues tab */}
        {tab === 'issues' && token && <PortalIssues portalToken={token} />}
      </div>
    </div>
  );
}
