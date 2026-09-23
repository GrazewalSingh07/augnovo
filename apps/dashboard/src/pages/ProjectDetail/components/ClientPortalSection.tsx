import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link2, Plus, Copy, Trash2, Check, ExternalLink, Lock, UserPlus, AlertCircle, Globe } from 'lucide-react';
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

export default function ClientPortalSection({ projectId }: Props) {
  const { can, promptUpgrade } = useEntitlements();
  const [showCreate, setShowCreate] = useState(false);
  const [linkName, setLinkName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!can('clientPortal')) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 flex flex-col items-center gap-3 text-center">
        <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
          <Lock size={18} className="text-accent" />
        </div>
        <div>
          <p className="text-white font-medium text-sm">Client Portal</p>
          <p className="text-muted text-xs mt-1">Available on Business and Enterprise plans</p>
        </div>
        <button
          onClick={() => promptUpgrade({ feature: 'clientPortal' })}
          className="text-xs text-accent hover:underline mt-1"
        >
          Upgrade to unlock →
        </button>
      </div>
    );
  }
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'links' | 'issues'>('links');
  const [domainLink, setDomainLink] = useState<PortalLink | null>(null);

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
      setShowInvite(false); setInviteEmail(''); setInviteName('');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to send invite', 'error');
    } finally {
      setInviteLoading(false);
    }
  };

  const { data: issues = [] } = useQuery({
    queryKey: ['project-issues', projectId],
    queryFn: () => api.get(`/portal/project/${projectId}/issues`).then(r => r.data),
    enabled: activeTab === 'issues',
  });

  const updateIssue = useMutation({
    mutationFn: ({ issueId, status, token }: { issueId: string; status: string; token: string }) =>
      api.patch(`/portal/${token}/issues/${issueId}`, { status }).then(r => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['project-issues', projectId] }),
  });

  const { data: links = [], isLoading } = useQuery<PortalLink[]>({
    queryKey: ['portal-links', projectId],
    queryFn: () => api.get(`/portal/links/${projectId}`).then(r => r.data),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: { projectId: string; name: string; expiresAt?: string }) =>
      api.post('/portal/links', data).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] });
      setShowCreate(false);
      setLinkName('');
      setExpiresAt('');
      toast('Portal link created', 'success');
    },
    onError: () => toast('Failed to create portal link', 'error'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/portal/links/${id}`, { isActive }).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] });
    },
    onError: () => toast('Failed to update link', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/portal/links/${id}`).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] });
      toast('Portal link deleted', 'success');
    },
    onError: () => toast('Failed to delete link', 'error'),
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkName.trim()) return;
    createMutation.mutate({
      projectId,
      name: linkName.trim(),
      ...(expiresAt ? { expiresAt } : {}),
    });
  };

  const handleDelete = async (link: PortalLink) => {
    if (!(await confirm(`Delete portal link "${link.name}"? This will revoke client access.`))) return;
    deleteMutation.mutate(link._id);
  };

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

  const isExpired = (link: PortalLink) => {
    if (!link.expiresAt) return false;
    return new Date(link.expiresAt) < new Date();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-bold">Client Portal</h2>
          <div className="w-8 h-0.5 bg-accent rounded-full" />
        </div>
        <Button size="sm" variant="outline" onClick={() => setShowInvite(true)}>
          <UserPlus size={14} /> Invite Client
        </Button>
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
              <select
                value={issue.status}
                onChange={e => updateIssue.mutate({ issueId: issue._id, status: e.target.value, token: links[0]?.token || '' })}
                className="bg-surface border border-border rounded-lg text-white text-xs px-2 py-1.5 outline-none shrink-0"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'links' && <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Link2 size={16} className="text-accent" />
              <h3 className="text-white font-semibold text-sm">Shareable Portal Links</h3>
            </div>
            <p className="text-muted text-xs">
              Generate read-only dashboard links to share analytics, sessions, and leads with your clients.
            </p>
          </div>
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus size={14} />
            New Link
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map(i => (
              <div key={i} className="h-16 bg-white/5 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : links.length === 0 ? (
          <div className="text-center py-10 border border-dashed border-border rounded-lg">
            <Link2 size={24} className="mx-auto text-dim mb-2" />
            <p className="text-muted text-sm">No portal links yet</p>
            <p className="text-dim text-xs mt-1">Create a link to share a read-only dashboard with your client.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {links.map(link => (
              <div
                key={link._id}
                className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg border border-border bg-white/[0.02] hover:bg-white/[0.04] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-white text-sm font-medium truncate">{link.name}</span>
                    {isExpired(link) ? (
                      <Badge variant="red">Expired</Badge>
                    ) : link.isActive ? (
                      <Badge variant="green" dot>Active</Badge>
                    ) : (
                      <Badge variant="gray">Inactive</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    {link.customDomain?.domain && (
                      <span className={`text-xs flex items-center gap-1 ${link.customDomain.status === 'active' ? 'text-green-400' : 'text-yellow-400'}`}>
                        <Globe size={10} /> {link.customDomain.domain}
                        {link.customDomain.status !== 'active' && ' (pending)'}
                      </span>
                    )}
                    <span className="text-dim text-xs">Created {formatDate(link.createdAt)}</span>
                    {link.expiresAt && (
                      <span className="text-dim text-xs">
                        Expires {formatDate(link.expiresAt)}
                      </span>
                    )}
                    {link.lastAccessedAt && (
                      <span className="text-dim text-xs">
                        Last accessed {formatDate(link.lastAccessedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      // Attaching a domain is a paid feature; managing an existing one isn't gated
                      if (!link.customDomain?.domain && !can('customDomain')) return promptUpgrade({ feature: 'customDomain' });
                      setDomainLink(link);
                    }}
                    className={`p-2 rounded-lg transition-colors hover:bg-white/5 ${link.customDomain?.status === 'active' ? 'text-green-400' : 'text-muted hover:text-white'}`}
                    title={link.customDomain?.domain ? `Custom domain: ${link.customDomain.domain}` : 'Connect custom domain'}
                  >
                    <Globe size={14} />
                  </button>
                  <button
                    onClick={() => copyToClipboard(link)}
                    className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors"
                    title="Copy link"
                  >
                    {copiedId === link._id ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                  </button>
                  <a
                    href={getPortalUrl(link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors"
                    title="Open portal"
                  >
                    <ExternalLink size={14} />
                  </a>
                  <button
                    onClick={() => toggleMutation.mutate({ id: link._id, isActive: !link.isActive })}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      link.isActive
                        ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20'
                        : 'bg-white/5 text-muted hover:bg-white/10'
                    }`}
                    title={link.isActive ? 'Deactivate' : 'Activate'}
                  >
                    {link.isActive ? 'On' : 'Off'}
                  </button>
                  <button
                    onClick={() => handleDelete(link)}
                    className="p-2 rounded-lg text-muted hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete link"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>}

      {domainLink && (() => {
        // Re-read from the live query so verify/save results show without reopening
        const fresh = links.find((l) => l._id === domainLink._id) || domainLink;
        return (
          <PortalCustomDomainModal
            open={!!domainLink}
            onClose={() => setDomainLink(null)}
            linkId={fresh._id}
            linkName={fresh.name}
            customDomain={fresh.customDomain?.domain ? fresh.customDomain : null}
            onChanged={() => queryClient.invalidateQueries({ queryKey: ['portal-links', projectId] })}
          />
        );
      })()}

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

      {/* Create Portal Link Modal */}
      <Modal
        open={showCreate}
        onClose={() => { setShowCreate(false); setLinkName(''); setExpiresAt(''); }}
        title="Create Portal Link"
        subtitle="Generate a shareable read-only dashboard link for your client."
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <Input
            label="Link Name"
            placeholder='e.g. "Client Dashboard for Acme Corp"'
            value={linkName}
            onChange={e => setLinkName(e.target.value)}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted">Expiration Date (optional)</label>
            <input
              type="date"
              value={expiresAt}
              onChange={e => setExpiresAt(e.target.value)}
              className="w-full bg-input-bg border border-input-border rounded-xl text-[13px] text-white placeholder:text-dim outline-none transition-colors duration-150 focus:border-accent/60 py-3 px-4"
            />
            <p className="text-dim text-xs">Leave empty for a link that never expires.</p>
          </div>
          <div className="flex justify-end gap-3 mt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { setShowCreate(false); setLinkName(''); setExpiresAt(''); }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Create Link
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
