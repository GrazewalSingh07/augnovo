import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bot as BotIcon, MessageSquare, MessagesSquare, Users, AlertCircle, LogOut,
  ArrowLeft, BookOpen, FileText, Smartphone, Loader2, Mail, LayoutDashboard,
  Menu, X, ChevronRight, Zap, Palette, LifeBuoy,
} from 'lucide-react';
import { useClientAuthStore } from './store';
import {
  fetchPortalMeta, fetchPortalAnalytics, fetchPortalUsage,
  fetchPortalBotSessions, fetchPortalBotMessages, fetchPortalBotLeads, fetchPortalBotDocuments,
  fetchPortalBotAppUsers,
} from './api';
import PortalIssues from './components/PortalIssues';
import {
  GRADIENT, GRADIENT_BR, GRADIENT_SHADOW, SURFACE, SURFACE_HOVER, LABEL,
  Card, Hairline, GradientIcon, Monogram, PageHeader, SectionTitle, KpiTile, StatusPill, Pill,
  SegmentedTabs, TableShell, TH, TD, EmptyRow, EmptyState, PortalModal,
  BTN_PRIMARY, BTN_SECONDARY, fmtDate, fmtDateTime,
} from './components/ui';
import { usePortalToken } from './host';

const fmtCredits = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n));

const fmtBytes = (n?: number) => {
  if (!n) return '—';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
};

const fmtNum = (n: number | undefined | null) => (n == null ? '—' : Number(n).toLocaleString());

const initials = (name?: string, email?: string) => {
  const src = (name || email || 'C').trim();
  return src.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
};

type View = { kind: 'overview' } | { kind: 'bot'; bot: any } | { kind: 'issues' };

// ── Credit usage card (shared by overview + bot detail) ─────────────────────

function usageTone(pct: number) {
  if (pct >= 100) return { label: 'Paused', pill: 'red' as const, bar: 'bg-red-400' };
  if (pct >= 90)  return { label: 'Running low', pill: 'red' as const, bar: 'bg-red-400' };
  if (pct >= 70)  return { label: 'Watch usage', pill: 'yellow' as const, bar: 'bg-yellow-400' };
  return { label: 'Healthy', pill: 'green' as const, bar: GRADIENT };
}

