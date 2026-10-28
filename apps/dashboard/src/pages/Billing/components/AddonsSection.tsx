import { Sparkles, Globe, Loader2, Plus, X, FolderKanban, FileText } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { useQueryClient } from '@tanstack/react-query';
import { useAddons, useRemoveAddon } from '@/hooks/queries/useBilling';
import type { AddonState } from '@/hooks/queries/useBilling';
import { useAddonModal } from '@/store/addonModalStore';
import { useNavigate } from 'react-router-dom';
import { formatDate } from '@/utils/formatters';

// How an add-on's price is shown. A free one (100% coupon) gets the list
// price struck through and "Free", with when it ends; an unclaimed offer is
// shown the same way so the customer sees what they would save.
// On an annual plan the add-on bills yearly too (Stripe keeps every item on
// one interval), so the block shows the yearly figure there.
function PriceBlock({ addon, fallback, note, interval = 'monthly' }: { addon?: AddonState; fallback: number; note: string; interval?: string }) {
  const yearly = interval === 'yearly';
  const price = yearly ? (addon?.pricePerInterval ?? fallback * 12) : (addon?.price ?? fallback);
  const per = yearly ? 'year' : 'month';
  if (addon?.freeForAll) {
    return (
      <div className="text-right shrink-0">
        <p className="font-bold"><s className="text-dim font-normal text-sm mr-1.5">£{price}</s><span className="text-green-300">Free</span></p>
        <p className="text-dim text-[11px]">included on every account</p>
      </div>
    );
  }
  const d = addon?.discount;
  const p = addon?.promo;
  const held = addon && addon.status !== 'none';
  const free = held ? !!d?.free : !!p && p.percentOff >= 100;
  if (!free) {
    return (
      <div className="text-right shrink-0">
        <p className="text-white font-bold">£{price}<span className="text-muted text-xs font-normal">/{per}</span></p>
        <p className="text-dim text-[11px]">{note}</p>
      </div>
    );
  }
  const months = held ? d?.freeMonths : p?.freeMonths;
  return (
    <div className="text-right shrink-0">
      <p className="font-bold"><s className="text-dim font-normal text-sm mr-1.5">£{price}</s><span className="text-green-300">Free</span></p>
      <p className="text-dim text-[11px]">{months ? `for ${months} months, then £${price}/${per}` : held && d?.duration === 'once' ? `this period, then £${price}/${per}` : note}</p>
    </div>
  );
}

// Status line for a held add-on, honest about what is free.
function heldLabel(addon: AddonState, renewsAt: string | null | undefined): string {
  const d = addon.discount;
  const when = addon.endsAt || d?.freeUntil || renewsAt;
  if (addon.status === 'cancelling') return d?.free ? `Cancelled · free until it ends ${addon.endsAt ? formatDate(addon.endsAt) : 'at period end'}` : `Cancelled · ends ${addon.endsAt ? formatDate(addon.endsAt) : 'at period end'}`;
  if (d?.free && d.duration === 'forever') return 'Active · free on your account';
  if (d?.free) return `Active · free until ${when ? formatDate(when) : 'the end of the period'}, then £${addon.price}/month`;
  return `Active${renewsAt ? ` · renews ${formatDate(renewsAt)}` : ''}`;
}

