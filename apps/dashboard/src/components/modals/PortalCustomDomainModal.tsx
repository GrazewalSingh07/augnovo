import { useState, useEffect } from 'react';
import { Globe, Copy, RefreshCw, Trash2, Loader2, CreditCard } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';
import { useEntitlements } from '@/hooks/useEntitlements';
import { usePreviewAddon, useAddons, hereForReturn } from '@/hooks/queries/useBilling';
import { formatDate } from '@/utils/formatters';
import { useQueryClient } from '@tanstack/react-query';

export interface PortalCustomDomain {
  domain?: string;
  status?: 'pending_dns' | 'pending_cert' | 'active' | 'error';
  cnameTarget?: string;
  lastError?: string;
  verifiedAt?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  linkId: string;
  linkName: string;
  projectId: string;
  customDomain: PortalCustomDomain | null;
  onChanged: () => void; // invalidate the links query
}

export default function PortalCustomDomainModal({ open, onClose, linkId, linkName, projectId, customDomain, onChanged }: Props) {
  const [domainInput, setDomainInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const { toast, confirm } = useToast();
  const queryClient = useQueryClient();

  const current = customDomain?.domain ? customDomain : null;

  // Attaching a domain starts the £/month add-on for this project (billing
  // begins the moment we start paying for the tenant). Quote it up front so
  // the confirm button says exactly what happens today.
  const { hasProjectAddon } = useEntitlements();
  const alreadyPaid = hasProjectAddon(projectId);
  const { data: addons } = useAddons(open && !current && !alreadyPaid);
  const domainAddon = addons?.addons.find((a) => a.featureKey === 'customDomain');
  const price = domainAddon?.price ?? 20;
  const preview = usePreviewAddon();
  useEffect(() => {
    if (open && !current && !alreadyPaid && domainAddon) preview.mutate({ key: domainAddon.key, projectId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current, alreadyPaid, projectId, domainAddon?.key]);
  const quote = preview.data;
  const previewErr = (preview.error as any)?.response?.data;
  const needsCard = previewErr?.code === 'PAYMENT_METHOD_REQUIRED' && typeof previewErr?.setupUrl === 'string';
  const quoteError = preview.isError && !needsCard ? (previewErr?.message || 'Could not quote the add-on right now.') : '';
  const willCharge = !alreadyPaid;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/portal/links/${linkId}/custom-domain`, { domain: domainInput.trim(), returnTo: hereForReturn() });
      if (data?.paymentRequired && data?.payUrl) {
        // Nothing before payment: the domain is not attached yet. The bank
        // wants the cardholder to confirm the charge first.
        window.open(data.payUrl, '_blank', 'noopener');
        toast(data.message || 'Confirm the charge with your bank in the new tab, then connect the domain', 'info');
        queryClient.invalidateQueries({ queryKey: ['addons'] });
        return;
      }
      toast(willCharge ? 'Domain connected and add-on started — add the CNAME record, then press Check status' : 'Domain saved — add the CNAME record, then press Check status', 'success');
      setDomainInput('');
      onChanged();
      queryClient.invalidateQueries({ queryKey: ['addons'] });
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    } catch (e: any) {
      const d = e.response?.data;
      if (d?.code === 'PAYMENT_METHOD_REQUIRED' && d?.setupUrl) { window.location.href = d.setupUrl; return; }
      if (d?.code === 'ADDON_PAYMENT_FAILED') {
        toast(`${d.message}${d.setupUrl ? ' Use "Update card" on the Billing page, then try again.' : ''}`, 'error');
        return;
      }
      toast(d?.message || 'Failed to save domain', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    setChecking(true);
    try {
      const res = await api.post(`/portal/links/${linkId}/custom-domain/verify`);
      onChanged();
      if (res.data?.customDomain?.status === 'active') {
        toast('Domain is live — the portal now serves on it', 'success');
      } else {
        toast(res.data?.customDomain?.lastError || 'Not detected yet — DNS can take a while to propagate', 'error');
      }
    } catch (e: any) {
      toast(e.response?.data?.message || 'Check failed — please try again', 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleRemove = async () => {
    if (!(await confirm(`Disconnect ${current?.domain}? The portal stays available on its augnovo.com subdomain. The £${price}/month add-on for this project ends at the end of the current billing period (no refund).`))) return;
    try {
      await api.delete(`/portal/links/${linkId}/custom-domain`);
      toast('Domain disconnected — the add-on ends at period end', 'success');
      onChanged();
      queryClient.invalidateQueries({ queryKey: ['addons'] });
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to disconnect', 'error');
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    toast('Copied', 'success');
  };

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-1">
          <Globe size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Custom Domain</h2>
        </div>
        <p className="text-muted text-xs mb-6">
          Serve the "{linkName}" portal on your client's own domain instead of the augnovo.com subdomain.
        </p>

        {current ? (
          <div className="flex flex-col gap-4">
            <div className="bg-input-bg border border-border rounded-xl p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-white text-sm font-medium truncate">{current.domain}</p>
                  {current.status === 'active' && current.verifiedAt && (
                    <p className="text-dim text-xs mt-0.5">Serving traffic since {new Date(current.verifiedAt).toLocaleDateString()}</p>
                  )}
                  {current.status !== 'active' && current.lastError && (
                    <p className="text-yellow-400/80 text-xs mt-0.5">{current.lastError}</p>
                  )}
                </div>
                <div className="shrink-0">
                  {current.status === 'active' && <Badge variant="green" dot>Live</Badge>}
                  {current.status === 'pending_dns' && <Badge variant="yellow">Waiting on DNS</Badge>}
                  {current.status === 'pending_cert' && <Badge variant="yellow">Issuing certificate</Badge>}
                  {current.status === 'error' && <Badge variant="red">Error</Badge>}
                </div>
              </div>
            </div>

            {current.status === 'pending_cert' && (
              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-white text-xs font-semibold mb-1">DNS is set up — issuing the SSL certificate</p>
                <p className="text-dim text-xs">
                  This usually takes a minute or two. Press Check status to finish once it's issued.
                </p>
              </div>
            )}

            {(current.status === 'pending_dns' || current.status === 'error') && (
              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-white text-xs font-semibold mb-1">Add this DNS record at your domain provider</p>
                <p className="text-muted text-[11px] mb-3">Routes traffic for {current.domain} to the portal</p>
                <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 text-xs bg-input-bg border border-input-border rounded-lg px-3 py-2">
                  <span className="text-muted">Type</span>
                  <code className="text-white">CNAME</code>
                  <span />
                  <span className="text-muted">Name</span>
                  <code className="text-white truncate">{current.domain}</code>
                  <button onClick={() => copyText(current.domain!)} className="text-muted hover:text-white transition-colors" title="Copy name">
                    <Copy size={12} />
                  </button>
                  <span className="text-muted">Value</span>
                  <code className="text-white truncate">{current.cnameTarget || '— not configured, contact support —'}</code>
                  {current.cnameTarget ? (
                    <button onClick={() => copyText(current.cnameTarget!)} className="text-muted hover:text-white transition-colors" title="Copy value">
                      <Copy size={12} />
                    </button>
                  ) : <span />}
                </div>
                <p className="text-dim text-xs mt-3">
                  Once the record is live, press Check status — the SSL certificate is then issued automatically. DNS changes usually propagate in minutes, but can take up to an hour.
                </p>
              </div>
            )}

            <p className="text-dim text-xs">Billed as the Custom domain add-on for this project, £{price}/month with your plan. Disconnecting ends it at the end of the current period.</p>

            <div className="flex justify-between gap-3 pt-4 border-t border-border">
              <Button variant="outline" onClick={handleRemove}>
                <Trash2 size={14} /> Disconnect
              </Button>
              <div className="flex gap-3">
                <Button variant="outline" onClick={onClose}>Close</Button>
                <Button onClick={handleVerify} loading={checking}>
                  <RefreshCw size={14} /> Check status
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label className="text-muted text-sm font-medium">Domain</label>
              <input maxLength={200}
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="portal.yourcompany.com"
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
              />
              <p className="text-dim text-xs">
                Use a subdomain your client controls (e.g. portal.theircompany.com). You'll get a CNAME record to add after saving.
              </p>
            </div>

            {willCharge && (
              <div className="rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
                <p className="text-white font-medium">£{price}/month for this project</p>
                {preview.isPending ? (
                  <p className="text-muted text-xs mt-1 flex items-center gap-2"><Loader2 size={12} className="animate-spin" /> Calculating today's charge…</p>
                ) : needsCard ? (
                  <p className="text-muted text-xs mt-1 flex items-center gap-2"><CreditCard size={12} className="text-accent" /> No card on file — your plan was activated with a coupon. Add a card to start the add-on; you'll come straight back here.</p>
                ) : quoteError ? (
                  <p className="text-red-400 text-xs mt-1">{quoteError}</p>
                ) : quote ? (
                  <p className="text-muted text-xs mt-1">
                    {quote.reactivation
                      ? 'Already paid for this period — nothing is charged today.'
                      : `£${(quote.amountDueNow ?? price).toFixed(2)} charged today for the rest of this period, then £${quote.perInterval.toFixed(2)} each ${quote.interval === 'yearly' ? 'year' : 'month'} with your plan`}
                    {quote.renewsAt ? ` (next renewal ${formatDate(quote.renewsAt)}).` : '.'}
                    {' '}Billing starts when the domain is connected and ends at period end if you disconnect it.
                  </p>
                ) : null}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-border">
              <Button variant="outline" type="button" onClick={onClose}>Cancel</Button>
              {willCharge && needsCard ? (
                <Button type="button" onClick={() => { window.location.href = previewErr.setupUrl; }}><CreditCard size={14} /> Add a card</Button>
              ) : (
                <Button type="submit" loading={saving} disabled={!domainInput.trim() || (willCharge && (preview.isPending || !!quoteError))}>
                  {willCharge && quote && !quote.reactivation ? `Connect domain · £${(quote.amountDueNow ?? price).toFixed(2)} today` : 'Connect domain'}
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
