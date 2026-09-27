import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, Globe, Copy, Check, ExternalLink, Users, FolderKanban, UserPlus, Send, UserX,
  AlertCircle, Loader2, Link2,
} from 'lucide-react';
import api from '@/services/client';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import PortalCustomDomainModal from '@/components/modals/PortalCustomDomainModal';
import type { PortalCustomDomain } from '@/components/modals/PortalCustomDomainModal';
import { useToast } from '@/components/ui/Toast';
import { useEntitlements } from '@/hooks/useEntitlements';
import { formatDate } from '@/utils/formatters';

interface PortalRow {
  _id: string; name: string; token: string; subdomain?: string; customDomain?: PortalCustomDomain;
  isActive: boolean; lastAccessedAt: string | null; createdAt: string; clientCount: number;
  project: { _id: string; name: string; clientName?: string };
}
interface SharedWith {
  email: string; name: string; invitedAt: string; inviteExpiresAt: string;
  inviteUsed: boolean; inviteExpired: boolean; lastLoginAt: string | null; hasAccess: boolean;
}
interface Issue {
  _id: string; title: string; description?: string; status: 'open' | 'in_progress' | 'resolved';
  priority: 'low' | 'medium' | 'high'; raisedByName?: string; botName?: string; createdAt: string; resolvedAt?: string | null;
}

type Tab = 'overview' | 'access' | 'issues';

const urlOf = (p: PortalRow) =>
  p.customDomain?.status === 'active' && p.customDomain.domain
    ? `https://${p.customDomain.domain}`
    : `https://${p.subdomain}.portal.augnovo.com`;

