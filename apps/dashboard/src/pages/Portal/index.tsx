import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bot, MessageSquare, Users, BarChart3, AlertCircle, LogOut } from 'lucide-react';
import { useClientAuthStore } from './store';
import { fetchPortalMeta, fetchPortalAnalytics, fetchPortalSessions, fetchPortalLeads } from './api';
import PortalIssues from './components/PortalIssues';

const TABS = [
  { key: 'overview',       label: 'Overview',       icon: BarChart3 },
  { key: 'conversations',  label: 'Conversations',  icon: MessageSquare },
  { key: 'leads',          label: 'Leads',          icon: Users },
  { key: 'issues',         label: 'Issues',         icon: AlertCircle },
];

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5">
      <p className="text-muted text-xs font-medium uppercase tracking-wider mb-1">{label}</p>
      <p className="text-white text-2xl font-bold">{value}</p>
    </div>
  );
}

function EmptyRow({ cols, message }: { cols: number; message: string }) {
  return (
    <tr>
      <td colSpan={cols} className="px-5 py-12 text-center text-muted text-sm">{message}</td>
    </tr>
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

  const thCell = 'text-left px-5 py-3 text-muted text-xs font-medium uppercase tracking-wider';
  const tdCell = 'px-5 py-3.5 text-sm border-b border-border';

  return (
    <div className="min-h-screen bg-surface text-white flex flex-col">

      {/* Header */}
      <header className="bg-card border-b border-border px-6 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {logoUrl ? (
            <img src={logoUrl} alt={project?.name} className="h-8 object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
              <span className="text-accent text-sm font-bold">{project?.name?.[0]?.toUpperCase() || 'P'}</span>
            </div>
          )}
          <div>
            <p className="text-white font-semibold text-sm leading-tight">{project?.name || 'Client Portal'}</p>
            {project?.clientName && <p className="text-muted text-xs">{project.clientName}</p>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-muted text-xs hidden sm:block">{client?.name || client?.email}</span>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-muted hover:text-white text-xs transition-colors"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </header>

      {/* Tab nav */}
      <div className="bg-card border-b border-border px-6 shrink-0">
        <div className="flex gap-1">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-3.5 text-sm font-medium border-b-2 transition-colors ${
                tab === key
                  ? 'border-accent text-white'
                  : 'border-transparent text-muted hover:text-white'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 max-w-5xl w-full mx-auto px-6 py-8">

        {/* Overview */}
        {tab === 'overview' && (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              <StatCard label="Total Sessions"  value={analytics?.totals?.sessions ?? '—'} />
              <StatCard label="Total Messages"  value={analytics?.totals?.requests ?? '—'} />
              <StatCard label="Leads Captured"  value={analytics?.totals?.leads ?? '—'} />
              <StatCard label="Active Bots"     value={bots.length} />
            </div>

            <h2 className="text-white font-semibold mb-4">Your Bots</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-8">
              {bots.length === 0 ? (
                <p className="text-muted text-sm">No bots yet.</p>
              ) : bots.map((b: any) => (
                <div key={b._id} className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
                    <Bot size={16} className="text-accent" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-white text-sm font-medium truncate">{b.name}</p>
                    {b.description && <p className="text-muted text-xs mt-0.5 truncate">{b.description}</p>}
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${
                    b.isActive ? 'bg-green-500/15 text-green-400' : 'bg-border text-muted'
                  }`}>
                    {b.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              ))}
            </div>

            {analytics?.perBot?.length > 0 && (
              <>
                <h2 className="text-white font-semibold mb-4">Usage by Bot</h2>
                <div className="bg-card border border-border rounded-xl overflow-hidden">
                  <table className="w-full">
                    <thead className="border-b border-border">
                      <tr>
                        <th className={thCell}>Bot</th>
                        <th className={thCell}>Sessions</th>
                        <th className={thCell}>Messages</th>
                        <th className={thCell}>Leads</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.perBot.map((b: any) => (
                        <tr key={b.botId} className="last:border-b-0">
                          <td className={`${tdCell} text-white font-medium`}>{b.botName}</td>
                          <td className={`${tdCell} text-muted`}>{b.sessions}</td>
                          <td className={`${tdCell} text-muted`}>{b.requests}</td>
                          <td className={`${tdCell} text-muted`}>{b.leads}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* Conversations */}
        {tab === 'conversations' && (
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full">
              <thead className="border-b border-border">
                <tr>
                  <th className={thCell}>Bot</th>
                  <th className={thCell}>Summary</th>
                  <th className={thCell}>Messages</th>
                  <th className={thCell}>Date</th>
                </tr>
              </thead>
              <tbody>
                {sessions.length === 0
                  ? <EmptyRow cols={4} message="No conversations yet" />
                  : sessions.map((s: any) => (
                  <tr key={s._id} className="last:border-b-0">
                    <td className={`${tdCell} text-white font-medium`}>{s.botName}</td>
                    <td className={`${tdCell} text-muted max-w-[240px] truncate`}>{s.summary || '—'}</td>
                    <td className={`${tdCell} text-muted`}>{s.messageCount}</td>
                    <td className={`${tdCell} text-dim`}>{new Date(s.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Leads */}
        {tab === 'leads' && (
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full">
              <thead className="border-b border-border">
                <tr>
                  <th className={thCell}>Bot</th>
                  <th className={thCell}>Fields</th>
                  <th className={thCell}>Date</th>
                </tr>
              </thead>
              <tbody>
                {leads.length === 0
                  ? <EmptyRow cols={3} message="No leads yet" />
                  : leads.map((l: any) => (
                  <tr key={l._id} className="last:border-b-0">
                    <td className={`${tdCell} text-white font-medium`}>{l.botName}</td>
                    <td className={`${tdCell} text-muted`}>
                      {Object.entries(l.fields || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—'}
                    </td>
                    <td className={`${tdCell} text-dim`}>{new Date(l.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Issues */}
        {tab === 'issues' && token && (
          <PortalIssues portalToken={token} bots={bots} projectName={project?.name} />
        )}
      </div>
    </div>
  );
}