// Paid add-ons on top of the plan. A paid plan shows only the add-ons the
// internal dashboard lists for sale on it (plus anything already held). Free
// shows both as an upsell: the buttons open the same modal, which explains a
// paid plan is needed.
export default function AddonsSection() {
  const { data, isLoading } = useAddons();
  const qc = useQueryClient();
  const remove = useRemoveAddon();
  const openAddon = useAddonModal((s) => s.openAddon);
  const { toast, confirm } = useToast();
  const navigate = useNavigate();

  // Match on what an add-on GRANTS — on a test plan these resolve to the £1
  // clones and the whole section works unchanged.
  const connectors = data?.addons.find((a) => a.featureKey === 'connectors');
  const docs = data?.addons.find((a) => a.featureKey === 'docsConnector');
  const domain = data?.addons.find((a) => a.featureKey === 'customDomain');
  const projects = data?.projects || [];
  const onFree = !data?.eligible || data?.planSlug === 'free';
  const showConnectors = !!connectors || onFree;
  const showDocs = !!docs || onFree;
  const showDomain = !!domain || onFree || projects.length > 0;
  const activeDomains = projects.filter((p) => p.status === 'active').length;
  const per = data?.interval === 'yearly' ? 'year' : 'month';

  const cancel = async (key: string, projectId?: string, label?: string) => {
    if (!(await confirm(`Cancel ${label || 'this add-on'}? It stays active until ${data?.renewsAt ? formatDate(data.renewsAt) : 'the end of the paid period'} and is not renewed. No refund for the current period.`))) return;
    remove.mutate({ key, projectId }, {
      onSuccess: async (d: any) => {
        // The server (DB + Stripe) is the only source of truth: re-read it
        // before anything on the page changes.
        await qc.refetchQueries({ queryKey: ['addons'], type: 'all' });
        await qc.refetchQueries({ queryKey: ['subscription'] });
        toast(d?.message || 'Add-on will end at the period end', 'success');
      },
      onError: (e: any) => toast(e?.response?.data?.message || 'Could not cancel the add-on', 'error'),
    });
  };

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-white text-lg font-semibold">Add-ons</h2>
        <p className="text-muted text-sm mt-1">Extras billed with your plan. Add them from here or the moment you need them in the app.</p>
      </div>

      {isLoading ? (
        <div className="text-muted text-sm flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Loading add-ons…</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Google Sheets connector — account-wide */}
          {showConnectors && (<div className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0"><Sparkles size={16} className="text-accent" /></div>
                <div className="min-w-0">
                  <p className="text-white font-semibold text-sm">{connectors?.name || 'Google Sheets connector'}{connectors?.isTest && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-300 font-medium">TEST</span>}</p>
                  <p className="text-muted text-xs mt-0.5">{connectors?.description || 'Live spreadsheets for every bot on your account.'}</p>
                </div>
              </div>
              <PriceBlock addon={connectors} fallback={10} note="whole account" interval={data?.interval} />
            </div>
            {connectors?.promo && !connectors.freeForAll && (
              <div className="rounded-lg border border-green-500/30 bg-green-500/[0.07] px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-green-300 text-xs min-w-0">
                  {connectors.promo.freeMonths
                    ? <><span className="text-white">{connectors.status === 'cancelling' ? 'Keep it free' : 'Free'} for {connectors.promo.freeMonths} months</span>{connectors.promo.claimBy ? <> if you claim by <span className="text-white">{formatDate(connectors.promo.claimBy)}</span></> : null}, then £{connectors.price}/month. Cancel anytime.</>
                    : connectors.promo.percentOff >= 100 ? <><span className="text-white">Free</span>{connectors.promo.claimBy ? <> if you claim by <span className="text-white">{formatDate(connectors.promo.claimBy)}</span></> : null}. Cancel anytime.</> : <>{connectors.promo.percentOff}% off{connectors.promo.claimBy ? <> until {formatDate(connectors.promo.claimBy)}</> : null}. Cancel anytime.</>}
                  {connectors.promo.claimsLeft != null && connectors.promo.claimsLeft <= 10 && <> Only {connectors.promo.claimsLeft} left.</>}
                </p>
                <Button size="sm" onClick={() => openAddon({ key: 'connectors', couponCode: connectors.promo!.code })}>
                  {connectors.promo.percentOff >= 100 ? 'Claim it free' : 'Claim offer'}
                </Button>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06]">
              <div className="text-xs">
                {connectors?.status === 'active' && connectors.pendingPayment && <Badge variant="yellow" dot>Payment not completed — not active</Badge>}
                {connectors?.status === 'active' && !connectors.pendingPayment && <Badge variant="green" dot>{heldLabel(connectors, data?.renewsAt)}</Badge>}
                {connectors?.status === 'cancelling' && <Badge variant={connectors.discount?.free ? 'green' : 'yellow'}>{heldLabel(connectors, data?.renewsAt)}</Badge>}
                {(!connectors || connectors.status === 'none') && !connectors?.freeForAll && <span className="text-dim">Not added · cancel anytime</span>}
                {(!connectors || connectors.status === 'none') && connectors?.freeForAll && <Badge variant="green" dot>Included free on every account</Badge>}
              </div>
              {connectors?.freeForAll && connectors.status !== 'active' ? null : connectors?.status === 'active' ? (
                <div className="flex items-center gap-2">
                  {connectors.pendingPayment && connectors.payUrl && (
                    <Button size="sm" onClick={() => { window.open(connectors.payUrl!, '_blank', 'noopener'); }}>Complete payment</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => cancel(connectors!.key, undefined, 'the Google Sheets connector')} disabled={remove.isPending}><X size={13} /> Cancel</Button>
                </div>
              ) : (
                <Button size="sm" onClick={() => openAddon({ key: 'connectors' })}><Plus size={13} /> {connectors?.status === 'cancelling' ? 'Keep it' : 'Add'}</Button>
              )}
            </div>
          </div>)}
          {/* Google Docs connector — account-wide */}
          {showDocs && (<div className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0"><FileText size={16} className="text-accent" /></div>
                <div className="min-w-0">
                  <p className="text-white font-semibold text-sm">{docs?.name || 'Google Docs connector'}{docs?.isTest && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-300 font-medium">TEST</span>}</p>
                  <p className="text-muted text-xs mt-0.5">{docs?.description || 'Google Docs for every bot on your account, re-indexed when they change.'}</p>
                </div>
              </div>
              <PriceBlock addon={docs} fallback={5} note="whole account" interval={data?.interval} />
            </div>
            {docs?.promo && !docs.freeForAll && (
              <div className="rounded-lg border border-green-500/30 bg-green-500/[0.07] px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-green-300 text-xs min-w-0">
                  {docs.promo.freeMonths
                    ? <><span className="text-white">{docs.status === 'cancelling' ? 'Keep it free' : 'Free'} for {docs.promo.freeMonths} months</span>{docs.promo.claimBy ? <> if you claim by <span className="text-white">{formatDate(docs.promo.claimBy)}</span></> : null}, then £{docs.price}/month. Cancel anytime.</>
                    : docs.promo.percentOff >= 100 ? <><span className="text-white">Free</span>{docs.promo.claimBy ? <> if you claim by <span className="text-white">{formatDate(docs.promo.claimBy)}</span></> : null}. Cancel anytime.</> : <>{docs.promo.percentOff}% off{docs.promo.claimBy ? <> until {formatDate(docs.promo.claimBy)}</> : null}. Cancel anytime.</>}
                  {docs.promo.claimsLeft != null && docs.promo.claimsLeft <= 10 && <> Only {docs.promo.claimsLeft} left.</>}
                </p>
                <Button size="sm" onClick={() => openAddon({ key: 'docsConnector', couponCode: docs.promo!.code })}>
                  {docs.promo.percentOff >= 100 ? 'Claim it free' : 'Claim offer'}
                </Button>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.06]">
              <div className="text-xs">
                {docs?.status === 'active' && docs.pendingPayment && <Badge variant="yellow" dot>Payment not completed — not active</Badge>}
                {docs?.status === 'active' && !docs.pendingPayment && <Badge variant="green" dot>{heldLabel(docs, data?.renewsAt)}</Badge>}
                {docs?.status === 'cancelling' && <Badge variant={docs.discount?.free ? 'green' : 'yellow'}>{heldLabel(docs, data?.renewsAt)}</Badge>}
                {(!docs || docs.status === 'none') && !docs?.freeForAll && <span className="text-dim">Not added · cancel anytime</span>}
                {(!docs || docs.status === 'none') && docs?.freeForAll && <Badge variant="green" dot>Included free on every account</Badge>}
              </div>
              {docs?.freeForAll && docs.status !== 'active' ? null : docs?.status === 'active' ? (
                <div className="flex items-center gap-2">
                  {docs.pendingPayment && docs.payUrl && (
                    <Button size="sm" onClick={() => { window.open(docs.payUrl!, '_blank', 'noopener'); }}>Complete payment</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => cancel(docs!.key, undefined, 'the Google Docs connector')} disabled={remove.isPending}><X size={13} /> Cancel</Button>
                </div>
              ) : (
                <Button size="sm" onClick={() => openAddon({ key: 'docsConnector' })}><Plus size={13} /> {docs?.status === 'cancelling' ? 'Keep it' : 'Add'}</Button>
              )}
            </div>
          </div>)}

          {/* Custom domain — per project */}
          {showDomain && (<div className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0"><Globe size={16} className="text-accent" /></div>
                <div className="min-w-0">
                  <p className="text-white font-semibold text-sm">{domain?.name || 'Custom domain'}{domain?.isTest && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-300 font-medium">TEST</span>}</p>
                  <p className="text-muted text-xs mt-0.5">{domain?.description || 'Your own domain on a project\'s client portal, with SSL.'}</p>
                </div>
              </div>
              {domain?.freeForAll ? (
                <div className="text-right shrink-0">
                  <p className="font-bold"><s className="text-dim font-normal text-sm mr-1.5">£{domain.price}</s><span className="text-green-300">Free</span></p>
                  <p className="text-dim text-[11px]">included on every account</p>
                </div>
              ) : (
              <div className="text-right shrink-0">
                <p className="text-white font-bold">£{domain?.price ?? 20}<span className="text-muted text-xs font-normal">/month</span></p>
                <p className="text-dim text-[11px]">per project · Business &amp; Enterprise</p>
              </div>
              )}
            </div>
            <div className="pt-1 border-t border-white/[0.06]">
              {domain?.freeForAll && projects.length === 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <Badge variant="green" dot>Included free on every account</Badge>
                  <span className="text-dim text-xs">Connect a domain from any project's Client Portal section.</span>
                </div>
              ) : domain && domain.available === false ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-dim text-xs">Custom domains run on the client portal, which Pro, Business and Enterprise include.</span>
                  <Button size="sm" onClick={() => navigate('/billing?scrollToPlans=1')}>Upgrade now</Button>
                </div>
              ) : projects.length === 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-dim text-xs">No projects yet. Add it from a project's Client Portal section.</span>
                  <Button size="sm" variant="outline" onClick={() => openAddon({ key: 'customDomain' })}><Plus size={13} /> How it works</Button>
                </div>
              ) : (
                <ul className="flex flex-col divide-y divide-white/[0.06]">
                  {projects.map((p) => (
                    <li key={p._id} className="flex items-center justify-between gap-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderKanban size={13} className="text-accent shrink-0" />
                        <span className="text-white text-sm truncate">{p.name}</span>
                        {p.status === 'cancelling' && <Badge variant="yellow">Ends {p.endsAt ? formatDate(p.endsAt) : 'at period end'}</Badge>}
                        {p.status === 'active' && p.pendingPayment && <Badge variant="yellow" dot>Payment not completed</Badge>}
                        {p.status === 'active' && !p.pendingPayment && <Badge variant="green" dot>Active</Badge>}
                      </div>
                      {p.status === 'active' ? (
                        <div className="flex items-center gap-1">
                          {p.pendingPayment && p.payUrl && <Button size="sm" onClick={() => { window.open(p.payUrl!, '_blank', 'noopener'); }}>Complete payment</Button>}
                          <Button size="sm" variant="ghost" onClick={() => cancel(domain!.key, p._id, `the custom domain for ${p.name}`)} disabled={remove.isPending}><X size={13} /></Button>
                        </div>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => openAddon({ key: 'customDomain', projectId: p._id })}>Keep it</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {activeDomains > 0 && (
                <p className="text-dim text-[11px] mt-2">{activeDomains} project{activeDomains === 1 ? '' : 's'} · £{(domain?.price ?? 20) * activeDomains * (data?.interval === 'yearly' ? 12 : 1)}/{per}</p>
              )}
            </div>
          </div>)}
          {!showConnectors && !showDomain && (
            <p className="text-muted text-sm lg:col-span-2">No add-ons are available on your plan.</p>
          )}
        </div>
      )}
    </div>
  );
}
