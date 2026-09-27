import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Globe, Copy, Check, ExternalLink, Users, FolderKanban, Search, Lock } from 'lucide-react';
import api from '@/services/client';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import PortalCustomDomainModal from '@/components/modals/PortalCustomDomainModal';
import type { PortalCustomDomain } from '@/components/modals/PortalCustomDomainModal';
import { useToast } from '@/components/ui/Toast';
import { useEntitlements } from '@/hooks/useEntitlements';
import { formatDate } from '@/utils/formatters';

interface PortalRow {
  _id: string;
  name: string;
  token: string;
  subdomain?: string;
  customDomain?: PortalCustomDomain;
  isActive: boolean;
  lastAccessedAt: string | null;
  createdAt: string;
  clientCount: number;
  project: { _id: string; name: string; clientName?: string };
}

const urlOf = (p: PortalRow) =>
  p.customDomain?.status === 'active' && p.customDomain.domain
    ? `https://${p.customDomain.domain}`
    : `https://${p.subdomain}.portal.augnovo.com`;

// Every client portal across the account in one place — the project page
// shows just its own portal; this is the overview for the agency.
export default function ClientPortals() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { can, promptAddon, hasProjectAddon } = useEntitlements();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [domainFor, setDomainFor] = useState<PortalRow | null>(null);

  const unlocked = can('clientPortal');

  const { data: portals = [], isLoading } = useQuery<PortalRow[]>({
    queryKey: ['portal-links', 'all'],
    queryFn: () => api.get('/portal/links').then((r) => (Array.isArray(r.data) ? r.data : [])),
    enabled: unlocked,
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/portal/links/${id}`, { isActive }).then((r) => r.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['portal-links'] }),
    onError: () => toast('Failed to update portal', 'error'),
  });

  const copy = (p: PortalRow) => {
    navigator.clipboard.writeText(urlOf(p));
    setCopied(p._id);
    toast('Link copied', 'success');
    setTimeout(() => setCopied(null), 1500);
  };

  const rows = portals.filter((p) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [p.project.name, p.project.clientName, p.name, p.subdomain, p.customDomain?.domain].some((v) => (v || '').toLowerCase().includes(s));
  });

  const fresh = domainFor ? portals.find((p) => p._id === domainFor._id) || domainFor : null;

  return (
    <div className="px-4 md:px-7 py-6 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Client Portals</h1>
          <p className="text-muted text-sm mt-1">Every project's portal: the link you share, its custom domain, and who has access.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search projects or domains…"
            className="w-full bg-input-bg border border-input-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-dim outline-none focus:border-accent"
          />
        </div>
      </div>

      {!unlocked ? (
        // Feature stays visible on every plan — it must explain itself and
        // point at the upgrade rather than render an empty table.
        <div className="rounded-2xl border border-border bg-card p-8 md:p-12 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/20 flex items-center justify-center">
            <Lock size={20} className="text-accent" />
          </div>
          <div className="max-w-md">
            <p className="text-white font-semibold">Client Portals are available on Business and Enterprise</p>
            <p className="text-muted text-sm mt-2">
              Give each client a branded, password-protected portal on your own domain where they can chat with their bot,
              see usage, and raise issues straight to you. Upgrade to Business to unlock it.
            </p>
          </div>
          <ul className="text-left text-sm text-gray-300 space-y-1.5">
            {['One portal per project with invite-only client access', 'Optional custom domain add-on with SSL (£20/project/month)', 'Issue tracking with priorities and email alerts', 'Per-project credit allocation and usage view'].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check size={14} className="text-accent shrink-0" /> {t}</li>
            ))}
          </ul>
          {/* Straight to the plans — no second modal in between */}
          <Button onClick={() => navigate('/billing?scrollToPlans=1')}>Upgrade now</Button>
        </div>
      ) : (
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="hidden md:grid items-center gap-3 px-4 py-2.5 border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-dim
          md:grid-cols-[minmax(0,1.6fr)_minmax(0,2fr)_minmax(0,1.4fr)_5rem_6rem_5.5rem_auto]">
          <span>Project</span><span>Portal link</span><span>Custom domain</span><span>Clients</span><span>Last opened</span><span>Status</span><span />
        </div>

        {isLoading ? (
          <div className="p-6 text-muted text-sm">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="text-center py-14">
            <Globe size={24} className="mx-auto text-dim mb-3" />
            <p className="text-white text-sm font-medium">{q ? 'No portals match' : 'No portals yet'}</p>
            <p className="text-muted text-xs mt-1">A portal is created for each project the first time you open its Client Portal section.</p>
          </div>
        ) : rows.map((p) => (
          <div key={p._id} className="grid items-center gap-3 px-4 py-3 border-b border-white/[0.06] last:border-0 hover:bg-white/[0.03] transition-colors
            grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.6fr)_minmax(0,2fr)_minmax(0,1.4fr)_5rem_6rem_5.5rem_auto]">
            <div className="min-w-0">
              <Link to={`/portals/${p._id}`} className="flex items-center gap-2 min-w-0 group" title="Open portal settings">
                <FolderKanban size={14} className="text-accent shrink-0" />
                <span className="text-white text-sm font-medium truncate group-hover:underline">{p.project.name}</span>
              </Link>
              {p.project.clientName && <p className="text-dim text-xs truncate pl-6">{p.project.clientName}</p>}
            </div>
            <div className="hidden md:flex items-center gap-1.5 min-w-0">
              <a href={urlOf(p)} target="_blank" rel="noopener noreferrer" className="text-accent text-xs truncate hover:underline">{urlOf(p).replace(/^https:\/\//, '')}</a>
              <button onClick={() => copy(p)} className="text-muted hover:text-white shrink-0" title="Copy link" aria-label="Copy link">
                {copied === p._id ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
              </button>
            </div>
            <div className="hidden md:block min-w-0">
              {p.customDomain?.domain ? (
                <button onClick={() => setDomainFor(p)} className={`text-xs truncate max-w-full text-left hover:underline ${p.customDomain.status === 'active' ? 'text-green-400' : 'text-yellow-400'}`} title="Manage custom domain">
                  {p.customDomain.domain}{p.customDomain.status !== 'active' && ' (pending)'}
                </button>
              ) : (
                <button
                  onClick={() => (hasProjectAddon(p.project._id) ? setDomainFor(p) : promptAddon({ key: 'customDomain', projectId: p.project._id }))}
                  className="text-dim text-xs hover:text-white"
                >
                  + Add domain
                </button>
              )}
            </div>
            <span className="hidden md:flex items-center gap-1 text-muted text-xs"><Users size={12} /> {p.clientCount}</span>
            <span className="hidden md:block text-muted text-xs truncate">{p.lastAccessedAt ? formatDate(p.lastAccessedAt) : '—'}</span>
            <div className="hidden md:block">
              {p.isActive ? <Badge variant="green" dot>Live</Badge> : <Badge variant="gray">Off</Badge>}
            </div>
            <div className="flex items-center justify-end gap-1">
              <a href={urlOf(p)} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg text-muted hover:text-white hover:bg-white/5" title="Open portal" aria-label="Open portal">
                <ExternalLink size={14} />
              </a>
              <button
                onClick={() => toggle.mutate({ id: p._id, isActive: !p.isActive })}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${p.isActive ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20' : 'bg-white/5 text-muted hover:bg-white/10'}`}
              >
                {p.isActive ? 'On' : 'Off'}
              </button>
              <Button size="sm" variant="ghost" className="md:hidden" onClick={() => copy(p)}><Copy size={13} /></Button>
            </div>
          </div>
        ))}
      </div>
      )}

      {fresh && (
        <PortalCustomDomainModal
          open={!!domainFor}
          onClose={() => setDomainFor(null)}
          linkId={fresh._id}
          linkName={fresh.name}
          customDomain={fresh.customDomain?.domain ? fresh.customDomain : null}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['portal-links'] })}
        />
      )}
    </div>
  );
}
