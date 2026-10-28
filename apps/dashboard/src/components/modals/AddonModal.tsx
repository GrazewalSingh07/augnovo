import { useState } from 'react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Globe, ArrowRight, Loader2, Check, CreditCard, FileText } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useAddonModal } from '@/store/addonModalStore';
import { useAddons, usePreviewAddon, useAddAddon } from '@/hooks/queries/useBilling';
import { useProjects } from '@/hooks/queries';
import { formatDate } from '@/utils/formatters';

const COPY = {
  connectors: {
    icon: Sparkles,
    title: 'Google Sheets connector',
    blurb: 'Connect live spreadsheets to every bot on your account. Prices, stock, trackers and schedules are read at answer time, so they are always current.',
    points: ['Works on all projects and bots', 'Sign in with Google and pick the sheet — no sharing step', 'Search, filter and totals over your rows, read live'],
  },
  docsConnector: {
    icon: FileText,
    title: 'Google Docs connector',
    blurb: 'Connect Google Docs to every bot on your account — policies, handbooks, guides. Each doc is indexed once and re-indexed automatically when it changes.',
    points: ['Works on all projects and bots', 'Sign in with Google and pick the doc — no sharing step', 'Edits picked up within 15 minutes, re-indexed at most once an hour'],
  },
  customDomain: {
    icon: Globe,
    title: 'Custom domain',
    blurb: 'Serve this project\'s client portal on your own domain with SSL, with no Augnovo branding in the address bar.',
    points: ['One domain per project', 'SSL certificate issued and renewed for you', 'Billed per project, cancel any time'],
  },
} as const;

