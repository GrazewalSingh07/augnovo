import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bot as BotIcon, MessageSquare, Users, AlertCircle, LogOut, FolderKanban,
  ArrowLeft, BookOpen, FileText, X, Smartphone,
  Loader2, Mail,
} from 'lucide-react';
import { useClientAuthStore } from './store';
import {
  fetchPortalMeta, fetchPortalAnalytics, fetchPortalUsage,
  fetchPortalBotSessions, fetchPortalBotMessages, fetchPortalBotLeads, fetchPortalBotDocuments,
  fetchPortalBotAppUsers,
} from './api';
import PortalIssues from './components/PortalIssues';
import { usePortalToken } from './host';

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

const fmtCredits = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n));

const fmtBytes = (n?: number) => {
  if (!n) return '—';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
};

const thCell = 'text-left px-5 py-3 text-muted text-xs font-medium uppercase tracking-wider';
const tdCell = 'px-5 py-3.5 text-sm border-b border-border';

// Same nav-item styling as the main dashboard sidebar
const navCls = (active: boolean) =>
  `flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors w-full ${
    active ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'text-muted hover:text-white hover:bg-white/5'
  }`;

// ── Transcript modal ─────────────────────────────────────────────────────────

function TranscriptModal({ token, botId, session, onClose }: {
  token: string; botId: string; session: any; onClose: () => void;
}) {
  const { data: messages = [], isLoading } = useQuery({
    queryKey: ['portal-transcript', token, botId, session.sessionId],
    queryFn: () => fetchPortalBotMessages(token, botId, session.sessionId),
  });

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-card border border-border rounded-2xl w-full max-w-[560px] max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h3 className="text-white text-sm font-semibold">Conversation</h3>
            <p className="text-muted text-xs mt-0.5">
              {new Date(session.createdAt).toLocaleString()} · {session.messageCount} messages
            </p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-white"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {isLoading ? (
            <p className="text-muted text-sm text-center py-8">Loading transcript…</p>
          ) : messages.length === 0 ? (
            <p className="text-muted text-sm text-center py-8">No messages recorded for this conversation.</p>
          ) : messages.map((m: any) => (
            <div key={m._id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                m.role === 'user' ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white rounded-br-md' : 'bg-surface border border-border text-gray-200 rounded-bl-md'
              }`}>
                {m.content}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Bot detail (conversations / leads / knowledge) ───────────────────────────

function BotDetail({ token, bot, onBack, botUsage, usage }: {
  token: string; bot: any; onBack: () => void;
  botUsage?: { credits: number; requests: number } | null;
  usage?: any;
}) {
  const isPwa = bot.deploymentMode === 'pwa';
  const BOT_TABS = [
    { key: 'conversations', label: 'Conversations', icon: MessageSquare },
    { key: 'leads',         label: 'Leads',         icon: Users },
    { key: 'knowledge',     label: 'Knowledge Base', icon: BookOpen },
    ...(isPwa ? [{ key: 'app-users', label: 'App Users', icon: Smartphone }] : []),
  ];

  const [tab, setTab] = useState('conversations');
  const [openSession, setOpenSession] = useState<any>(null);
  const settings = bot.settings || {};

  const { data: sessions = [] } = useQuery({
    queryKey: ['portal-bot-sessions', token, bot._id],
    queryFn: () => fetchPortalBotSessions(token, bot._id),
    enabled: tab === 'conversations',
  });
  const { data: leads = [] } = useQuery({
    queryKey: ['portal-bot-leads', token, bot._id],
    queryFn: () => fetchPortalBotLeads(token, bot._id),
    enabled: tab === 'leads',
  });
  const { data: documents = [] } = useQuery({
    queryKey: ['portal-bot-docs', token, bot._id],
    queryFn: () => fetchPortalBotDocuments(token, bot._id),
    enabled: tab === 'knowledge',
  });
  const { data: appUsers = [] } = useQuery({
    queryKey: ['portal-bot-app-users', token, bot._id],
    queryFn: () => fetchPortalBotAppUsers(token, bot._id),
    enabled: isPwa && tab === 'app-users',
  });

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-5 transition-colors">
        <ArrowLeft size={14} /> All bots
      </button>

      <div className="flex items-center gap-3 mb-6">
        <div className="w-11 h-11 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
          <BotIcon size={20} className="text-accent" />
        </div>
        <div>
          <h1 className="text-white text-xl font-bold">{bot.name}</h1>
          {bot.description && <p className="text-muted text-xs mt-0.5">{bot.description}</p>}
        </div>
        <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full shrink-0 ${
          bot.isActive ? 'bg-green-500/15 text-green-400' : 'bg-border text-muted'
        }`}>
          {bot.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>

      {/* Chatbot settings + consumption at a glance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4 mb-6 md:mb-8">
        <div className="bg-card border border-border rounded-xl p-4 md:p-5">
          <p className="text-muted text-[10px] uppercase tracking-wider mb-3">Chatbot settings</p>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted text-xs">Display name</span>
              <span className="text-white font-medium">{settings.botName || bot.name}</span>
            </div>
            {settings.primaryColor && (
              <div className="flex items-center justify-between">
                <span className="text-muted text-xs">Primary color</span>
                <span className="flex items-center gap-2 text-white text-xs font-mono">
                  <span className="w-4 h-4 rounded-full border border-border inline-block" style={{ backgroundColor: settings.primaryColor }} />
                  {settings.primaryColor}
                </span>
              </div>
            )}
            {settings.backgroundColor && (
              <div className="flex items-center justify-between">
                <span className="text-muted text-xs">Background</span>
                <span className="flex items-center gap-2 text-white text-xs font-mono">
                  <span className="w-4 h-4 rounded-full border border-border inline-block" style={{ backgroundColor: settings.backgroundColor }} />
                  {settings.backgroundColor}
                </span>
              </div>
            )}
            {settings.welcomeMessage && (
              <div>
                <span className="text-muted text-xs block mb-1">Welcome message</span>
                <span className="text-white text-xs italic">“{settings.welcomeMessage}”</span>
              </div>
            )}
          </div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 md:p-5">
          <p className="text-muted text-[10px] uppercase tracking-wider mb-3">AI credits · this month</p>
          <p className="text-white text-2xl font-bold">{fmtCredits(botUsage?.credits || 0)}</p>
          <p className="text-muted text-xs mt-0.5">used by this bot ({botUsage?.requests || 0} requests)</p>
          {usage?.percentUsed != null ? (
            <>
              <div className="mt-3 h-1.5 rounded-full bg-border overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]" style={{ width: `${Math.max(usage.percentUsed, 2)}%` }} />
              </div>
              <p className="text-dim text-[11px] mt-1.5">{usage.percentUsed}% of this project's monthly allowance consumed</p>
            </>
          ) : (
            <p className="text-dim text-[11px] mt-3">No monthly allowance set for this project</p>
          )}
        </div>
      </div>

      <div className="flex gap-1 border-b border-border mb-6">
        {BOT_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              tab === key ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'conversations' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full min-w-[520px]">
            <thead className="border-b border-border">
              <tr>
                <th className={thCell}>Summary</th>
                <th className={thCell}>Messages</th>
                <th className={thCell}>Outcome</th>
                <th className={thCell}>Date</th>
              </tr>
            </thead>
            <tbody>
              {sessions.length === 0
                ? <EmptyRow cols={4} message="No conversations yet" />
                : sessions.map((s: any) => (
                <tr
                  key={s._id}
                  onClick={() => setOpenSession(s)}
                  className="last:border-b-0 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <td className={`${tdCell} text-white max-w-[280px] truncate`}>{s.summary || 'Conversation'}</td>
                  <td className={`${tdCell} text-muted`}>{s.messageCount}</td>
                  <td className={`${tdCell} text-muted capitalize`}>{s.outcome?.replace('_', ' ') || '—'}</td>
                  <td className={`${tdCell} text-dim whitespace-nowrap`}>{new Date(s.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'leads' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full min-w-[480px]">
            <thead className="border-b border-border">
              <tr>
                <th className={thCell}>Contact details</th>
                <th className={thCell}>Date</th>
              </tr>
            </thead>
            <tbody>
              {leads.length === 0
                ? <EmptyRow cols={2} message="No leads captured yet" />
                : leads.map((l: any) => (
                <tr key={l._id} className="last:border-b-0">
                  <td className={`${tdCell} text-white`}>
                    {Object.entries(l.fields || {}).map(([k, v]) => (
                      <span key={k} className="inline-block mr-3">
                        <span className="text-muted text-xs capitalize">{k}: </span>{String(v)}
                      </span>
                    ))}
                  </td>
                  <td className={`${tdCell} text-dim whitespace-nowrap`}>{new Date(l.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'knowledge' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full min-w-[480px]">
            <thead className="border-b border-border">
              <tr>
                <th className={thCell}>Document</th>
                <th className={thCell}>Size</th>
                <th className={thCell}>Status</th>
                <th className={thCell}>Added</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0
                ? <EmptyRow cols={4} message="No knowledge sources yet" />
                : documents.map((d: any) => (
                <tr key={d._id} className="last:border-b-0">
                  <td className={`${tdCell} text-white`}>
                    <span className="flex items-center gap-2">
                      <FileText size={14} className="text-muted shrink-0" />
                      <span className="truncate max-w-[280px]">{d.docTitle || d.originalName}</span>
                    </span>
                  </td>
                  <td className={`${tdCell} text-muted`}>{fmtBytes(d.size)}</td>
                  <td className={tdCell}>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                      d.status === 'ready' ? 'bg-green-500/15 text-green-400'
                      : d.status === 'failed' ? 'bg-red-500/15 text-red-400'
                      : 'bg-yellow-500/15 text-yellow-400'
                    }`}>
                      {d.status}
                    </span>
                  </td>
                  <td className={`${tdCell} text-dim whitespace-nowrap`}>{new Date(d.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'app-users' && (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full min-w-[480px]">
            <thead className="border-b border-border">
              <tr>
                <th className={thCell}>Email</th>
                <th className={thCell}>Device</th>
                <th className={thCell}>Session Expires</th>
                <th className={thCell}>First Login</th>
              </tr>
            </thead>
            <tbody>
              {appUsers.length === 0
                ? <EmptyRow cols={4} message="No app users logged in yet" />
                : appUsers.map((u: any) => (
                <tr key={u._id} className="last:border-b-0">
                  <td className={`${tdCell} text-white font-medium`}>{u.email}</td>
                  <td className={`${tdCell} text-muted`}>{u.deviceLabel || '—'}</td>
                  <td className={`${tdCell} text-dim whitespace-nowrap`}>
                    {new Date(u.expiresAt) > new Date()
                      ? new Date(u.expiresAt).toLocaleDateString()
                      : <span className="text-red-400 text-xs">Expired</span>}
                  </td>
                  <td className={`${tdCell} text-dim whitespace-nowrap`}>{new Date(u.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openSession && (
        <TranscriptModal token={token} botId={bot._id} session={openSession} onClose={() => setOpenSession(null)} />
      )}
    </div>
  );
}

// ── Portal shell (dashboard-style: sidebar + content) ────────────────────────

export default function PortalDashboard() {
  const { token, to } = usePortalToken();
  const navigate = useNavigate();
  const { token: clientToken, client, logout } = useClientAuthStore();
  const [nav, setNav] = useState<'project' | 'issues'>('project');
  const [selectedBot, setSelectedBot] = useState<any>(null);

  useEffect(() => {
    if (!clientToken) navigate(to('/login'));
  }, [clientToken, token]);

  const { data: meta, isLoading: metaLoading, isError: metaError, refetch: refetchMeta } = useQuery({
    queryKey: ['portal-meta', token],
    queryFn: () => fetchPortalMeta(token!),
    enabled: !!token,
  });

  // requiresLogin with a client token means this account has no access to
  // THIS portal's project — clear the session and send them to log in with
  // the right account instead of rendering an empty shell.
  useEffect(() => {
    if (meta?.requiresLogin && clientToken) {
      logout();
      navigate(to('/login'));
    }
  }, [meta?.requiresLogin, clientToken]);

  const { data: analytics } = useQuery({
    queryKey: ['portal-analytics', token],
    queryFn: () => fetchPortalAnalytics(token!),
    enabled: !!token && nav === 'project' && !selectedBot,
  });

  const { data: usage } = useQuery({
    queryKey: ['portal-usage', token],
    queryFn: () => fetchPortalUsage(token!),
    enabled: !!token && nav === 'project',
  });
  const usageByBot = Object.fromEntries((usage?.perBot || []).map((b: any) => [String(b.botId), b]));

  const project = meta?.project;
  const bots = meta?.bots || [];
  const logoUrl = project?.logoUrl;
  const contact: { name?: string; email?: string } = meta?.contact || {};
  const contactHref = contact.email ? `mailto:${contact.email}?subject=${encodeURIComponent(`${project?.name || 'Portal'} — question`)}` : '';

  const handleLogout = () => { logout(); navigate(to('/login')); };
  const goProject = () => { setNav('project'); setSelectedBot(null); };

  const analyticsByBot = Object.fromEntries((analytics?.perBot || []).map((b: any) => [b.botId, b]));

  if (metaLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <Loader2 size={28} className="text-accent animate-spin" />
      </div>
    );
  }
  if (metaError) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center px-6">
        <div className="text-center max-w-sm">
          <p className="text-white font-medium mb-1">Couldn't load your portal</p>
          <p className="text-muted text-sm mb-5">Please check your connection and try again. If it keeps happening, contact whoever shared this portal with you.</p>
          <button onClick={() => refetchMeta()} className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white text-sm font-medium hover:opacity-90">Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-surface text-white">

      {/* Sidebar — same structure as the main dashboard */}
      <aside className="hidden md:flex w-[220px] flex-shrink-0 flex-col p-3 gap-2 bg-surface border-r border-border">
        <div className="flex items-center gap-2.5 px-2 py-2">
          {logoUrl ? (
            <img src={logoUrl} alt={project?.name} className="h-7 object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
              <span className="text-accent text-sm font-bold">{project?.name?.[0]?.toUpperCase() || 'P'}</span>
            </div>
          )}
          <div className="min-w-0">
            <p className="text-white font-semibold text-sm truncate leading-tight">{project?.name || 'Client Portal'}</p>
            {project?.clientName && <p className="text-muted text-[11px] truncate">{project.clientName}</p>}
          </div>
        </div>

        <nav className="flex-1 flex flex-col gap-0.5 mt-2">
          <button onClick={goProject} className={navCls(nav === 'project')}>
            <FolderKanban size={16} /> Project
          </button>
          <button onClick={() => { setNav('issues'); setSelectedBot(null); }} className={navCls(nav === 'issues')}>
            <AlertCircle size={16} /> Issues
          </button>
        </nav>

        {contact.email && (
          <a href={contactHref} className="rounded-xl border border-border bg-card p-3 block hover:border-accent/50 transition-colors">
            <p className="text-dim text-[10px] uppercase tracking-wider mb-0.5">Need help?</p>
            <p className="text-white text-xs font-medium truncate">{contact.name || 'Contact your provider'}</p>
            <p className="text-accent text-[11px] truncate">{contact.email}</p>
          </a>
        )}

        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-white text-xs font-medium truncate">{client?.name || 'Client'}</p>
          <p className="text-muted text-[11px] truncate mb-2">{client?.email}</p>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-muted hover:text-white text-xs transition-colors"
          >
            <LogOut size={12} /> Sign out
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Top bar (mobile shows nav here) */}
        <header className="h-[58px] flex items-center justify-between px-4 md:px-6 border-b border-border bg-surface/50 shrink-0">
          <div className="flex items-center gap-2 md:hidden min-w-0">
            {logoUrl ? (
              <img src={logoUrl} alt={project?.name} className="h-6 object-contain shrink-0" />
            ) : (
              <span className="w-7 h-7 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center text-accent text-xs font-bold shrink-0">{project?.name?.[0]?.toUpperCase() || 'P'}</span>
            )}
            <span className="text-white text-sm font-semibold truncate max-w-[110px]">{project?.name}</span>
            <span className="w-px h-5 bg-border mx-1" />
            <button onClick={goProject} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${nav === 'project' ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'text-muted'}`}>
              Project
            </button>
            <button onClick={() => { setNav('issues'); setSelectedBot(null); }} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${nav === 'issues' ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'text-muted'}`}>
              Issues
            </button>
          </div>
          <p className="hidden md:block text-muted text-sm">
            {nav === 'issues' ? 'Issues' : selectedBot ? selectedBot.name : 'Project overview'}
          </p>
          <div className="flex items-center gap-3">
            <span className="text-muted text-xs hidden sm:block">{client?.name || client?.email}</span>
            {contact.email && <a href={contactHref} className="md:hidden text-muted hover:text-white" aria-label="Contact your provider" title={contact.email}><Mail size={15} /></a>}
            <button onClick={handleLogout} className="md:hidden text-muted hover:text-white" aria-label="Sign out" title="Sign out"><LogOut size={15} /></button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-main-bg">
          <div className="px-4 md:px-8 py-6 md:py-8 max-w-6xl mx-auto w-full">

            {/* Project view: overview + bots grid */}
            {nav === 'project' && !selectedBot && (
              <div>
                <div className="mb-6">
                  <h1 className="text-white text-xl font-bold">Project overview</h1>
                  <p className="text-muted text-sm mt-0.5">Activity and consumption across {project?.name || 'your project'}</p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-4 md:mb-5">
                  <StatCard label="Total Sessions" value={analytics?.totals?.sessions ?? '—'} />
                  <StatCard label="Total Messages" value={analytics?.totals?.requests ?? '—'} />
                  <StatCard label="Leads Captured" value={analytics?.totals?.leads ?? '—'} />
                  <StatCard label="Active Bots"    value={bots.length} />
                </div>

                {/* AI credit consumption — percentage of the monthly allowance */}
                <div className="bg-card border border-border rounded-xl p-5 md:p-6 mb-8 md:mb-10">
                  <div className="flex items-center justify-between gap-4 mb-1">
                    <p className="text-muted text-xs font-medium uppercase tracking-wider">AI credits consumed this month</p>
                    <p className="text-white text-sm font-semibold shrink-0">
                      {usage?.percentUsed != null
                        ? `${usage.percentUsed}%`
                        : usage ? `${fmtCredits(usage.creditsUsed || 0)} credits` : '—'}
                    </p>
                  </div>
                  {usage?.percentUsed != null ? (
                    <>
                      <div className="mt-3 h-2 rounded-full bg-border overflow-hidden">
                        <div
                          className={`h-full rounded-full ${usage.percentUsed >= 90 ? 'bg-red-400' : usage.percentUsed >= 70 ? 'bg-yellow-400' : 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]'}`}
                          style={{ width: `${Math.max(usage.percentUsed, 2)}%` }}
                        />
                      </div>
                      <p className="text-dim text-[11px] mt-2">
                        {fmtCredits(usage.creditsUsed || 0)} of {fmtCredits(usage.creditsLimit || 0)} credits used this month. Every AI answer uses credits; when they run out the assistants pause until more are added.
                      </p>
                      {usage.percentUsed >= 90 && contact.email && (
                        <a href={contactHref} className={`mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${usage.percentUsed >= 100 ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20' : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-200 hover:bg-yellow-500/20'}`}>
                          <Mail size={12} />
                          {usage.percentUsed >= 100 ? `Assistants are paused — contact ${contact.name || 'your provider'} to add credits` : `Running low — contact ${contact.name || 'your provider'} to add credits`}
                        </a>
                      )}
                    </>
                  ) : (
                    <p className="text-dim text-[11px] mt-1">No monthly allowance has been set for this project yet.</p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 mb-4">
                  <h2 className="text-white font-semibold">Bots</h2>
                  {bots.length > 0 && (
                    <span className="text-muted text-xs bg-card border border-border rounded-full px-2 py-0.5">{bots.length}</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
                  {bots.length === 0 ? (
                    <div className="col-span-full bg-card border border-border border-dashed rounded-xl py-12 text-center">
                      <BotIcon size={22} className="text-muted mx-auto mb-2" />
                      <p className="text-muted text-sm">No bots in this project yet.</p>
                    </div>
                  ) : bots.map((b: any) => {
                    const a = analyticsByBot[b._id];
                    return (
                      <button
                        key={b._id}
                        onClick={() => setSelectedBot(b)}
                        className="bg-card border border-border hover:border-accent/40 rounded-xl p-4 md:p-5 text-left transition-colors group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
                            <BotIcon size={16} className="text-accent" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-white text-sm font-medium truncate group-hover:text-accent-text transition-colors">{b.name}</p>
                            {b.description && <p className="text-muted text-xs mt-0.5 truncate">{b.description}</p>}
                          </div>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full shrink-0 ${
                            b.isActive ? 'bg-green-500/15 text-green-400' : 'bg-border text-muted'
                          }`}>
                            {b.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        {a && (
                          <div className="flex gap-4 mt-4 pt-3.5 border-t border-border-soft text-xs text-muted">
                            <span><span className="text-white font-medium">{a.sessions}</span> sessions</span>
                            <span><span className="text-white font-medium">{a.requests}</span> messages</span>
                            <span><span className="text-white font-medium">{a.leads}</span> leads</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bot drill-down */}
            {nav === 'project' && selectedBot && token && (
              <BotDetail
                token={token}
                bot={selectedBot}
                onBack={() => setSelectedBot(null)}
                botUsage={usageByBot[String(selectedBot._id)] || null}
                usage={usage}
              />
            )}

            {/* Issues */}
            {nav === 'issues' && token && (
              <PortalIssues portalToken={token} bots={bots} projectName={project?.name} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