function CreditsCard({ usage, contact, contactHref }: { usage?: any; contact: { name?: string; email?: string }; contactHref: string }) {
  const pct: number | null = usage?.percentUsed ?? null;
  const tone = pct != null ? usageTone(pct) : null;

  return (
    <Card className="p-5 md:p-6">
      <div className="flex flex-col md:flex-row md:items-start gap-5 md:gap-8">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 mb-3">
            <GradientIcon icon={Zap} size="sm" />
            <p className={LABEL}>AI credits · this month</p>
            {tone && <Pill tone={tone.pill} className="ml-auto md:ml-2">{tone.label}</Pill>}
          </div>

          {pct != null ? (
            <>
              <div className="flex items-baseline gap-2">
                <p className="text-white text-3xl font-bold leading-none tabular-nums">{pct}%</p>
                <p className="text-silver text-sm">of the monthly allowance used</p>
              </div>
              <div className="mt-4 h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div className={`h-full rounded-full ${tone!.bar} transition-all duration-500`} style={{ width: `${Math.min(Math.max(pct, 2), 100)}%` }} />
              </div>
              <div className="flex items-center justify-between mt-2 text-xs">
                <span className="text-silver tabular-nums">{fmtCredits(usage.creditsUsed || 0)} used</span>
                <span className="text-steel tabular-nums">{fmtCredits(usage.creditsLimit || 0)} allowance</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-2">
                <p className="text-white text-3xl font-bold leading-none tabular-nums">{usage ? fmtCredits(usage.creditsUsed || 0) : '—'}</p>
                <p className="text-silver text-sm">credits used</p>
              </div>
              <p className="text-steel text-xs mt-3">No monthly allowance has been set for this project yet.</p>
            </>
          )}
        </div>

        <div className="md:w-[260px] shrink-0 rounded-xl border border-white/[0.06] bg-black/15 p-4">
          <p className="text-silver text-xs leading-relaxed">
            Every AI answer uses credits. When they run out, the assistants pause until more are added.
          </p>
          {pct != null && pct >= 90 && contact.email ? (
            <a
              href={contactHref}
              className={`mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${
                pct >= 100 ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20' : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-200 hover:bg-yellow-500/20'
              }`}
            >
              <Mail size={12} />
              {pct >= 100 ? `Paused — contact ${contact.name || 'your provider'} to add credits` : `Contact ${contact.name || 'your provider'} to add credits`}
            </a>
          ) : contact.email ? (
            <a href={contactHref} className="mt-3 flex items-start gap-1.5 text-xs text-accent-text hover:text-white transition-colors">
              <Mail size={12} className="shrink-0 mt-0.5" /> <span>Need more credits? Contact {contact.name || 'your provider'}</span>
            </a>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

// ── Transcript modal ─────────────────────────────────────────────────────────

function TranscriptModal({ token, botId, botName, session, onClose }: {
  token: string; botId: string; botName: string; session: any; onClose: () => void;
}) {
  const { data: messagesData, isLoading } = useQuery({
    queryKey: ['portal-transcript', token, botId, session.sessionId],
    queryFn: () => fetchPortalBotMessages(token, botId, session.sessionId),
  });
  const messages: any[] = Array.isArray(messagesData) ? messagesData : [];

  return (
    <PortalModal
      open
      onClose={onClose}
      size="lg"
      title={session.summary || 'Conversation'}
      subtitle={`${fmtDateTime(session.createdAt)} · ${session.messageCount} messages${session.outcome ? ` · ${String(session.outcome).replace('_', ' ')}` : ''}`}
    >
      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-silver text-sm gap-2">
          <Loader2 size={16} className="animate-spin text-accent" /> Loading transcript…
        </div>
      ) : messages.length === 0 ? (
        <p className="text-silver text-sm text-center py-10">No messages recorded for this conversation.</p>
      ) : (
        <div className="space-y-3">
          {messages.map((m: any) => {
            const isUser = m.role === 'user';
            return (
              <div key={m._id} className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <div className={`w-6 h-6 rounded-md ${GRADIENT_BR} flex items-center justify-center shrink-0 mb-0.5`} title={botName}>
                    <BotIcon size={12} className="text-white" />
                  </div>
                )}
                <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                  isUser ? `${GRADIENT} text-white rounded-br-md` : 'bg-white/[0.04] border border-white/[0.08] text-gray-200 rounded-bl-md'
                }`}>
                  {m.content}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PortalModal>
  );
}

// ── Bot detail (conversations / leads / knowledge / app users) ───────────────

type BotTab = 'conversations' | 'leads' | 'knowledge' | 'app-users';

function BotDetail({ token, bot, onBack, botUsage, usage }: {
  token: string; bot: any; onBack: () => void;
  botUsage?: { credits: number; requests: number } | null;
  usage?: any;
}) {
  const isPwa = bot.deploymentMode === 'pwa';
  const BOT_TABS: { key: BotTab; label: string; icon: any }[] = [
    { key: 'conversations', label: 'Conversations', icon: MessageSquare },
    { key: 'leads',         label: 'Leads',          icon: Users },
    { key: 'knowledge',     label: 'Knowledge base', icon: BookOpen },
    ...(isPwa ? [{ key: 'app-users' as BotTab, label: 'App users', icon: Smartphone }] : []),
  ];

  const [tab, setTab] = useState<BotTab>('conversations');
  const [openSession, setOpenSession] = useState<any>(null);
  const settings = bot.settings || {};

  // Switching bots from the sidebar keeps this component mounted — reset the tab.
  useEffect(() => { setTab('conversations'); setOpenSession(null); }, [bot._id]);

  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: ['portal-bot-sessions', token, bot._id],
    queryFn: () => fetchPortalBotSessions(token, bot._id),
    enabled: tab === 'conversations',
  });
  const { data: leadsData, isLoading: leadsLoading } = useQuery({
    queryKey: ['portal-bot-leads', token, bot._id],
    queryFn: () => fetchPortalBotLeads(token, bot._id),
    enabled: tab === 'leads',
  });
  const { data: documentsData, isLoading: docsLoading } = useQuery({
    queryKey: ['portal-bot-docs', token, bot._id],
    queryFn: () => fetchPortalBotDocuments(token, bot._id),
    enabled: tab === 'knowledge',
  });
  const { data: appUsersData, isLoading: appUsersLoading } = useQuery({
    queryKey: ['portal-bot-app-users', token, bot._id],
    queryFn: () => fetchPortalBotAppUsers(token, bot._id),
    enabled: isPwa && tab === 'app-users',
  });
  // Every list endpoint returns a plain array; guard so an object body
  // (error payload, proxy page) can't make .length/.map throw mid-render.
  const asList = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const sessions = asList(sessionsData), leads = asList(leadsData), documents = asList(documentsData), appUsers = asList(appUsersData);

  const loadingRow = (cols: number) => (
    <tr>
      <td colSpan={cols} className="px-5 py-12 text-center">
        <Loader2 size={18} className="animate-spin text-accent mx-auto" />
      </td>
    </tr>
  );

  const pct: number | null = usage?.percentUsed ?? null;

  return (
    <div>
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-silver hover:text-white text-sm mb-5 transition-colors group">
        <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" /> Back to overview
      </button>

      {/* Identity */}
      <div className="flex items-start gap-4 mb-6">
        <GradientIcon icon={BotIcon} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-white text-xl md:text-2xl font-bold tracking-tight truncate">{bot.name}</h1>
            <StatusPill active={!!bot.isActive} />
          </div>
          {bot.description && <p className="text-silver text-sm mt-1">{bot.description}</p>}
        </div>
      </div>

      {/* Settings + consumption */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4 mb-6 md:mb-8">
        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2.5 mb-4">
            <GradientIcon icon={Palette} size="sm" />
            <p className={LABEL}>Chatbot settings</p>
          </div>
          <dl className="divide-y divide-white/[0.06] text-sm">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-silver text-xs">Display name</dt>
              <dd className="text-white font-medium truncate">{settings.botName || bot.name}</dd>
            </div>
            {settings.primaryColor && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-silver text-xs">Primary colour</dt>
                <dd className="flex items-center gap-2 text-white text-xs font-mono">
                  <span className="w-4 h-4 rounded-full border border-white/20 inline-block" style={{ backgroundColor: settings.primaryColor }} />
                  {settings.primaryColor}
                </dd>
              </div>
            )}
            {settings.backgroundColor && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-silver text-xs">Background</dt>
                <dd className="flex items-center gap-2 text-white text-xs font-mono">
                  <span className="w-4 h-4 rounded-full border border-white/20 inline-block" style={{ backgroundColor: settings.backgroundColor }} />
                  {settings.backgroundColor}
                </dd>
              </div>
            )}
            {settings.welcomeMessage && (
              <div className="py-2.5">
                <dt className="text-silver text-xs mb-1.5">Welcome message</dt>
                <dd className="text-white/90 text-sm italic rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2">
                  “{settings.welcomeMessage}”
                </dd>
              </div>
            )}
          </dl>
        </Card>

        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2.5 mb-4">
            <GradientIcon icon={Zap} size="sm" />
            <p className={LABEL}>AI credits · this month</p>
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-white text-3xl font-bold leading-none tabular-nums">{fmtCredits(botUsage?.credits || 0)}</p>
            <p className="text-silver text-sm">credits used by this bot</p>
          </div>
          <p className="text-steel text-xs mt-2 tabular-nums">{fmtNum(botUsage?.requests || 0)} requests</p>
          {pct != null ? (
            <>
              <div className="mt-4 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div className={`h-full rounded-full ${usageTone(pct).bar}`} style={{ width: `${Math.min(Math.max(pct, 2), 100)}%` }} />
              </div>
              <p className="text-steel text-[11px] mt-2">{pct}% of the project's monthly allowance consumed across all bots</p>
            </>
          ) : (
            <p className="text-steel text-[11px] mt-4">No monthly allowance set for this project</p>
          )}
        </Card>
      </div>

      <div className="mb-5">
        <SegmentedTabs tabs={BOT_TABS} active={tab} onChange={setTab} />
      </div>

      {tab === 'conversations' && (
        <TableShell minWidth={560}>
          <thead className="bg-white/[0.02] border-b border-white/[0.06]">
            <tr>
              <th className={TH}>Summary</th>
              <th className={TH}>Messages</th>
              <th className={TH}>Outcome</th>
              <th className={TH}>Date</th>
              <th className={`${TH} w-10`} aria-label="Open" />
            </tr>
          </thead>
          <tbody>
            {sessionsLoading ? loadingRow(5)
              : sessions.length === 0
                ? <EmptyRow cols={5} icon={MessageSquare} title="No conversations yet" hint="Conversations appear here as soon as visitors start chatting." />
                : sessions.map((s: any) => (
              <tr
                key={s._id}
                onClick={() => setOpenSession(s)}
                className="group last:[&>td]:border-b-0 cursor-pointer hover:bg-white/[0.03] transition-colors"
              >
                <td className={`${TD} text-white font-medium max-w-[320px] truncate`}>{s.summary || 'Conversation'}</td>
                <td className={`${TD} text-silver tabular-nums`}>{fmtNum(s.messageCount)}</td>
                <td className={`${TD} text-silver capitalize`}>{s.outcome?.replace('_', ' ') || '—'}</td>
                <td className={`${TD} text-steel whitespace-nowrap tabular-nums`}>{fmtDate(s.createdAt)}</td>
                <td className={`${TD} text-steel`}><ChevronRight size={14} className="group-hover:text-white group-hover:translate-x-0.5 transition-all" /></td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {tab === 'leads' && (
        <TableShell minWidth={480}>
          <thead className="bg-white/[0.02] border-b border-white/[0.06]">
            <tr>
              <th className={TH}>Contact details</th>
              <th className={TH}>Date</th>
            </tr>
          </thead>
          <tbody>
            {leadsLoading ? loadingRow(2)
              : leads.length === 0
                ? <EmptyRow cols={2} icon={Users} title="No leads captured yet" hint="Contact details submitted through the chatbot will be listed here." />
                : leads.map((l: any) => (
              <tr key={l._id} className="last:[&>td]:border-b-0 hover:bg-white/[0.02] transition-colors">
                <td className={`${TD} text-white`}>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {Object.entries(l.fields || {}).map(([k, v]) => (
                      <span key={k} className="inline-flex items-baseline gap-1.5">
                        <span className="text-steel text-[11px] uppercase tracking-wider">{k}</span>
                        <span className="text-sm">{String(v)}</span>
                      </span>
                    ))}
                  </div>
                </td>
                <td className={`${TD} text-steel whitespace-nowrap tabular-nums`}>{fmtDate(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {tab === 'knowledge' && (
        <TableShell minWidth={520}>
          <thead className="bg-white/[0.02] border-b border-white/[0.06]">
            <tr>
              <th className={TH}>Document</th>
              <th className={TH}>Size</th>
              <th className={TH}>Status</th>
              <th className={TH}>Added</th>
            </tr>
          </thead>
          <tbody>
            {docsLoading ? loadingRow(4)
              : documents.length === 0
                ? <EmptyRow cols={4} icon={BookOpen} title="No knowledge sources yet" hint="Documents your assistant has been trained on will appear here." />
                : documents.map((d: any) => (
              <tr key={d._id} className="last:[&>td]:border-b-0 hover:bg-white/[0.02] transition-colors">
                <td className={`${TD} text-white`}>
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-md bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
                      <FileText size={13} className="text-silver" />
                    </span>
                    <span className="truncate max-w-[300px] font-medium">{d.docTitle || d.originalName}</span>
                  </span>
                </td>
                <td className={`${TD} text-silver tabular-nums`}>{fmtBytes(d.size)}</td>
                <td className={TD}>
                  <Pill tone={d.status === 'ready' ? 'green' : d.status === 'failed' ? 'red' : 'yellow'}>{d.status}</Pill>
                </td>
                <td className={`${TD} text-steel whitespace-nowrap tabular-nums`}>{fmtDate(d.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {tab === 'app-users' && (
        <TableShell minWidth={520}>
          <thead className="bg-white/[0.02] border-b border-white/[0.06]">
            <tr>
              <th className={TH}>Email</th>
              <th className={TH}>Device</th>
              <th className={TH}>Session expires</th>
              <th className={TH}>First login</th>
            </tr>
          </thead>
          <tbody>
            {appUsersLoading ? loadingRow(4)
              : appUsers.length === 0
                ? <EmptyRow cols={4} icon={Smartphone} title="No app users logged in yet" />
                : appUsers.map((u: any) => (
              <tr key={u._id} className="last:[&>td]:border-b-0 hover:bg-white/[0.02] transition-colors">
                <td className={`${TD} text-white font-medium`}>{u.email}</td>
                <td className={`${TD} text-silver`}>{u.deviceLabel || '—'}</td>
                <td className={`${TD} text-steel whitespace-nowrap tabular-nums`}>
                  {new Date(u.expiresAt) > new Date()
                    ? fmtDate(u.expiresAt)
                    : <Pill tone="red">Expired</Pill>}
                </td>
                <td className={`${TD} text-steel whitespace-nowrap tabular-nums`}>{fmtDate(u.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {openSession && (
        <TranscriptModal token={token} botId={bot._id} botName={bot.name} session={openSession} onClose={() => setOpenSession(null)} />
      )}
    </div>
  );
}

// ── Sidebar ──────────────────────────────────────────────────────────────────

const navItem = (active: boolean) =>
  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors w-full text-left ${
    active ? `${GRADIENT} text-white ${GRADIENT_SHADOW}` : 'text-silver hover:text-white hover:bg-white/5'
  }`;

const botNavItem = (active: boolean) =>
  `flex items-center gap-2.5 pl-3 pr-2.5 py-2 rounded-lg text-[13px] min-w-0 w-full text-left transition-colors ${
    active ? 'bg-white/[0.08] text-white' : 'text-silver hover:text-white hover:bg-white/5'
  }`;

function SidebarContent({ project, bots, view, setView, contact, contactHref, client, onLogout, onClose }: {
  project: any; bots: any[]; view: View; setView: (v: View) => void;
  contact: { name?: string; email?: string }; contactHref: string;
  client: any; onLogout: () => void; onClose?: () => void;
}) {
  const logoUrl = project?.logoUrl;
  return (
    <>
      {/* Project identity */}
      <div className="flex items-center gap-3 px-2 py-2.5">
        {logoUrl ? (
          <img src={logoUrl} alt={project?.name} className="h-8 max-w-[120px] object-contain" />
        ) : (
          <Monogram name={project?.name} className="w-9 h-9 text-sm" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-white font-semibold text-sm truncate leading-tight">{project?.name || 'Client Portal'}</p>
          {project?.clientName && <p className="text-steel text-[11px] truncate mt-0.5">{project.clientName}</p>}
        </div>
        {onClose && (
          <button onClick={onClose} className="md:hidden text-silver hover:text-white p-1 -mr-1" aria-label="Close menu">
            <X size={18} />
          </button>
        )}
      </div>

      <nav className="flex-1 flex flex-col gap-0.5 mt-3 min-h-0 overflow-y-auto">
        <button onClick={() => setView({ kind: 'overview' })} className={navItem(view.kind === 'overview')}>
          <LayoutDashboard size={16} /> Overview
        </button>

        <div className="mt-4 mb-1.5 px-3.5 flex items-center justify-between">
          <span className={LABEL}>Bots</span>
          {bots.length > 0 && <span className="text-steel text-[10px] tabular-nums">{bots.length}</span>}
        </div>
        {bots.length === 0 ? (
          <p className="px-3.5 text-steel text-xs">No bots yet</p>
        ) : bots.map((b) => {
          const active = view.kind === 'bot' && view.bot._id === b._id;
          return (
            <button key={b._id} onClick={() => setView({ kind: 'bot', bot: b })} className={botNavItem(active)}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${b.isActive ? 'bg-green-400 shadow-[0_0_6px_rgba(74,222,128,0.6)]' : 'bg-zinc-600'}`} />
              <span className="truncate flex-1">{b.name}</span>
              {active && <ChevronRight size={12} className="text-white/60 shrink-0" />}
            </button>
          );
        })}

        <div className="mt-4 mb-1.5 px-3.5"><span className={LABEL}>Support</span></div>
        <button onClick={() => setView({ kind: 'issues' })} className={navItem(view.kind === 'issues')}>
          <AlertCircle size={16} /> Issues
        </button>
      </nav>

      {/* Help card */}
      {contact.email && (
        <a href={contactHref} className={`${SURFACE} ${SURFACE_HOVER} p-3 block mt-2`}>
          <Hairline />
          <div className="flex items-center gap-2.5">
            <GradientIcon icon={LifeBuoy} size="sm" />
            <div className="min-w-0">
              <p className="text-white text-xs font-medium truncate">{contact.name || 'Contact your provider'}</p>
              <p className="text-silver text-[11px] truncate">{contact.email}</p>
            </div>
          </div>
        </a>
      )}

      {/* Account */}
      <div className={`${SURFACE} p-3 mt-1`}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white text-xs font-semibold shrink-0">
            {initials(client?.name, client?.email)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white text-xs font-medium truncate">{client?.name || 'Client'}</p>
            <p className="text-steel text-[11px] truncate">{client?.email}</p>
          </div>
          <button
            onClick={onLogout}
            className="text-silver hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition-colors shrink-0"
            aria-label="Sign out" title="Sign out"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </>
  );
}

// ── Portal shell ─────────────────────────────────────────────────────────────

export default function PortalDashboard() {
  const { token, to } = usePortalToken();
  const navigate = useNavigate();
  const { token: clientToken, client, logout } = useClientAuthStore();
  const [view, setViewState] = useState<View>({ kind: 'overview' });
  const [menuOpen, setMenuOpen] = useState(false);

  const setView = (v: View) => { setViewState(v); setMenuOpen(false); };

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
    enabled: !!token && view.kind === 'overview',
  });

  const { data: usage } = useQuery({
    queryKey: ['portal-usage', token],
    queryFn: () => fetchPortalUsage(token!),
    enabled: !!token && view.kind !== 'issues',
  });
  const usageByBot = Object.fromEntries((usage?.perBot || []).map((b: any) => [String(b.botId), b]));

  const project = meta?.project;
  const bots: any[] = meta?.bots || [];
  const activeBots = bots.filter((b) => b.isActive).length;
  const contact: { name?: string; email?: string } = meta?.contact || {};
  const contactHref = contact.email ? `mailto:${contact.email}?subject=${encodeURIComponent(`${project?.name || 'Portal'} — question`)}` : '';

  const handleLogout = () => { logout(); navigate(to('/login')); };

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
          <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-4">
            <AlertCircle size={20} className="text-steel" />
          </div>
          <p className="text-white font-medium mb-1">Couldn't load your portal</p>
          <p className="text-silver text-sm mb-5">Please check your connection and try again. If it keeps happening, contact whoever shared this portal with you.</p>
          <button onClick={() => refetchMeta()} className={BTN_PRIMARY}>Try again</button>
        </div>
      </div>
    );
  }

  const crumb = view.kind === 'issues' ? 'Issues' : view.kind === 'bot' ? view.bot.name : 'Overview';

  const sidebarProps = { project, bots, view, setView, contact, contactHref, client, onLogout: handleLogout };

  return (
    <div className="flex h-screen overflow-hidden bg-surface text-white">

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-[248px] flex-shrink-0 flex-col p-3 gap-1 bg-surface border-r border-white/[0.06]">
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <>
          <div className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden" onClick={() => setMenuOpen(false)} />
          <aside className="fixed top-0 left-0 z-40 h-full w-[272px] flex flex-col p-3 gap-1 bg-surface border-r border-white/[0.06] md:hidden shadow-2xl">
            <SidebarContent {...sidebarProps} onClose={() => setMenuOpen(false)} />
          </aside>
        </>
      )}

      {/* Main column */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        <header className="h-[58px] flex items-center justify-between gap-3 px-4 md:px-8 border-b border-white/[0.06] bg-surface/80 backdrop-blur shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setMenuOpen(true)}
              className="md:hidden text-silver hover:text-white p-1.5 -ml-1.5 rounded-lg hover:bg-white/5"
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            {/* Breadcrumb */}
            <nav className="flex items-center gap-1.5 text-sm min-w-0" aria-label="Breadcrumb">
              <button
                onClick={() => setView({ kind: 'overview' })}
                className="text-silver hover:text-white transition-colors truncate max-w-[140px] md:max-w-[220px]"
              >
                {project?.name || 'Portal'}
              </button>
              <ChevronRight size={14} className="text-steel shrink-0" />
              {view.kind === 'bot' && (
                <>
                  <span className="hidden sm:inline text-silver">Bots</span>
                  <ChevronRight size={14} className="hidden sm:inline text-steel shrink-0" />
                </>
              )}
              <span className="text-white font-medium truncate">{crumb}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {contact.email && (
              <a href={contactHref} className={`${BTN_SECONDARY} hidden md:inline-flex !py-1.5 !px-3 !text-xs`}>
                <Mail size={13} /> Contact {contact.name ? contact.name.split(' ')[0] : 'support'}
              </a>
            )}
            <div className="flex items-center gap-2 pl-2 md:border-l md:border-white/[0.08]">
              <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white text-[11px] font-semibold">
                {initials(client?.name, client?.email)}
              </div>
              <span className="text-silver text-xs hidden lg:block max-w-[160px] truncate">{client?.name || client?.email}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-main-bg">
          <div className="px-4 md:px-8 py-6 md:py-8 max-w-6xl mx-auto w-full">

            {/* Overview */}
            {view.kind === 'overview' && (
              <div>
                <PageHeader
                  title="Overview"
                  subtitle={`Activity and AI usage across ${project?.name || 'your project'}`}
                  action={(
                    <button onClick={() => setView({ kind: 'issues' })} className={BTN_SECONDARY}>
                      <AlertCircle size={14} /> Report an issue
                    </button>
                  )}
                />

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-4 md:mb-5">
                  <KpiTile label="Conversations" value={fmtNum(analytics?.totals?.sessions)} icon={MessageSquare} sub="All time" />
                  <KpiTile label="Messages"      value={fmtNum(analytics?.totals?.requests)} icon={MessagesSquare} sub="All time" />
                  <KpiTile label="Leads captured" value={fmtNum(analytics?.totals?.leads)} icon={Users} sub="Contact details collected" />
                  <KpiTile label="Bots" value={bots.length} icon={BotIcon} sub={bots.length ? `${activeBots} active` : 'None yet'} />
                </div>

                <div className="mb-8 md:mb-10">
                  <CreditsCard usage={usage} contact={contact} contactHref={contactHref} />
                </div>

                <SectionTitle title="Your bots" count={bots.length} hint="Select a bot to see its conversations, leads and knowledge base" />
                {bots.length === 0 ? (
                  <EmptyState icon={BotIcon} title="No bots in this project yet" hint="Once a bot is added to this project it will appear here with its live activity." />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
                    {bots.map((b: any) => {
                      const a = analyticsByBot[b._id];
                      return (
                        <button
                          key={b._id}
                          onClick={() => setView({ kind: 'bot', bot: b })}
                          className={`${SURFACE} ${SURFACE_HOVER} group p-4 md:p-5 text-left flex flex-col`}
                        >
                          <Hairline />
                          <div className="flex items-start gap-3">
                            <GradientIcon icon={BotIcon} size="md" />
                            <div className="min-w-0 flex-1">
                              <p className="text-white text-[15px] font-semibold truncate leading-tight">{b.name}</p>
                              <p className="text-silver text-xs mt-0.5 truncate">{b.description || 'AI assistant'}</p>
                              <div className="mt-2"><StatusPill active={!!b.isActive} /></div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 mt-4 rounded-xl border border-white/[0.06] bg-black/15 px-3 py-2.5">
                            {[
                              { label: 'Sessions', value: a?.sessions },
                              { label: 'Messages', value: a?.requests },
                              { label: 'Leads',    value: a?.leads },
                            ].map((s) => (
                              <div key={s.label} className="min-w-0">
                                <p className="text-white text-sm font-semibold tabular-nums">{fmtNum(s.value)}</p>
                                <p className="text-steel text-[10px] uppercase tracking-wider truncate mt-0.5">{s.label}</p>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between mt-3.5 text-xs">
                            <span className="text-steel">
                              {usageByBot[String(b._id)] ? `${fmtCredits(usageByBot[String(b._id)].credits || 0)} credits this month` : ''}
                            </span>
                            <span className="text-accent-text inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              View details <ChevronRight size={12} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Bot drill-down */}
            {view.kind === 'bot' && token && (
              <BotDetail
                token={token}
                bot={view.bot}
                onBack={() => setView({ kind: 'overview' })}
                botUsage={usageByBot[String(view.bot._id)] || null}
                usage={usage}
              />
            )}

            {/* Issues */}
            {view.kind === 'issues' && token && (
              <PortalIssues portalToken={token} bots={bots} projectName={project?.name} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
