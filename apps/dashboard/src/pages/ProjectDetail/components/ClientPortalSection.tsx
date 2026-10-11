import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link2, Copy, Trash2, Check, ExternalLink, Lock, UserPlus, AlertCircle, Globe, Users, Send, Loader2 } from 'lucide-react';
import PortalCustomDomainModal from '@/components/modals/PortalCustomDomainModal';
import type { PortalCustomDomain } from '@/components/modals/PortalCustomDomainModal';
import api from '@/services/client';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import Badge from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { formatDate } from '@/utils/formatters';
import { useEntitlements } from '@/hooks/useEntitlements';

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-red-500/20 text-red-400',
  in_progress: 'bg-yellow-500/20 text-yellow-400',
  resolved:    'bg-green-500/20 text-green-400',
};

interface PortalLink {
  _id: string;
  token: string;
  subdomain?: string;
  customDomain?: PortalCustomDomain;
  name: string;
  isActive: boolean;
  expiresAt: string | null;
  lastAccessedAt: string | null;
  createdAt: string;
}

interface Props {
  projectId: string;
}

// Gate first, hooks second: entitlements load async, so the plan check can
// flip between renders. Keeping the hook-bearing body in its own component
// stops React's "rendered fewer hooks than expected" crash on that flip.
export default function ClientPortalSection({ projectId }: Props) {
  const { can } = useEntitlements();
  if (!can('clientPortal')) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 flex flex-col items-center gap-3 text-center">
        <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
          <Lock size={18} className="text-accent" />
        </div>
        <div>
          <p className="text-white font-medium text-sm">Client Portal</p>
          <p className="text-muted text-xs mt-1">Available on Pro, Business and Enterprise plans</p>
        </div>
        <Link to="/billing?scrollToPlans=1" className="text-xs text-accent hover:underline mt-1">
          Upgrade now →
        </Link>
      </div>
    );
  }
  return <ClientPortalSectionBody projectId={projectId} />;
}

