import { useState } from 'react';
import { CreditCard, AlertTriangle, X, ArrowDownCircle, Zap, Tag, CheckCircle, Calendar, RefreshCw } from 'lucide-react';
import Badge from '@/components/ui/Badge';
import ProgressBar from '@/components/ui/ProgressBar';
import { useSubscription, usePaymentMethods, useCancelSubscription, useResumeSubscription, useTokenUsage, usePortal, useCancelPlanChange, useBuyCredits, useValidateCreditCoupon, useRetryPayment } from '@/hooks/queries';
import { fmtCreditCount } from '@/utils/formatters';
import { useEntitlements } from '@/hooks/useEntitlements';
import { CANCEL_REASONS } from '@/constants/settings';

const when = (d: string | Date) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function CurrentPlanCard() {
  const { data: sub, isLoading } = useSubscription();
  const { entitlements } = useEntitlements();
  const { data: methods = [] } = usePaymentMethods();
  const { data: tokenUsage } = useTokenUsage();
  const cancel = useCancelSubscription();
  const resume = useResumeSubscription();
  const portal = usePortal();
  const cancelPlanChange = useCancelPlanChange();
  const retryPayment = useRetryPayment();
  const buyCredits = useBuyCredits();
  const validateCoupon = useValidateCreditCoupon();
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [buyAmount, setBuyAmount] = useState(50);
  // Raw text of the amount field — the user must be able to type freely
  // (e.g. "2" on the way to "20"); validation is shown, not clamped.
  const [buyAmountInput, setBuyAmountInput] = useState('50');
  const MIN_TOPUP = 10;
  const MAX_TOPUP = 10000;
  const parsedAmount = Number(buyAmountInput);
  const amountError = buyAmountInput.trim() === '' || !Number.isFinite(parsedAmount)
    ? 'Enter an amount'
    : parsedAmount < MIN_TOPUP ? `Minimum top-up is £${MIN_TOPUP}`
    : parsedAmount > MAX_TOPUP ? `Maximum top-up is £${MAX_TOPUP.toLocaleString()}`
    : '';
  const [couponInput, setCouponInput] = useState('');
  const [couponData, setCouponData] = useState<any>(null);
  const [couponError, setCouponError] = useState('');

  const CREDITS_PER_DOLLAR = 1800; // £1 = 1,800 credits — keep in sync with the backend
  const finalAmount = couponData ? couponData.finalPrice : buyAmount;
  const creditsToReceive = Math.floor(finalAmount * CREDITS_PER_DOLLAR);

  const pending = sub?.pendingPlanChange?.planId ? sub.pendingPlanChange : null;
  const pendingPlanName = pending?.planId?.name || pending?.planId;
  const pendingDate = pending?.effectiveDate
    ? new Date(pending.effectiveDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const [cancelReason, setCancelReason] = useState('');
  const [cancelNote, setCancelNote] = useState('');

  if (isLoading) {
    return <div className="bg-card border border-border rounded-xl p-6 h-40 animate-pulse" />;
  }

  if (!sub) {
    const paused = !!(entitlements as any)?.suspended;
    return (
      <div className={`bg-card border rounded-xl p-6 ${paused ? 'border-red-500/30' : 'border-border'}`}>
        {paused ? (
          <>
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-400 shrink-0" />
              <p className="text-red-300 text-sm font-semibold">Your subscription has ended — everything is paused</p>
            </div>
            <p className="text-muted text-sm mt-2">Your chatbots are not answering, client portals are offline and uploads are blocked until you choose a plan below. Nothing has been deleted; it all comes back the moment you subscribe.</p>
          </>
        ) : (
          <p className="text-muted text-sm">No active subscription. Choose a plan below to get started.</p>
        )}
      </div>
    );
  }

  const plan = sub.plan;
  const isEnterprise = !!plan.isEnterprise;
  const tokenRate = plan.tokenRate || 0;
  const tokensThisPeriod = tokenUsage?.month?.total || 0;
  // Platform fee includes an allowance — only usage above it is billed
  const includedTokens = plan.limits?.tokensPerMonth
    || (plan.limits?.creditsPerMonth ? plan.limits.creditsPerMonth * 600 : 0);
  const overageSoFar = Math.max(0, tokensThisPeriod - includedTokens);
  const estUsageCost = tokenRate > 0 ? (overageSoFar / 1_000_000) * tokenRate : 0;

  // Next-invoice projection: current burn rate (tokens/day so far this
  // period) extended to the end of the period; overage above the included
  // allowance, on top of the platform fee.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const pStart = sub.currentPeriodStart ? new Date(sub.currentPeriodStart).getTime() : null;
  const pEnd = sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).getTime() : null;
  const daysElapsed = pStart ? Math.max((Date.now() - pStart) / DAY_MS, 1) : 1;
  const daysRemaining = pEnd ? Math.max((pEnd - Date.now()) / DAY_MS, 0) : 0;
  const projectedTokens = tokensThisPeriod + (tokensThisPeriod / daysElapsed) * daysRemaining;
  const projectedOverage = Math.max(0, projectedTokens - includedTokens);
  const projectedUsageCost = tokenRate > 0 ? (projectedOverage / 1_000_000) * tokenRate : 0;
  const estNextBill = (plan.price || 0) + projectedUsageCost;

  // Customer-facing enterprise numbers are shown in CREDITS (the product's
  // unit) — overage £/1M tokens converts to £ per 1,000 credits (x0.6 at
  // 600 tokens/credit).
  const includedCredits = plan.limits?.creditsPerMonth || Math.round(includedTokens / 600);
  const ratePer1kCredits = tokenRate * 0.6;

  const tokensUsed = tokenUsage?.month?.credits || 0;
  const planCredits = plan.limits?.creditsPerMonth || 0;
  const bonusCredits = sub.bonusCredits || 0;
  const tokensLimit = planCredits + bonusCredits;
  // Keep full precision — don't round here. ProgressBar uses max(4px, N%) so
  // even tiny values like 0.1% show a visible indicator.
  const tokensPercent = tokensLimit > 0 && tokensLimit < 999999 ? Math.min((tokensUsed / tokensLimit) * 100, 100) : 0;
  const botsUsed = sub.usage?.bots || 0;
  const botsLimit = plan.limits?.bots || 0;
  const botsPercent = botsLimit > 0 && botsLimit < 999999 ? Math.min((botsUsed / botsLimit) * 100, 100) : 0;

  const creditLabel = bonusCredits > 0
    ? `${fmtCreditCount(tokensLimit)} (${fmtCreditCount(planCredits)} + ${fmtCreditCount(bonusCredits)} bonus)`
    : tokensLimit > 0 && tokensLimit < 999999 ? fmtCreditCount(tokensLimit) : 'Unlimited';

  const renewDate = sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : null;
  const fmt = (d: string | Date | null | undefined) => d ? new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
  // Coupon terms as Stripe will apply them (see _planDiscountInfo in the backend).
  const disc: { code: string; duration: string; months: number | null; endsAt: string | null; active: boolean; nextCharge: number | null; free: boolean } | null = (sub as any).discount || null;
  const periodStart = sub.currentPeriodStart ? new Date(sub.currentPeriodStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;

  const usage = isEnterprise ? [
    { key: 'tokens', label: 'Credits this period', sublabel: periodStart ? `since ${periodStart}` : null, used: fmtCreditCount(tokensUsed), total: `${fmtCreditCount(includedCredits)} included`, percent: includedCredits > 0 ? Math.min((tokensUsed / includedCredits) * 100, 100) : 0 },
    { key: 'bots', label: 'Bots', sublabel: null, used: String(botsUsed), total: botsLimit > 99999 ? 'Unlimited' : String(botsLimit), percent: botsPercent },
  ] : [
    { key: 'credits', label: 'AI Credits', sublabel: periodStart ? `since ${periodStart}` : null, used: tokensUsed > 0 ? fmtCreditCount(tokensUsed) : '0', total: creditLabel, percent: tokensPercent },
    { key: 'bots', label: 'Bots', sublabel: null, used: String(botsUsed), total: botsLimit > 99999 ? 'Unlimited' : String(botsLimit), percent: botsPercent },
  ];
  const defaultCard = methods[0];

  const handleCancel = () => {
    cancel.mutate(undefined, { onSuccess: () => setShowCancelModal(false) });
  };

  return (
    <>
      <div className="space-y-4">
        {/* Plan card */}
        <div className="bg-card border border-border rounded-xl p-6">
          {/* Header row */}
          <div className="flex items-start justify-between mb-5">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <h2 className="text-white text-xl font-bold">{plan.name}</h2>
                <Badge variant={sub.cancelAtPeriodEnd ? 'yellow' : 'green'}>
                  {sub.cancelAtPeriodEnd ? 'Cancelling' : sub.status}
                </Badge>
                {!plan.isFree && sub.interval && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20 capitalize">
                    {sub.interval === 'yearly' ? 'Annual' : 'Monthly'}
                  </span>
                )}
              </div>
              <p className="text-muted text-xs">
                {isEnterprise
                  ? `Incl. ${fmtCreditCount(includedCredits)} credits · overage £${ratePer1kCredits.toFixed(2)} per 1,000 credits, invoiced monthly`
                  : plan.isFree ? 'Free plan' : sub.interval === 'yearly'
                  ? `£${Math.round(plan.price * 0.8)}/mo · billed £${Math.round(plan.price * 0.8 * 12)}/year`
                  : `£${plan.price} charged every month`}
              </p>
            </div>
            <div className="text-right">
              {isEnterprise ? (
                <div>
                  <p className="text-white text-2xl font-bold">Custom Pricing</p>
                  <p className="text-muted text-xs mt-0.5">Invoice billing</p>
                </div>
              ) : (
                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-white text-3xl font-bold">
                      {plan.isFree ? 'Free' : sub.interval === 'yearly' ? `£${Math.round(plan.price * 0.8)}` : `£${plan.price}`}
                    </span>
                    {!plan.isFree && <span className="text-muted text-sm">/mo</span>}
                  </div>
                  {!plan.isFree && sub.interval === 'yearly' && (
                    <p className="text-green-400 text-xs mt-0.5">Saving 20% vs monthly</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Subscription details row */}
          {!plan.isFree && (
            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="bg-surface border border-border rounded-xl px-4 py-3 flex items-center gap-3">
                <Calendar size={14} className="text-muted shrink-0" />
                <div>
                  <p className="text-muted text-[10px] uppercase tracking-wider mb-0.5">Next renewal</p>
                  <p className="text-white text-sm font-medium">{renewDate ?? '—'}</p>
                  {disc?.active && disc.nextCharge != null && (
                    <p className="text-green-400 text-[11px] mt-0.5">{disc.nextCharge === 0 ? 'Free' : `£${disc.nextCharge.toFixed(2)}`} · coupon {disc.code}</p>
                  )}
                </div>
              </div>
              <div className="bg-surface border border-border rounded-xl px-4 py-3 flex items-center gap-3">
                <CreditCard size={14} className="text-muted shrink-0" />
                <div>
                  <p className="text-muted text-[10px] uppercase tracking-wider mb-0.5">Payment method</p>
                  {defaultCard
                    ? <p className="text-white text-sm font-medium capitalize">{defaultCard.brand} •••• {defaultCard.last4}</p>
                    : <p className="text-muted text-sm">No card on file</p>}
                </div>
              </div>
            </div>
          )}

          {/* Status notices */}
          {pending && pendingDate ? (
            <div className="flex items-center gap-2 mb-5 bg-blue-500/10 border border-blue-500/20 rounded-lg px-4 py-3">
              <ArrowDownCircle size={14} className="text-blue-400 shrink-0" />
              <p className="text-blue-400/90 text-sm flex-1">
                Downgrade to <span className="font-semibold text-blue-300">{String(pendingPlanName)}</span> takes effect on {pendingDate}. Your current plan remains active until then.
              </p>
              <button
                onClick={() => cancelPlanChange.mutate()}
                disabled={cancelPlanChange.isPending}
                className="text-blue-300 text-xs font-medium hover:underline whitespace-nowrap ml-2"
              >
                {cancelPlanChange.isPending ? 'Cancelling...' : 'Keep current plan'}
              </button>
            </div>
          ) : sub.status === 'past_due' ? (
            <div className="mb-5 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-400/90 text-sm flex-1">
                  {sub.pastDue ? (
                    <>Your renewal charge on {when(sub.pastDue.since)} was not completed. {sub.pastDue.retried
                      ? 'We retried your card and it failed again — this subscription is being cancelled.'
                      : <>We will retry your card once, within the hour after <b>{when(sub.pastDue.retryAt)}</b>. If that fails, your subscription is cancelled immediately.</>}</>
                  ) : (
                    <>Your last charge was not completed — your subscription is past due.</>
                  )}
                </p>
              </div>
              {sub.pastDue && (
                <div className="mt-2.5 ml-6 text-xs text-red-300/90 space-y-1">
                  <p>Your bots keep answering until <b>{when(sub.pastDue.botsStopAt)}</b>. On cancellation you lose:</p>
                  <ul className="list-disc ml-5 space-y-0.5">
                    <li>the <b>{sub.pastDue.removes.plan}</b> plan — the account is paused until you subscribe again</li>
                    <li><b>{sub.pastDue.removes.bots}</b> AI bot{sub.pastDue.removes.bots === 1 ? '' : 's'} stop answering on your sites</li>
                    {sub.pastDue.removes.addons.length > 0 && <li>add-ons: <b>{sub.pastDue.removes.addons.join(', ')}</b></li>}
                    {sub.pastDue.removes.customDomains.length > 0 && <li>custom domains disconnected: <b>{sub.pastDue.removes.customDomains.join(', ')}</b></li>}
                  </ul>
                  <p>Press Pay now to keep everything. If your bank asks you to confirm the charge, the secure payment page opens so you can do that with the same card.</p>
                </div>
              )}
              <div className="flex items-center gap-3 mt-2.5 ml-6">
                <button
                  onClick={() => retryPayment.mutate()}
                  disabled={retryPayment.isPending}
                  className="bg-red-400 hover:bg-red-300 text-black text-xs font-bold px-4 py-1.5 rounded-lg transition-colors disabled:opacity-50"
                >
                  {retryPayment.isPending ? 'Charging…' : 'Pay now with saved card'}
                </button>
                <button onClick={() => portal.mutate()} disabled={portal.isPending} className="text-red-300 text-xs font-medium hover:underline">
                  {portal.isPending ? 'Opening...' : 'Use a different card →'}
                </button>
              </div>
              {retryPayment.data && (
                <p className={`text-xs mt-2 ml-6 ${retryPayment.data.paid ? 'text-green-400' : 'text-yellow-300'}`}>
                  {retryPayment.data.message}
                </p>
              )}
              {retryPayment.isError && (
                <p className="text-red-300 text-xs mt-2 ml-6">
                  {(retryPayment.error as any)?.response?.data?.message || 'Could not process the payment — please try again.'}
                </p>
              )}
            </div>
          ) : sub.cancelAtPeriodEnd ? (
            <div className="flex items-center gap-2 mb-5 bg-yellow-500/10 border border-yellow-500/20 rounded-lg px-4 py-3">
              <AlertTriangle size={14} className="text-yellow-400 shrink-0" />
              <p className="text-yellow-400/80 text-sm flex-1">
                Your plan cancels on <span className="font-medium text-yellow-300">{renewDate}</span>.{' '}
                <button onClick={() => resume.mutate()} disabled={resume.isPending} className="text-accent hover:underline">
                  Resume subscription
                </button>
              </p>
            </div>
          ) : !plan.isFree ? (
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-start gap-1.5 text-muted text-xs">
                <RefreshCw size={11} className="mt-0.5 shrink-0" />
                <span>
                  Auto-renews on {renewDate}
                  {disc?.active && (
                    <span className="text-green-400/90">
                      {' · '}
                      {disc.duration === 'forever'
                        ? <>{disc.free ? 'free' : `£${(disc.nextCharge ?? 0).toFixed(2)}`} for as long as coupon {disc.code} applies — your card is not charged{disc.free ? '' : ' the full price'}.</>
                        : <>{disc.free ? 'free' : `£${(disc.nextCharge ?? 0).toFixed(2)}`} under coupon {disc.code} until {fmt(disc.endsAt)}{disc.free ? ' — your card is not charged before then' : ''}, then £{plan.price}/{sub.interval === 'yearly' ? 'year' : 'month'}.</>}
                    </span>
                  )}
                  {disc && !disc.active && disc.duration === 'once' && (
                    <span className="text-dim"> · coupon {disc.code} applied to your first payment; renews at £{plan.price}/{sub.interval === 'yearly' ? 'year' : 'month'}.</span>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-4">
                <button onClick={() => setShowCancelModal(true)} className="text-red-400/60 text-xs hover:text-red-400 transition-colors">
                  Cancel subscription
                </button>
                <button onClick={() => portal.mutate()} disabled={portal.isPending} className="text-muted text-xs hover:text-white transition-colors">
                  {portal.isPending ? 'Opening...' : 'Manage billing →'}
                </button>
              </div>
            </div>
          ) : <div className="mb-5" />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
            {usage.map((item) => (
              <div key={item.key} className={`bg-surface border rounded-xl p-4 ${item.key === 'credits' && tokensPercent >= 90 ? 'border-yellow-500/40' : 'border-border'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-muted text-xs font-medium">{item.label}</span>
                  <span className="text-muted text-xs">{item.used} / {item.total}</span>
                </div>
                {item.sublabel && <p className="text-dim text-[10px] mb-2">{item.sublabel}</p>}
                {item.key === 'tokens' ? (
                  <>
                    <ProgressBar value={item.percent} max={100} />
                    <p className={`text-sm font-semibold mt-1.5 ${overageSoFar > 0 ? 'text-accent' : 'text-muted'}`}>
                      {overageSoFar > 0
                        ? `≈ £${estUsageCost.toFixed(2)} overage so far (${fmtCreditCount(Math.max(0, tokensUsed - includedCredits))} credits over)`
                        : 'Within included allowance — no usage charges yet'}
                    </p>
                  </>
                ) : <ProgressBar value={item.percent} max={100} />}
              </div>
            ))}
          </div>

          {/* Enterprise metered-billing note + next-invoice estimate */}
          {isEnterprise && (
            <div className="mt-3 bg-surface border border-border rounded-xl px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-muted text-[10px] uppercase tracking-wider mb-0.5">Estimated next invoice{renewDate ? ` · ${renewDate}` : ''}</p>
                  <p className="text-white text-lg font-bold">≈ £{estNextBill.toFixed(2)}</p>
                </div>
                <div className="text-right text-xs text-muted">
                  <p>Platform fee (custom)</p>
                  <p>+ ≈ £{projectedUsageCost.toFixed(2)} projected usage</p>
                </div>
              </div>
              <p className="text-dim text-[11px]">
                Projection based on your current rate of consumption ({fmtCreditCount(Math.round(tokensUsed / daysElapsed))} credits/day).
                Your plan includes {fmtCreditCount(includedCredits)} credits; only usage above that is billed, at £{ratePer1kCredits.toFixed(2)} per 1,000 credits.
              </p>
            </div>
          )}

          {/* 90%+ credit warning */}
          {!isEnterprise && tokensPercent >= 90 && tokensLimit < 999999 && (
            <div className="mt-3 flex items-center justify-between gap-3 bg-yellow-500/10 border border-yellow-500/30 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="text-yellow-400 shrink-0" />
                <span className="text-yellow-300 text-xs">You've used {Math.round(tokensPercent)}% of your credits this month. Top up to keep your bots running.</span>
              </div>
              <button onClick={() => setShowBuyModal(true)} className="shrink-0 bg-yellow-400 hover:bg-yellow-300 text-black text-xs font-bold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap">
                Top up now
              </button>
            </div>
          )}

          {/* Per-bot token breakdown */}
          {tokenUsage?.perBot?.length > 0 && (
            <div className="mt-5 pt-5 border-t border-border">
              <p className="text-muted text-xs font-medium uppercase tracking-wider mb-3">Usage by bot</p>
              <div className="space-y-2">
                {tokenUsage.perBot.map((b: any) => (
                  <div key={b.botId} className="flex items-center justify-between gap-4">
                    <span className={`text-sm truncate ${b.deleted ? 'text-muted line-through' : 'text-white'}`}>{b.botName}</span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-dim text-xs">{b.requests} req</span>
                      <span className={`text-sm font-semibold font-mono ${b.deleted ? 'text-muted' : 'text-accent'}`}>{fmtCreditCount(b.credits || 0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Buy credits card — not for enterprise (metered, uncapped) */}
        {!isEnterprise && (
          <div className="bg-card border border-border rounded-xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                <Zap size={16} className="text-accent" />
              </div>
              <div>
                <p className="text-white text-sm font-semibold">Need more credits?</p>
                <p className="text-muted text-xs mt-0.5">18,000 credits for £10 — applied instantly</p>
              </div>
            </div>
            <button
              onClick={() => { setShowBuyModal(true); setBuyAmount(50); setBuyAmountInput('50'); setCouponData(null); setCouponInput(''); setCouponError(''); }}
              className="shrink-0 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white text-sm font-semibold px-5 py-2 rounded-xl transition-colors"
            >
              Buy credits
            </button>
          </div>
        )}

      </div>

      {/* Buy credits modal */}
      {showBuyModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-[420px] p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Zap size={18} className="text-accent" />
                <h3 className="text-white text-lg font-semibold">Buy credits</h3>
              </div>
              <button onClick={() => setShowBuyModal(false)} className="text-muted hover:text-white"><X size={18} /></button>
            </div>

            {/* Amount input */}
            <div className="mb-4">
              <label className="text-muted text-xs block mb-1.5">Amount (GBP)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-sm">£</span>
                <input
                  type="number" min={MIN_TOPUP} max={MAX_TOPUP} step={5} inputMode="numeric"
                  value={buyAmountInput}
                  onChange={e => {
                    const raw = e.target.value;
                    setBuyAmountInput(raw);
                    const n = Number(raw);
                    if (Number.isFinite(n) && n >= MIN_TOPUP && n <= MAX_TOPUP) setBuyAmount(n);
                    setCouponData(null); setCouponError('');
                  }}
                  className={`w-full bg-surface border rounded-xl pl-7 pr-4 py-2.5 text-white text-sm outline-none ${amountError ? 'border-red-500/60 focus:border-red-500' : 'border-border focus:border-accent/50'}`}
                />
              </div>
              {amountError && <p className="text-red-400 text-xs mt-1.5">{amountError}</p>}
              <p className="text-accent text-xs mt-1.5 font-medium">
                You'll get <span className="font-bold">{Math.floor(buyAmount * CREDITS_PER_DOLLAR).toLocaleString()} credits</span> — £{(1 / CREDITS_PER_DOLLAR).toFixed(2)} per credit
              </p>
            </div>

            {/* Order summary */}
            <div className="bg-surface border border-border rounded-xl p-4 mb-4 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted">{Math.floor(buyAmount * CREDITS_PER_DOLLAR).toLocaleString()} credits</span>
                <span className="text-white font-medium">£{buyAmount.toFixed(2)}</span>
              </div>
              {couponData && (
                <div className="flex justify-between text-sm">
                  <span className="text-green-400 flex items-center gap-1"><Tag size={11} /> {couponData.code}</span>
                  <span className="text-green-400">− £{couponData.discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="border-t border-border pt-2 flex justify-between">
                <span className="text-white font-semibold text-sm">
                  Total {couponData && <span className="text-green-400 text-xs font-normal">({creditsToReceive.toLocaleString()} credits)</span>}
                </span>
                <span className="text-white font-bold">£{finalAmount.toFixed(2)}</span>
              </div>
            </div>

            {/* Coupon code */}
            {!couponData ? (
              <div className="mb-4">
                <label className="text-muted text-xs block mb-1.5">Have a coupon code?</label>
                <div className="flex gap-2">
                  <input maxLength={30}
                    value={couponInput}
                    onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponError(''); }}
                    placeholder="Enter code"
                    className="flex-1 bg-surface border border-border rounded-xl px-3 py-2 text-white text-sm outline-none focus:border-accent/50 font-mono uppercase"
                  />
                  <button
                    onClick={() => {
                      if (!couponInput.trim()) return;
                      validateCoupon.mutate({ code: couponInput.trim(), amount: buyAmount }, {
                        onSuccess: (data) => setCouponData(data),
                        onError: (e: any) => setCouponError(e.response?.data?.message || 'Invalid code'),
                      });
                    }}
                    disabled={validateCoupon.isPending || !couponInput.trim()}
                    className="bg-surface border border-border hover:border-accent/50 text-white text-sm px-4 py-2 rounded-xl transition-colors disabled:opacity-40"
                  >
                    {validateCoupon.isPending ? '...' : 'Apply'}
                  </button>
                </div>
                {couponError && <p className="text-red-400 text-xs mt-1.5">{couponError}</p>}
              </div>
            ) : (
              <div className="mb-4 flex items-center justify-between bg-green-500/10 border border-green-500/30 rounded-xl px-3 py-2">
                <div className="flex items-center gap-2">
                  <CheckCircle size={14} className="text-green-400" />
                  <span className="text-green-300 text-sm font-medium">{couponData.code} applied</span>
                  {couponData.description && <span className="text-green-400/60 text-xs">— {couponData.description}</span>}
                </div>
                <button onClick={() => { setCouponData(null); setCouponInput(''); }} className="text-green-400/60 hover:text-green-300 text-xs">Remove</button>
              </div>
            )}

            <button
              onClick={() => buyCredits.mutate({ couponCode: couponData?.code, amount: buyAmount })}
              disabled={buyCredits.isPending || !!amountError}
              className="w-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white font-semibold py-3 rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <CreditCard size={16} />
              {buyCredits.isPending ? 'Redirecting...' : `Pay £${finalAmount.toFixed(2)} — Get ${creditsToReceive.toLocaleString()} credits`}
            </button>

            <p className="text-muted text-xs text-center mt-3">Secure payment via Stripe. Credits added instantly after payment.</p>
          </div>
        </div>
      )}

      {/* Cancel modal */}
      {showCancelModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-[440px] max-h-[92vh] overflow-y-auto p-5 md:p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-white text-lg font-semibold">Cancel subscription</h3>
              <button onClick={() => setShowCancelModal(false)} className="text-muted hover:text-white"><X size={18} /></button>
            </div>

            <p className="text-muted text-sm mb-5">
              We're sorry to see you go. Your {plan.name} plan will remain active until <span className="text-white font-medium">{renewDate}</span>. You won't be charged again.
            </p>

            <p className="text-white text-sm font-medium mb-3">Why are you cancelling?</p>
            <div className="space-y-2 mb-4">
              {CANCEL_REASONS.map((reason) => (
                <label key={reason} onClick={() => setCancelReason(reason)} className="flex items-center gap-3 cursor-pointer group">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                    cancelReason === reason ? 'border-accent bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'border-border group-hover:border-muted'
                  }`}>
                    {cancelReason === reason && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <span className="text-sm text-gray-300">{reason}</span>
                </label>
              ))}
            </div>

            {cancelReason === 'Other' && (
              <textarea maxLength={500}
                value={cancelNote}
                onChange={(e) => setCancelNote(e.target.value)}
                placeholder="Tell us more (optional)..."
                rows={3}
                className="w-full bg-surface border border-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent/50 resize-none mb-4"
              />
            )}

            <div className="flex justify-end gap-3 mt-2">
              <button onClick={() => setShowCancelModal(false)} className="px-4 py-2.5 text-sm text-muted hover:text-white transition-colors">
                Keep my plan
              </button>
              <button
                onClick={handleCancel}
                disabled={!cancelReason || cancel.isPending}
                className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-5 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 transition-colors"
              >
                {cancel.isPending ? 'Cancelling...' : 'Cancel subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// Export the trigger for use from settings or other pages
export function useCancelTrigger() {
  const [show, setShow] = useState(false);
  return { showCancelModal: show, openCancel: () => setShow(true), closeCancelHandler: () => setShow(false) };
}