const PRIORITY: Record<Issue['priority'], { label: string; cls: string }> = {
  high:   { label: 'High',   cls: 'bg-red-500/15 text-red-300 border-red-500/30' },
  medium: { label: 'Medium', cls: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/30' },
  low:    { label: 'Low',    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
};
const STATUS: Record<Issue['status'], { label: string; cls: string }> = {
  open:        { label: 'Open',        cls: 'bg-red-500/20 text-red-400' },
  in_progress: { label: 'In progress', cls: 'bg-yellow-500/20 text-yellow-400' },
  resolved:    { label: 'Resolved',    cls: 'bg-green-500/20 text-green-400' },
};

// One portal, in depth: its link and domain, who has access (with revoke), and
// the issues its clients raised — with priority and status editable inline.
export default function ClientPortalDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast, confirm } = useToast();
  const { promptAddon, hasProjectAddon } = useEntitlements();
  const [tab, setTab] = useState<Tab>('overview');
  const [copied, setCopied] = useState(false);
  const [showDomain, setShowDomain] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [issueFilter, setIssueFilter] = useState<'all' | Issue['status']>('all');

  const { data: portals = [], isLoading } = useQuery<PortalRow[]>({
    queryKey: ['portal-links', 'all'],
    queryFn: () => api.get('/portal/links').then((r) => (Array.isArray(r.data) ? r.data : [])),
  });
  const portal = portals.find((p) => p._id === id);
  const projectId = portal?.project._id;

  const { data: shared = [], isLoading: sharedLoading } = useQuery<SharedWith[]>({
    queryKey: ['portal-invites', projectId],
    queryFn: () => api.get('/client-auth/invites', { params: { projectId } }).then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: !!projectId,
  });
  const { data: issues = [], isLoading: issuesLoading } = useQuery<Issue[]>({
    queryKey: ['project-issues', projectId],
    queryFn: () => api.get(`/portal/project/${projectId}/issues`).then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: !!projectId,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['portal-links'] });
    queryClient.invalidateQueries({ queryKey: ['portal-invites', projectId] });
  };

  const toggle = useMutation({
    mutationFn: (isActive: boolean) => api.patch(`/portal/links/${id}`, { isActive }).then((r) => r.data),
    onSuccess: invalidate,
    onError: () => toast('Failed to update portal', 'error'),
  });

  const updateIssue = useMutation({
    mutationFn: ({ issueId, patch }: { issueId: string; patch: Partial<Pick<Issue, 'status' | 'priority'>> }) =>
      api.patch(`/portal/${portal!.token}/issues/${issueId}`, patch).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['project-issues', projectId] }),
    onError: () => toast('Failed to update issue', 'error'),
  });

  const invite = async (email: string, name: string) => {
    setBusyEmail(email);
    try {
      const res = await api.post('/client-auth/invite', { projectId, email, name });
      if (res.data?.emailSent === false && res.data?.joinUrl) {
        navigator.clipboard.writeText(res.data.joinUrl);
        toast('Email delivery failed — invite link copied to clipboard', 'error');
      } else {
        toast(`Invite sent to ${email}`, 'success');
      }
      invalidate();
      return true;
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to send invite', 'error');
      return false;
    } finally {
      setBusyEmail(null);
    }
  };

  const revoke = async (email: string) => {
    if (!(await confirm(`Revoke ${email}'s access to this portal? They will no longer be able to open it.`))) return;
    setBusyEmail(email);
    try {
      await api.post('/client-auth/revoke', { projectId, email });
      toast(`Access revoked for ${email}`, 'success');
      invalidate();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to revoke access', 'error');
    } finally {
      setBusyEmail(null);
    }
  };

  const copy = () => {
    if (!portal) return;
    navigator.clipboard.writeText(urlOf(portal));
    setCopied(true);
    toast('Link copied', 'success');
    setTimeout(() => setCopied(false), 1500);
  };

  if (isLoading) return <div className="px-4 md:px-7 py-6 text-muted text-sm">Loading…</div>;
  if (!portal) {
    return (
      <div className="px-4 md:px-7 py-10 text-center">
        <p className="text-white font-medium">Portal not found</p>
        <Link to="/portals" className="text-accent text-sm hover:underline mt-2 inline-block">Back to Client Portals</Link>
      </div>
    );
  }

  const openCount = issues.filter((i) => i.status !== 'resolved').length;
  const visibleIssues = issueFilter === 'all' ? issues : issues.filter((i) => i.status === issueFilter);
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    // Badge counts everyone listed (active + pending + expired) so it matches the list
    { id: 'access', label: 'Access', count: shared.length },
    { id: 'issues', label: 'Issues', count: openCount },
  ];

  return (
    <div className="px-4 md:px-7 py-6 flex flex-col gap-6">
      {/* Header */}
      <div>
        <button onClick={() => navigate('/portals')} className="text-muted hover:text-white text-sm flex items-center gap-1.5 mb-4" aria-label="Back to Client Portals">
          <ArrowLeft size={14} /> Client Portals
        </button>
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-white truncate">{portal.project.name}</h1>
              {portal.isActive ? <Badge variant="green" dot>Live</Badge> : <Badge variant="gray">Off</Badge>}
            </div>
            <a href={urlOf(portal)} target="_blank" rel="noopener noreferrer" className="text-accent text-sm hover:underline break-all">{urlOf(portal)}</a>
            <p className="text-muted text-xs mt-1">
              {portal.project.clientName ? `${portal.project.clientName} · ` : ''}
              <Link to={`/projects/${portal.project._id}`} className="hover:text-white hover:underline">Open project <FolderKanban size={10} className="inline" /></Link>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline" onClick={copy}>{copied ? <Check size={13} className="text-green-400" /> : <Copy size={13} />} Copy link</Button>
            <a href={urlOf(portal)} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="outline"><ExternalLink size={13} /> Open</Button></a>
            <Button size="sm" onClick={() => setShowInvite(true)}><UserPlus size={13} /> Invite client</Button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-5 border-b border-border">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${tab === t.id ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'}`}>
            {t.label}
            {t.count != null && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-muted">{t.count}</span>}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-2 mb-3"><Link2 size={15} className="text-accent" /><h2 className="text-white text-sm font-semibold">Portal link</h2></div>
            <p className="text-muted text-xs mb-3">This is the address you share. Your client signs in here with the email you invited.</p>
            <div className="flex items-center gap-2 rounded-lg bg-black/20 border border-white/[0.06] px-3 py-2">
              <span className="text-white text-sm truncate flex-1">{urlOf(portal).replace(/^https:\/\//, '')}</span>
              <button onClick={copy} className="text-muted hover:text-white" aria-label="Copy link">{copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}</button>
            </div>
            <div className="flex items-center justify-between mt-4">
              <div>
                <p className="text-white text-sm">Portal is {portal.isActive ? 'live' : 'switched off'}</p>
                <p className="text-dim text-xs">{portal.isActive ? 'Clients can sign in and see their dashboard.' : 'Clients get a "portal unavailable" screen.'}</p>
              </div>
              <button
                onClick={() => toggle.mutate(!portal.isActive)}
                disabled={toggle.isPending}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${portal.isActive ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20' : 'bg-white/5 text-muted hover:bg-white/10'}`}
              >
                {toggle.isPending ? <Loader2 size={13} className="animate-spin" /> : portal.isActive ? 'On' : 'Off'}
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs mt-4 text-muted">
              <dt>Created</dt><dd className="text-white">{formatDate(portal.createdAt)}</dd>
              <dt>Last opened</dt><dd className="text-white">{portal.lastAccessedAt ? formatDate(portal.lastAccessedAt) : '—'}</dd>
              <dt>Clients with access</dt><dd className="text-white">{portal.clientCount}</dd>
              <dt>Subdomain</dt><dd className="text-white truncate">{portal.subdomain}.portal.augnovo.com</dd>
            </dl>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-2 mb-3"><Globe size={15} className={portal.customDomain?.status === 'active' ? 'text-green-400' : 'text-accent'} /><h2 className="text-white text-sm font-semibold">Custom domain</h2></div>
            {portal.customDomain?.domain ? (
              <>
                <p className="text-white text-sm break-all">{portal.customDomain.domain}</p>
                <p className={`text-xs mt-1 ${portal.customDomain.status === 'active' ? 'text-green-400' : 'text-yellow-400'}`}>
                  {portal.customDomain.status === 'active' ? 'Live — serving the portal with SSL' : portal.customDomain.status === 'pending_cert' ? 'Issuing certificate' : portal.customDomain.status === 'error' ? 'Error' : 'Waiting on DNS'}
                </p>
                {portal.customDomain.lastError && portal.customDomain.status !== 'active' && <p className="text-dim text-xs mt-1">{portal.customDomain.lastError}</p>}
              </>
            ) : (
              <p className="text-muted text-xs">Serve this portal on your client's own domain (e.g. portal.theircompany.com) instead of the augnovo.com subdomain. £20/month add-on for this project; you'll get a CNAME record to add.</p>
            )}
            <Button size="sm" variant="outline" className="mt-4" onClick={() => (portal.customDomain?.domain || hasProjectAddon(portal.project._id) ? setShowDomain(true) : promptAddon({ key: 'customDomain', projectId: portal.project._id }))}>
              <Globe size={13} /> {portal.customDomain?.domain ? 'Manage domain' : 'Add custom domain'}
            </Button>
          </div>
        </div>
      )}

      {/* Access */}
      {tab === 'access' && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
            <div>
              <h2 className="text-white text-sm font-semibold">
                {shared.length === 0 ? 'Who can open this portal' : (() => {
                  const active = shared.filter((x) => x.hasAccess).length;
                  const expired = shared.filter((x) => !x.hasAccess && x.inviteExpired).length;
                  const pending = shared.length - active - expired;
                  return [`${shared.length} ${shared.length === 1 ? 'person' : 'people'}`, active ? `${active} active` : null, pending ? `${pending} invited` : null, expired ? `${expired} expired` : null].filter(Boolean).join(' · ');
                })()}
              </h2>
              <p className="text-dim text-xs">Everyone you've invited, whether they've signed in, and when.</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setShowInvite(true)}><UserPlus size={13} /> Invite</Button>
          </div>
          {sharedLoading ? (
            <p className="text-muted text-sm px-5 py-6">Loading…</p>
          ) : shared.length === 0 ? (
            <div className="text-center py-10">
              <Users size={22} className="mx-auto text-dim mb-2" />
              <p className="text-muted text-sm">Nobody has been invited yet</p>
            </div>
          ) : shared.map((s) => (
            <div key={s.email} className="flex items-center justify-between gap-3 px-5 py-3 border-b border-border last:border-0">
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">{s.email}</p>
                <p className="text-dim text-xs truncate">
                  {s.name ? `${s.name} · ` : ''}invited {formatDate(s.invitedAt)}{s.lastLoginAt ? ` · last opened ${formatDate(s.lastLoginAt)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {s.hasAccess ? <Badge variant="green" dot>Has access</Badge> : s.inviteExpired ? <Badge variant="red">Invite expired</Badge> : <Badge variant="yellow">Invite sent</Badge>}
                <button onClick={() => invite(s.email, s.name)} disabled={busyEmail === s.email} className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 disabled:opacity-40" title="Resend invite" aria-label="Resend invite">
                  {busyEmail === s.email ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                </button>
                <button onClick={() => revoke(s.email)} disabled={busyEmail === s.email} className="p-2 rounded-lg text-muted hover:text-red-400 hover:bg-red-500/10 disabled:opacity-40" title="Revoke access" aria-label="Revoke access">
                  <UserX size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Issues */}
      {tab === 'issues' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            {(['all', 'open', 'in_progress', 'resolved'] as const).map((f) => (
              <button key={f} onClick={() => setIssueFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${issueFilter === f ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'bg-white/5 text-muted hover:text-white'}`}>
                {f === 'all' ? `All (${issues.length})` : `${STATUS[f].label} (${issues.filter((i) => i.status === f).length})`}
              </button>
            ))}
          </div>
          {issuesLoading ? (
            <p className="text-muted text-sm">Loading…</p>
          ) : visibleIssues.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-border rounded-xl">
              <AlertCircle size={22} className="mx-auto text-dim mb-2" />
              <p className="text-muted text-sm">{issueFilter === 'all' ? 'No issues raised by clients yet' : 'Nothing here'}</p>
            </div>
          ) : visibleIssues.map((issue) => {
            const saving = updateIssue.isPending && updateIssue.variables?.issueId === issue._id;
            return (
              <div key={issue._id} className="flex flex-col md:flex-row md:items-start justify-between gap-3 bg-card border border-border rounded-xl p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${PRIORITY[issue.priority || 'medium'].cls}`}>{PRIORITY[issue.priority || 'medium'].label}</span>
                    <p className="text-white text-sm font-medium">{issue.title}</p>
                  </div>
                  {issue.description && <p className="text-muted text-xs mt-1 whitespace-pre-line">{issue.description}</p>}
                  <div className="flex items-center gap-2 mt-2 text-xs text-dim flex-wrap">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${STATUS[issue.status].cls}`}>{STATUS[issue.status].label}</span>
                    {issue.raisedByName && <span>by {issue.raisedByName}</span>}
                    {issue.botName && <span>· {issue.botName}</span>}
                    <span>· {formatDate(issue.createdAt)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {saving && <Loader2 size={14} className="text-accent animate-spin" aria-label="Saving" />}
                  <select
                    value={issue.priority || 'medium'}
                    disabled={saving}
                    onChange={(e) => updateIssue.mutate({ issueId: issue._id, patch: { priority: e.target.value as Issue['priority'] } })}
                    className="bg-surface border border-border rounded-lg text-white text-xs px-2 py-1.5 outline-none disabled:opacity-50 disabled:cursor-wait"
                    aria-label="Priority"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                  <select
                    value={issue.status}
                    disabled={saving}
                    onChange={(e) => updateIssue.mutate({ issueId: issue._id, patch: { status: e.target.value as Issue['status'] } })}
                    className="bg-surface border border-border rounded-lg text-white text-xs px-2 py-1.5 outline-none disabled:opacity-50 disabled:cursor-wait"
                    aria-label="Status"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PortalCustomDomainModal
        open={showDomain}
        onClose={() => setShowDomain(false)}
        linkId={portal._id}
        linkName={portal.name}
        customDomain={portal.customDomain?.domain ? portal.customDomain : null}
        onChanged={invalidate}
      />

      <Modal open={showInvite} onClose={() => { setShowInvite(false); setInviteEmail(''); setInviteName(''); }}
        title="Invite client" subtitle="They receive an email with a link to set up access to this portal.">
        <form
          onSubmit={async (e) => { e.preventDefault(); if (!inviteEmail.trim()) return; if (await invite(inviteEmail.trim(), inviteName.trim())) { setShowInvite(false); setInviteEmail(''); setInviteName(''); } }}
          className="flex flex-col gap-4 mt-2"
        >
          <Input label="Client email *" type="email" placeholder="client@company.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
          <Input label="Name (optional)" placeholder="Jane Smith" value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={() => setShowInvite(false)}>Cancel</Button>
            <Button type="submit" loading={busyEmail === inviteEmail.trim()} disabled={!inviteEmail.trim()}>Send invite</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