function ClientPortalSectionBody({ projectId }: Props) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'links' | 'issues'>('links');
  const [domainLink, setDomainLink] = useState<PortalLink | null>(null);
  const [showSharedWith, setShowSharedWith] = useState(false);
  const [resending, setResending] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const { toast, confirm } = useToast();

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviteLoading(true);
    try {
      const res = await api.post('/client-auth/invite', { projectId, email: inviteEmail.trim(), name: inviteName.trim() });
      if (res.data?.emailSent === false && res.data?.joinUrl) {
        // Invite exists but the email didn't go out — hand over the link instead
        navigator.clipboard.writeText(res.data.joinUrl);
        toast('Email delivery failed — invite link copied to clipboard, share it directly', 'error');
      } else {
        toast('Invite sent — client will receive an email with access link', 'success');
      }
      queryClient.invalidateQueries({ queryKey: ['portal-invites', projectId] });
      setShowInvite(false); setInviteEmail(''); setInviteName('');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to send invite', 'error');
    } finally {
      setInviteLoading(false);
    }
  };

  const { data: issues = [] } = useQuery({
    queryKey: ['project-issues', projectId],
    queryFn: () => api.get(`/portal/project/${projectId}/issues`).then(r => (Array.isArray(r.data) ? r.data : [])),
    enabled: activeTab === 'issues',
  });

  const updateIssue = useMutation({
    mutationFn: ({ issueId, status, token }: { issueId: string; status: string; token: string }) =>
      api.patch(`/portal/${token}/issues/${issueId}`, { status }).then(r => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['project-issues', projectId] }),
    onError: () => toast('Failed to update issue status', 'error'),
  });

  interface SharedWith {
    email: string; name: string; invitedAt: string; inviteExpiresAt: string;
    inviteUsed: boolean; inviteExpired: boolean; lastLoginAt: string | null; hasAccess: boolean;
  }
  const { data: sharedWith = [], isLoading: sharedLoading } = useQuery<SharedWith[]>({
    queryKey: ['portal-invites', projectId],
    queryFn: () => api.get('/client-auth/invites', { params: { projectId } }).then(r => r.data),
    enabled: !!projectId && showSharedWith,
  });

  const resendInvite = async (email: string, name: string) => {
    setResending(email);
    try {
      const res = await api.post('/client-auth/invite', { projectId, email, name });
      if (res.data?.emailSent === false && res.data?.joinUrl) {
        navigator.clipboard.writeText(res.data.joinUrl);
        toast('Email delivery failed — invite link copied to clipboard', 'error');
      } else {
        toast(`Invite re-sent to ${email}`, 'success');
      }
      queryClient.invalidateQueries({ queryKey: ['portal-invites', projectId] });
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to resend', 'error');
    } finally {
      setResending(null);
    }
  };

  // One portal per project (enforced by the backend). Older projects may
  // still carry extras: show them all so the owner can delete the strays.
  const { data: links = [], isLoading } = useQuery<PortalLink[]>({
    queryKey: ['portal-links', projectId],
    queryFn: () => api.get(`/portal/links/${projectId}`).then(r => r.data),
    enabled: !!projectId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/portal/links/${id}`).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] });
      toast('Portal link deleted', 'success');
    },
    onError: () => toast('Failed to delete link', 'error'),
  });
  const handleDelete = async (link: PortalLink) => {
    if (!(await confirm(`Delete portal link "${link.name}"? Anyone using it loses access.`))) return;
    deleteMutation.mutate(link._id);
  };

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/portal/links/${id}`, { isActive }).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] });
    },
    onError: () => toast('Failed to update link', 'error'),
  });

  // Portals live only on their branded subdomains — path URLs no longer exist.
  // ensureSubdomain backfills on list, so subdomain is always present here.
  // A live custom domain takes over as the canonical share URL.
  const getPortalUrl = (link: PortalLink) =>
    link.customDomain?.status === 'active' && link.customDomain.domain
      ? `https://${link.customDomain.domain}`
      : `https://${link.subdomain}.portal.augnovo.com`;

  const copyToClipboard = (link: PortalLink) => {
    navigator.clipboard.writeText(getPortalUrl(link));
    setCopiedId(link._id);
    toast('Link copied to clipboard', 'success');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-bold">Client Portal</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowSharedWith(true)}>
            <Users size={14} /> Shared with
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowInvite(true)}>
            <UserPlus size={14} /> Invite Client
          </Button>
        </div>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-4 border-b border-border mb-5">
        {(['links', 'issues'] as const).map(t => (
          <button key={t} onClick={() => setActiveTab(t)}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors capitalize ${activeTab === t ? 'border-accent text-white' : 'border-transparent text-muted hover:text-white'}`}>
            {t === 'links' ? 'Portal Links' : 'Client Issues'}
          </button>
        ))}
      </div>

      {activeTab === 'issues' && (
        <div className="space-y-3">
          {issues.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-border rounded-xl">
              <AlertCircle size={22} className="mx-auto text-dim mb-2" />
              <p className="text-muted text-sm">No issues raised by clients yet</p>
            </div>
          ) : issues.map((issue: any) => (
            <div key={issue._id} className="flex items-start justify-between gap-4 bg-card border border-border rounded-xl p-4">
              <div>
                <p className="text-white text-sm font-medium">{issue.title}</p>
                {issue.description && <p className="text-muted text-xs mt-1">{issue.description}</p>}
                <div className="flex items-center gap-2 mt-2">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${STATUS_COLORS[issue.status]}`}>{issue.status.replace('_', ' ')}</span>
                  <span className="text-dim text-xs">by {issue.raisedByName}</span>
                  <span className="text-dim text-xs">{formatDate(issue.createdAt)}</span>
                </div>
              </div>
              {(() => {
                const saving = updateIssue.isPending && updateIssue.variables?.issueId === issue._id;
                return (
                  <div className="flex items-center gap-2 shrink-0">
                    {saving && <Loader2 size={14} className="text-accent animate-spin" aria-label="Saving" />}
                    <select
                      value={issue.status}
                      disabled={saving}
                      onChange={e => updateIssue.mutate({ issueId: issue._id, status: e.target.value, token: links[0]?.token || '' })}
                      className="bg-surface border border-border rounded-lg text-white text-xs px-2 py-1.5 outline-none disabled:opacity-50 disabled:cursor-wait"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                );
              })()}
            </div>
          ))}
        </div>
      )}

      {activeTab === 'links' && (
        isLoading ? (
          <div className="h-24 bg-white/5 rounded-xl animate-pulse" />
        ) : links.length === 0 ? (
          <div className="text-center py-10 border border-dashed border-border rounded-xl">
            <Link2 size={24} className="mx-auto text-dim mb-2" />
            <p className="text-muted text-sm">Preparing this project's portal…</p>
          </div>
        ) : (
          <div className="space-y-3">
            {links.length > 1 && (
              <p className="text-yellow-400/80 text-xs">This project has {links.length} portal links. A project should have one — delete the extras.</p>
            )}
            {links.map((portal) => (
              <div key={portal._id} className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Link2 size={15} className="text-accent shrink-0" />
                      <span className="text-white text-sm font-semibold truncate">{portal.name}</span>
                      {portal.isActive ? <Badge variant="green" dot>Live</Badge> : <Badge variant="gray">Off</Badge>}
                    </div>
                    <a href={getPortalUrl(portal)} target="_blank" rel="noopener noreferrer" className="text-accent text-sm hover:underline break-all">
                      {getPortalUrl(portal)}
                    </a>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-dim">
                      {portal.customDomain?.domain && (
                        <span className={`flex items-center gap-1 ${portal.customDomain.status === 'active' ? 'text-green-400' : 'text-yellow-400'}`}>
                          <Globe size={10} /> {portal.customDomain.domain}{portal.customDomain.status !== 'active' && ' (pending)'}
                        </span>
                      )}
                      <span>Created {formatDate(portal.createdAt)}</span>
                      {portal.lastAccessedAt && <span>Last opened {formatDate(portal.lastAccessedAt)}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => copyToClipboard(portal)} className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors" title="Copy link" aria-label="Copy portal link">
                      {copiedId === portal._id ? <Check size={15} className="text-green-400" /> : <Copy size={15} />}
                    </button>
                    <a href={getPortalUrl(portal)} target="_blank" rel="noopener noreferrer" className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors" title="Open portal" aria-label="Open portal">
                      <ExternalLink size={15} />
                    </a>
                    <Button size="sm" variant="outline" onClick={() => {
                      setDomainLink(portal);
                    }}>
                      <Globe size={13} className={portal.customDomain?.status === 'active' ? 'text-green-400' : ''} />
                      {portal.customDomain?.domain ? 'Custom domain' : 'Add custom domain'}
                    </Button>
                    <button
                      onClick={() => toggleMutation.mutate({ id: portal._id, isActive: !portal.isActive })}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${portal.isActive ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20' : 'bg-white/5 text-muted hover:bg-white/10'}`}
                      title={portal.isActive ? 'Turn the portal off' : 'Turn the portal on'}
                    >
                      {portal.isActive ? 'On' : 'Off'}
                    </button>
                    {/* The project's portal cannot be deleted, only turned off; the
                        bin only appears for stray extra links on older projects. */}
                    {links.length > 1 && (
                      <button onClick={() => handleDelete(portal)} className="p-2 rounded-lg text-muted hover:text-red-400 hover:bg-red-500/10 transition-colors" title="Delete extra link" aria-label="Delete extra portal link">
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {domainLink && (() => {
        // Re-read from the live query so verify/save results show without reopening
        const fresh = links.find((l) => l._id === domainLink._id) || domainLink;
        return (
          <PortalCustomDomainModal
            open={!!domainLink}
            onClose={() => setDomainLink(null)}
            linkId={fresh._id}
            projectId={projectId}
            linkName={fresh.name}
            customDomain={fresh.customDomain?.domain ? fresh.customDomain : null}
            onChanged={() => queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] })}
          />
        );
      })()}

      {/* Shared-with modal — every email this project's portal was sent to */}
      <Modal open={showSharedWith} onClose={() => setShowSharedWith(false)}
        title="Shared with" subtitle={links[0] ? getPortalUrl(links[0]) : 'Everyone who has been sent this project\'s portal link.'}>
        <div className="mt-2">
          {sharedLoading ? (
            <p className="text-muted text-sm py-6 text-center">Loading…</p>
          ) : sharedWith.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-xl">
              <Users size={22} className="mx-auto text-dim mb-2" />
              <p className="text-muted text-sm">Nobody has been invited yet</p>
              <button onClick={() => { setShowSharedWith(false); setShowInvite(true); }} className="text-accent text-xs hover:underline mt-1">Invite a client</button>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              {sharedWith.map((p) => (
                <div key={p.email} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border last:border-0">
                  <div className="min-w-0">
                    <p className="text-white text-sm font-medium truncate">{p.email}</p>
                    <p className="text-dim text-xs truncate">
                      {p.name ? `${p.name} · ` : ''}invited {formatDate(p.invitedAt)}
                      {p.lastLoginAt ? ` · last opened ${formatDate(p.lastLoginAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.hasAccess
                      ? <Badge variant="green" dot>Has access</Badge>
                      : p.inviteExpired
                        ? <Badge variant="red">Invite expired</Badge>
                        : <Badge variant="yellow">Invite sent</Badge>}
                    <button
                      onClick={() => resendInvite(p.email, p.name)}
                      disabled={resending === p.email}
                      className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40"
                      title="Resend invite"
                    >
                      <Send size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-3 mt-5">
            <Button variant="outline" onClick={() => setShowSharedWith(false)}>Close</Button>
            <Button onClick={() => { setShowSharedWith(false); setShowInvite(true); }}><UserPlus size={14} /> Invite another</Button>
          </div>
        </div>
      </Modal>

      {/* Invite Client Modal */}
      <Modal open={showInvite} onClose={() => { setShowInvite(false); setInviteEmail(''); setInviteName(''); }}
        title="Invite Client" subtitle="Send your client a magic link to set up their portal access.">
        <form onSubmit={handleInvite} className="flex flex-col gap-4 mt-2">
          <Input label="Client Email *" type="email" placeholder="client@company.com" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} required />
          <Input label="Client Name (optional)" placeholder="Jane Smith" value={inviteName} onChange={e => setInviteName(e.target.value)} />
          <p className="text-muted text-xs -mt-1">
            They'll receive an email to set their password and access the portal. You can invite multiple people.
          </p>
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={() => setShowInvite(false)}>Cancel</Button>
            <Button type="submit" loading={inviteLoading} disabled={!inviteEmail.trim()}>Send Invite</Button>
          </div>
        </form>
      </Modal>

    </div>
  );
}