// One purchase flow for both add-ons. Shows the price, quotes the prorated
// charge for today, and adds the item to the subscription on confirm. On a
// Free plan it explains that add-ons need a paid plan and links to upgrade.
export default function AddonModal() {
  const { open, addonKey, projectId, couponCode: presetCoupon, closeAddon } = useAddonModal();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data: addons } = useAddons(open);
  const { data: projectsData } = useProjects();
  const preview = usePreviewAddon();
  const add = useAddAddon();
  // Declined-charge state. Declared with the other hooks, above the early
  // return below — React requires the same hooks in the same order every render.
  const [payError, setPayError] = useState<{ message: string; setupUrl?: string | null } | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');

  // `addonKey` is the feature; the catalog decides which record sells it.
  const addon = addons?.addons.find((a) => a.featureKey === addonKey) || null;
  const sellKey = addon?.key || addonKey || '';
  const eligible = !!addons?.eligible;
  const projects: any[] = Array.isArray((projectsData as any)?.projects) ? (projectsData as any).projects : Array.isArray(projectsData) ? (projectsData as any) : [];
  const project = projectId ? projects.find((p) => p._id === projectId) : null;

  useEffect(() => {
    const blocked = addon?.available === false;
    // An offer claimed from the billing page arrives pre-applied, so the
    // customer never has to know a code existed.
    const code = appliedCoupon || presetCoupon || '';
    if (code && code !== appliedCoupon) setAppliedCoupon(code);
    if (open && addonKey && eligible && !blocked && addon && !addon.freeForAll) preview.mutate({ key: addon.key, projectId, couponCode: code || undefined, returnTo: returnHere(addonKey, projectId, code) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, addonKey, projectId, eligible, addon?.key, appliedCoupon]);

  const applyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code || !addon) return;
    setCouponError('');
    preview.mutate({ key: addon.key, projectId, couponCode: code, returnTo: returnHere(addonKey, projectId, code) }, {
      onSuccess: () => setAppliedCoupon(code),
      onError: (e: any) => { setAppliedCoupon(''); setCouponError(e?.response?.data?.message || 'That coupon cannot be used here'); },
    });
  };
  const removeCoupon = () => { setAppliedCoupon(''); setCouponInput(''); setCouponError(''); };

  if (!open || !addonKey) return null;
  const copy = COPY[addonKey];
  const Icon = copy.icon;
  const needsProject = addonKey === 'customDomain' && !projectId;
  const needsPlan = !!addon && addon.available === false; // e.g. custom domain below Business
  const quote = preview.data;
  const perMonth = addon?.price ?? 20;
  const previewErr = (preview.error as any)?.response?.data;
  const needsCard = previewErr?.code === 'PAYMENT_METHOD_REQUIRED' && typeof previewErr?.setupUrl === 'string';
  // Where Stripe's card page sends the customer back: the billing page with
  // enough in the URL to reopen THIS add-on with the same coupon, so adding a
  // card never loses the claim.
  const returnHere = (key: string | null, pid: string | null, code: string) => {
    const q = new URLSearchParams();
    if (key) q.set('addon', key);
    if (pid) q.set('projectId', pid);
    if (code) q.set('coupon', code);
    return `/billing?${q.toString()}`;
  };

  const confirm = () => {
    setPayError(null);
    add.mutate({ key: sellKey, projectId, couponCode: appliedCoupon || undefined, returnTo: returnHere(addonKey, projectId, appliedCoupon) }, {
      onSuccess: (data: any) => {
        // The add-on is on the plan, but the bank wants the cardholder to
        // confirm the prorated charge — send them to Stripe's secure page.
        if (data?.paymentRequired && data?.payUrl) {
          // Stripe's page opens in a new tab; this tab keeps the dashboard
          // and shows the add-on as "payment not completed" until it is.
          window.open(data.payUrl, '_blank', 'noopener');
          toast(data.message || 'Confirm the charge with your bank in the new tab to finish adding this add-on', 'info');
          closeAddon();
          return;
        }
        if (data?.setupUrl) {
          // Activated on a 100% coupon with no card on file: collect one now
          // for renewals, in a new tab so the dashboard stays put.
          window.open(data.setupUrl, '_blank', 'noopener');
          toast(data.message || `${copy.title} activated — add a card so it keeps renewing`, 'success');
          closeAddon();
          return;
        }
        toast(`${copy.title} added to your plan`, 'success');
        closeAddon();
      },
      onError: (e: any) => {
        const d = e?.response?.data;
        if (d?.code === 'PAYMENT_METHOD_REQUIRED' && d?.setupUrl) { window.location.href = d.setupUrl; return; }
        if (d?.code === 'ADDON_PAYMENT_FAILED') {
          // Declined on the spot: nothing was added. Stay here so the
          // customer can try again or change the card.
          setPayError({ message: d.message, setupUrl: d.setupUrl });
          return;
        }
        toast(d?.message || 'Could not add the add-on', 'error');
      },
    });
  };

  return (
    <Modal open={open} onClose={closeAddon} title={copy.title} size="md">
      <div className="space-y-5 mt-2">
        {addon?.isTest && (
          <p className="text-[11px] font-semibold text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 rounded-lg px-3 py-1.5">
            TEST ADD-ON — £{addon.price}/month, only on test plans. Grants exactly what the real add-on does.
          </p>
        )}
        <div className="flex items-start gap-3 bg-accent/5 border border-accent/20 rounded-xl px-4 py-3">
          <Icon size={18} className="text-accent shrink-0 mt-0.5" />
          <div>
            <p className="text-white text-sm font-medium">
              {addon?.freeForAll ? <><s className="text-dim font-normal mr-1.5">£{perMonth}/month</s><span className="text-green-300">Free on every account right now</span></> : <>£{perMonth}/month{addonKey === 'customDomain' ? ' per project' : ''}</>}
              {addons?.interval === 'yearly' && <span className="text-muted font-normal"> (billed £{perMonth * 12}/year with your annual plan)</span>}
            </p>
            <p className="text-muted text-xs mt-1">{copy.blurb}</p>
            {project && <p className="text-accent text-xs mt-1">For project: <span className="font-medium">{project.name}</span></p>}
          </div>
        </div>

        <ul className="space-y-2">
          {copy.points.map((t) => (
            <li key={t} className="flex items-center gap-2 text-sm text-gray-300"><Check size={14} className="text-accent shrink-0" /> {t}</li>
          ))}
        </ul>

        {addon?.freeForAll ? (
          <div className="rounded-xl border border-green-500/20 bg-green-500/5 px-4 py-3">
            <p className="text-green-300 text-sm font-medium">Included free — nothing to buy</p>
            <p className="text-muted text-xs mt-1">{addonKey === 'customDomain' ? 'Connect a domain from the project\'s Client Portal section; no charge is made.' : 'It is already switched on for your account. Use it from a bot\'s Knowledge Sources.'}</p>
          </div>
        ) : !eligible ? (
          <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 px-4 py-3">
            <p className="text-yellow-300 text-sm font-medium">{addonKey === 'customDomain' ? 'Available on Pro and above' : 'Add-ons need a paid plan'}</p>
            <p className="text-muted text-xs mt-1">{addonKey === 'customDomain' ? 'Custom domains run on the client portal, which Pro, Business and Enterprise include. Upgrade, then add a domain per project.' : 'Upgrade to Starter or above, then add this from Billing or straight from this button.'}</p>
          </div>
        ) : needsPlan ? (
          <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 px-4 py-3">
            <p className="text-yellow-300 text-sm font-medium">Available on Pro and above</p>
            <p className="text-muted text-xs mt-1">Custom domains run on the client portal, which your current plan doesn't include. Upgrade to Pro or above, then add a domain per project for £{perMonth}/month.</p>
          </div>
        ) : addons?.pastDue ? (
          <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3">
            <p className="text-red-300 text-sm font-medium">Your last payment failed</p>
            <p className="text-muted text-xs mt-1">Settle the open invoice on the Billing page before adding add-ons.</p>
          </div>
        ) : needsProject ? (
          <p className="text-muted text-xs">Billing starts the moment a domain is connected: open a project's Client Portal section, choose "Add custom domain", and the charge is confirmed there.</p>
        ) : (
          <div className="rounded-xl border border-border bg-surface px-4 py-3 text-sm">
            {preview.isPending ? (
              <p className="text-muted flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Calculating today's charge…</p>
            ) : needsCard ? (
              <div>
                <p className="text-white text-sm font-medium flex items-center gap-2"><CreditCard size={14} className="text-accent" /> No card on file</p>
                <p className="text-muted text-xs mt-1">Your plan was activated with a coupon, so no card was collected. Add one to pay for add-ons (and future renewals); you'll come straight back here.</p>
              </div>
            ) : preview.isError ? (
              <p className="text-red-400 text-xs">{previewErr?.message || 'Could not quote this add-on right now.'}</p>
            ) : quote ? (
              <>
                {quote.coupon && (
                  <div className="flex justify-between mb-1">
                    <span className="text-green-400 text-xs">Coupon {quote.coupon.code} · {quote.coupon.type === 'percentage' ? `${quote.coupon.value}% off` : `£${quote.coupon.value} off`}{quote.coupon.duration === 'once' ? ' today' : quote.coupon.duration === 'forever' ? ' every renewal' : quote.coupon.freeMonths ? ` for ${quote.coupon.freeMonths} months` : ' for a limited time'}</span>
                    <button onClick={removeCoupon} className="text-dim text-xs hover:text-white">remove</button>
                  </div>
                )}
                <div className="flex justify-between"><span className="text-muted">Charged today (prorated)</span><span className="text-white font-semibold">{quote.reactivation ? '£0.00' : quote.amountDueNow == null ? '—' : `£${quote.amountDueNow.toFixed(2)}`}</span></div>
                {quote.freeMonths ? (
                  <>
                    <div className="flex justify-between mt-1"><span className="text-muted">Free for</span><span className="text-white">{quote.freeMonths} months</span></div>
                    <div className="flex justify-between mt-1"><span className="text-muted">Then, each {quote.interval === 'yearly' ? 'year' : 'month'}</span><span className="text-white">£{(quote.fullPerInterval ?? quote.perInterval).toFixed(2)}</span></div>
                  </>
                ) : (
                  <div className="flex justify-between mt-1"><span className="text-muted">Then, each {quote.interval === 'yearly' ? 'year' : 'month'}</span><span className="text-white">£{quote.perInterval.toFixed(2)}</span></div>
                )}
                {quote.freeMonths ? (
                  <p className="text-dim text-xs mt-2">
                    Nothing is charged today. Your card is kept on file and the first £{(quote.fullPerInterval ?? quote.perInterval).toFixed(2)} charge comes after the {quote.freeMonths} free months. Cancel any time from Billing before then and you pay nothing.
                  </p>
                ) : quote.renewsAt ? (
                  <p className="text-dim text-xs mt-2">Next renewal {formatDate(quote.renewsAt)}. Cancel any time from Billing; access runs to the end of the paid period.</p>
                ) : null}
                {quote.hasCard === false && (
                  <p className="text-yellow-300/90 text-xs mt-2">
                    No card on file. Nothing is charged today; after activation you will be asked for a card so the add-on can renew.
                    {quote.setupUrl && <> Prefer to <button onClick={() => { window.open(quote.setupUrl!, '_blank', 'noopener'); }} className="underline hover:text-white">add a card first</button>?</>}
                  </p>
                )}
                {quote.reactivation && <p className="text-green-400 text-xs mt-2">You already paid for this period, so there is nothing to charge today.</p>}
              </>
            ) : null}
          </div>
        )}

        {eligible && !needsPlan && !needsProject && !addons?.pastDue && !appliedCoupon && !addon?.freeForAll && (
          // Shown even when a card is missing: a 100% coupon removes that need
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <input
                value={couponInput}
                onChange={(e) => { setCouponInput(e.target.value); setCouponError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                placeholder="Coupon code (optional)"
                maxLength={40}
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-dim outline-none focus:border-accent uppercase"
              />
              {couponError && <p className="text-red-400 text-xs mt-1">{couponError}</p>}
            </div>
            <Button variant="outline" size="sm" onClick={applyCoupon} disabled={!couponInput.trim() || preview.isPending}>Apply</Button>
          </div>
        )}

        {payError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3">
            <p className="text-red-300 text-sm font-medium">Payment failed</p>
            <p className="text-muted text-xs mt-1">{payError.message}</p>
            {payError.setupUrl && (
              <button onClick={() => { window.location.href = payError.setupUrl!; }} className="text-accent text-xs mt-2 hover:underline inline-flex items-center gap-1">
                <CreditCard size={12} /> Update card
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={closeAddon}>Cancel</Button>
          {addon?.freeForAll ? (
            <Button onClick={closeAddon}>Got it</Button>
          ) : !eligible || needsPlan ? (
            <Button onClick={() => { closeAddon(); navigate('/billing?scrollToPlans=1'); }}>Upgrade now <ArrowRight size={14} /></Button>
          ) : needsCard ? (
            <Button onClick={() => { window.location.href = previewErr.setupUrl; }}><CreditCard size={14} /> Add a card</Button>
          ) : (
            <Button onClick={confirm} disabled={add.isPending || preview.isPending || preview.isError || needsProject || !!addons?.pastDue}>
              {add.isPending
                ? (payError ? 'Retrying…' : 'Adding…')
                : payError
                  ? 'Try again'
                  : quote && quote.amountDueNow != null
                    ? (quote.freeMonths
                        ? `Start ${quote.freeMonths} months free`
                        : quote.amountDueNow === 0 ? 'Confirm — £0.00 today' : `Confirm — £${quote.amountDueNow.toFixed(2)} today`)
                    : `Add for £${perMonth}/month`}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
