import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { Check, Zap, Shield, Headphones, BarChart3, Loader2 } from 'lucide-react';
import Lottie from 'lottie-react';
import paymentAnimation from '@/assets/payment-animation.json';
import api from '@/services/client';

if (!import.meta.env.VITE_STRIPE_PUBLIC_KEY) {
  console.error('[billing] VITE_STRIPE_PUBLIC_KEY is not set — Stripe checkout will not work');
}
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLIC_KEY || '');

// ── Razorpay checkout (loaded dynamically when provider=razorpay) ─────────────
declare global { interface Window { Razorpay: any } }

function useRazorpayScript(enabled: boolean) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    if (window.Razorpay) { setReady(true); return; }
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => setReady(true);
    s.onerror = () => setFailed(true);
    document.body.appendChild(s);
    return () => { s.remove(); };
  }, [enabled]);
  return { ready, failed };
}

const formatTokens = (n: number) =>
  n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${n / 1000}K` : String(n);

function MetricCell({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="bg-white/5 rounded-lg px-2.5 py-2 text-center">
      <p className="text-white text-sm font-bold">{value}</p>
      <p className="text-gray-500 text-[10px]">{label}</p>
    </div>
  );
}

function MobilePlanCard({ plan, interval, price, currentPlan }: { plan: any; interval: string; price: number; currentPlan?: any }) {
  return (
    <div className="lg:hidden w-full bg-gradient-to-br from-[#12122a] to-[#0a0a18] px-5 pt-6 pb-5 border-b border-white/5">
      <div className="flex items-center gap-2 flex-wrap mb-3">
        {currentPlan && (
          <>
            <span className="text-gray-500 text-[11px] line-through">{currentPlan.name} £{currentPlan.price}/mo</span>
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-accent"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </>
        )}
        <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1">
          <div className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]" />
          <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
        </div>
      </div>
      {interval === 'yearly' ? (
        <div className="flex items-baseline gap-2 mb-3">
          <h1 className="text-white text-3xl font-bold">£{Math.round(plan.price * 12 * 0.8).toLocaleString()}</h1>
          <span className="text-gray-500 text-sm">/year</span>
          <span className="text-green-400 text-xs ml-auto">Save 20%</span>
        </div>
      ) : (
        <div className="flex items-baseline gap-2 mb-3">
          <h1 className="text-white text-3xl font-bold">£{price}</h1>
          <span className="text-gray-500 text-sm">/month</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <MetricCell value={Math.min(plan.limits.bots, 1000)} label="Bots" />
        <MetricCell value={formatTokens(plan.limits.tokensPerMonth || 0)} label="Tokens/mo" />
        <MetricCell value={Math.min(plan.limits.knowledgeSources, 1000)} label="Sources" />
      </div>
      <div className="flex items-center gap-3 flex-wrap text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1"><Shield size={11} className="text-green-500" /> SSL</span>
        <span className="inline-flex items-center gap-1"><Check size={11} className="text-green-500" /> Cancel anytime</span>
        <span className="inline-flex items-center gap-1"><Zap size={11} className="text-green-500" /> Instant access</span>
      </div>
    </div>
  );
}

function PaymentForm({ plan, interval }: { plan: any; interval: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setLoading(true);
    setError('');

    const { error: submitError } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/billing?success=true` },
    });

    if (submitError) {
      setError(submitError.message || 'Payment failed');
      setLoading(false);
    }
  };

  const price = interval === 'yearly' ? Math.round(plan.price * 0.8) : plan.price;

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement options={{ layout: 'tabs' }} />
      {error && (
        <div className="mt-4 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">{error}</div>
      )}
      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full mt-6 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white py-3.5 rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
      >
        {loading ? (
          <><Loader2 size={16} className="animate-spin" /> Processing...</>
        ) : interval === 'yearly' ? (
          `Subscribe — £${Math.round(plan.price * 12 * 0.8).toLocaleString()}/year`
        ) : (
          `Subscribe — £${plan.price}/month`
        )}
      </button>
      <p className="text-center text-gray-600 text-xs mt-4">By subscribing you agree to our terms. Cancel anytime.</p>
    </form>
  );
}

function LeftSkeleton() {
  return (
    <div className="flex-1 flex flex-col justify-center max-w-[400px] ml-auto mr-16 animate-pulse">
      <div className="w-28 h-6 bg-white/5 rounded-full mb-5" />
      <div className="w-40 h-10 bg-white/5 rounded-lg mb-2" />
      <div className="w-24 h-4 bg-white/5 rounded mb-6" />
      <div className="h-px bg-white/5 mb-6" />
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-white/5" />
            <div className="h-3 bg-white/5 rounded" style={{ width: `${120 + i * 20}px` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function RightSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="flex gap-3 mb-6">
        <div className="flex-1 h-16 bg-white/5 rounded-xl" />
        <div className="flex-1 h-16 bg-white/5 rounded-xl" />
      </div>
      <div className="space-y-4">
        <div className="w-24 h-3 bg-white/5 rounded" />
        <div className="h-11 bg-white/5 rounded-xl" />
        <div className="flex gap-3">
          <div className="flex-1 h-11 bg-white/5 rounded-xl" />
          <div className="flex-1 h-11 bg-white/5 rounded-xl" />
        </div>
        <div className="w-16 h-3 bg-white/5 rounded" />
        <div className="h-11 bg-white/5 rounded-xl" />
      </div>
      <div className="h-12 bg-white/5 rounded-xl mt-6" />
    </div>
  );
}

export default function CheckoutPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [order, setOrder] = useState<any>(null);
  const [plan, setPlan] = useState<any>(null);
  const [currentPlan, setCurrentPlan] = useState<any>(null);
  const [error, setError] = useState('');
  const [rzpPaying, setRzpPaying] = useState(false);
  const rzpRef = useRef<any>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [discount, setDiscount] = useState<{ amount: number; code: string } | null>(null);

  const planId = params.get('plan') || '';
  const interval = params.get('interval') || 'monthly';
  // Back from Stripe's card setup: the coupon that needed the card, and a
  // flag that the card was just added (the webhook that records it can lag
  // the redirect by a second or two).
  const couponParam = (params.get('coupon') || '').trim();
  const cardJustAdded = params.get('card') === 'added';
  const provider = order?.provider || 'stripe';
  const { ready: rzpReady, failed: rzpFailed } = useRazorpayScript(provider === 'razorpay');

  useEffect(() => {
    const handlePopState = () => nav('/billing', { replace: true });
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [nav]);

  const doCheckout = (couponCode?: string) =>
    api.get('/billing/subscription')
      .then(({ data }) => {
        if (data?.plan?._id === planId) { nav('/billing', { replace: true }); return null; }
        return api.post('/billing/checkout', { planId, interval, ...(couponCode ? { couponCode } : {}) });
      })
      .then((res) => {
        if (!res) return;
        if (res.data.isScheduledDowngrade) {
          nav(`/billing?downgrade=1&plan=${encodeURIComponent(res.data.plan.name)}&date=${encodeURIComponent(res.data.effectiveDate)}`, { replace: true });
          return;
        }
        if (res.data.cardRequired && res.data.setupUrl) {
          // A coupon is applied and there is no card on file: the card comes
          // first, then the subscription. Stripe sends the customer back here
          // with the coupon preserved.
          window.location.href = res.data.setupUrl; return;
        }
        if (!res.data.clientSecret) {
          if (res.data.setupUrl) { window.location.href = res.data.setupUrl; return; }
          nav('/billing?success=true', { replace: true }); return;
        }
        setOrder(res.data);
        setPlan(res.data.plan);
        if (res.data.currentPlan) setCurrentPlan(res.data.currentPlan);
        if (res.data.discount) setDiscount(res.data.discount);
      });

  const applyCoupon = async () => {
    if (!couponInput.trim()) return;
    setCouponLoading(true);
    setCouponError('');
    setOrder(null); // unmount Stripe Elements before reinitialising with new clientSecret
    try {
      await doCheckout(couponInput.trim());
      setAppliedCoupon(couponInput.trim());
    } catch (e: any) {
      setCouponError(e.response?.data?.message || 'Invalid coupon code');
      // restore previous order so payment form comes back
      await doCheckout();
    } finally {
      setCouponLoading(false);
    }
  };

  // Returning from card setup with a coupon: give the card webhook a moment,
  // then run the checkout with the coupon; if Stripe still reports no card,
  // retry a few times before giving up.
  const resumeWithCoupon = async (code: string) => {
    setCouponInput(code);
    setAppliedCoupon(code);
    for (let attempt = 0; attempt < 4; attempt++) {
      if (cardJustAdded || attempt > 0) await new Promise((r) => setTimeout(r, attempt === 0 ? 1500 : 2500));
      const { data } = await api.get('/billing/payment-methods').catch(() => ({ data: [] }));
      if (Array.isArray(data) && data.length > 0) break;
    }
    await doCheckout(code);
  };

  useEffect(() => {
    if (!planId) { nav('/billing', { replace: true }); return; }

    // First check if this is an upgrade (existing subscriber) — if so, show
    // a confirm screen rather than immediately executing the charge.
    api.get(`/billing/upgrade-preview?planId=${planId}&interval=${interval}`)
      .then(({ data }) => {
        if (data.hasExistingSubscription) {
          // Show confirmation — don't execute yet
          setPlan(data.plan);
          setCurrentPlan(data.currentPlan);
          setOrder({ isUpgradePreview: true, proratedAmount: data.proratedAmount, isDowngrade: data.isDowngrade });
          if (couponParam) { setCouponInput(couponParam); setAppliedCoupon(couponParam); }
        } else if (couponParam) {
          resumeWithCoupon(couponParam).catch(() => setError('Unable to start checkout. Please try again.'));
        } else {
          // New subscriber — run normal checkout to get Stripe Elements
          doCheckout().catch(() => setError('Unable to start checkout. Please try again.'));
        }
      })
      .catch(() => doCheckout().catch(() => setError('Unable to start checkout. Please try again.')));
  }, [planId, interval]);

  if (error) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0a14]">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error}</p>
          <button onClick={() => nav('/billing')} className="text-accent hover:underline text-sm">Back to plans</button>
        </div>
      </div>
    );
  }

  const price = plan ? (interval === 'yearly' ? Math.round(plan.price * 0.8) : plan.price) : 0;
  const features = plan ? [
    { icon: Zap, text: `${(plan.limits.tokensPerMonth || 0).toLocaleString()} tokens/mo` },
    { icon: BarChart3, text: `${plan.limits.bots} bot${plan.limits.bots === 1 ? '' : 's'}` },
    { icon: Shield, text: `${plan.limits.storageMB >= 1024 ? `${(plan.limits.storageMB / 1024).toFixed(plan.limits.storageMB % 1024 ? 1 : 0)} GB` : `${plan.limits.storageMB} MB`} knowledge storage` },
    { icon: BarChart3, text: `${plan.features.analytics === 'advanced' ? 'Advanced' : 'Basic'} analytics` },
    { icon: Check, text: 'Custom branding' },
    ...(plan.features.customBranding ? [{ icon: Check, text: 'No "Powered by Augnovo" badge' }] : []),
    ...(plan.features.clientPortal ? [{ icon: Check, text: 'Client portal' }] : []),
    { icon: Check, text: plan.features.clientPortal ? 'Add-ons available: Sheets connector, custom domain' : 'Add-on available: Sheets connector' },
  ] : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col lg:flex-row bg-[#0a0a14] overflow-y-auto lg:overflow-hidden">
      {plan && <MobilePlanCard plan={plan} interval={interval} price={price} currentPlan={currentPlan} />}

      {/* Left — plan summary */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-[#12122a] to-[#0a0a18] overflow-y-auto flex-col">
        {plan ? (
          <div className="flex-1 flex flex-col justify-center max-w-[400px] ml-auto mr-16">
            <div className="w-48 h-48 mb-6 -ml-4">
              <Lottie animationData={paymentAnimation} loop />
            </div>

            {currentPlan ? (
              <div className="flex items-center gap-2 mb-5">
                <span className="text-gray-500 text-xs line-through">{currentPlan.name} £{currentPlan.price}/mo</span>
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-accent"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1">
                  <div className="w-2 h-2 rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]" />
                  <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
                </div>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1 mb-5 w-fit">
                <div className="w-2 h-2 rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]" />
                <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
              </div>
            )}

            {interval === 'yearly' ? (
              <>
                <h1 className="text-white text-4xl font-bold mb-1">£{Math.round(plan.price * 12 * 0.8).toLocaleString()}<span className="text-lg text-gray-500 font-normal">/year</span></h1>
                <p className="text-green-400 text-sm mb-6">£{price}/mo — Save 20% vs monthly</p>
              </>
            ) : (
              <>
                <h1 className="text-white text-4xl font-bold mb-1">£{price}<span className="text-lg text-gray-500 font-normal">/month</span></h1>
                <div className="mb-6" />
              </>
            )}

            <div className="relative bg-gradient-to-br from-accent/20 via-accent/5 to-transparent border border-accent/10 rounded-2xl p-5 mb-7 overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-accent/10 rounded-full blur-3xl -mr-10 -mt-10" />
              <div className="relative">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center"><Zap size={18} className="text-accent" /></div>
                  <div>
                    <p className="text-white text-sm font-semibold">{plan.name}</p>
                    <p className="text-gray-500 text-xs">Augnovo AI Platform</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <MetricCell value={Math.min(plan.limits.bots, 1000)} label="Bots" />
                  <MetricCell value={formatTokens(plan.limits.tokensPerMonth || 0)} label="Tokens/mo" />
                  <MetricCell value={Math.min(plan.limits.knowledgeSources, 1000)} label="Sources" />
                </div>
              </div>
            </div>

            <p className="text-gray-500 text-xs uppercase tracking-widest font-medium mb-4">What's included</p>
            <div className="space-y-2.5 mb-7">
              {features.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-5 h-5 rounded-full bg-accent/10 flex items-center justify-center"><Check size={10} className="text-accent" /></div>
                  <span className="text-gray-300 text-sm">{item.text}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-5 pt-4 border-t border-white/5">
              <div className="flex items-center gap-2"><Shield size={13} className="text-green-500" /><span className="text-gray-500 text-xs">SSL Encrypted</span></div>
              <div className="flex items-center gap-2"><Check size={13} className="text-green-500" /><span className="text-gray-500 text-xs">Cancel anytime</span></div>
              <div className="flex items-center gap-2"><Zap size={13} className="text-green-500" /><span className="text-gray-500 text-xs">Instant access</span></div>
            </div>
          </div>
        ) : <LeftSkeleton />}
      </div>

      {/* Right — payment UI (Stripe Elements or Razorpay modal) */}
      <div className="w-full lg:w-1/2 lg:overflow-y-auto bg-[#0e0e1c] border-t lg:border-t-0 lg:border-l border-white/5">
        <div className="max-w-[420px] mx-auto lg:mr-auto lg:ml-16 px-5 lg:px-0 py-6 lg:py-14">
          <h2 className="text-white text-lg font-semibold mb-1">Payment details</h2>
          <p className="text-gray-500 text-sm mb-6">Complete your subscription setup.</p>

          {/* Coupon code */}
          <div className="mb-6">
            {appliedCoupon ? (
              <div className="flex items-center justify-between bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3">
                <span className="text-green-400 text-sm font-mono font-medium">{appliedCoupon} applied ✓</span>
                <button onClick={() => { setAppliedCoupon(''); setCouponInput(''); setDiscount(null); doCheckout().catch(() => {}); }} className="text-gray-500 hover:text-white text-xs">Remove</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input maxLength={200}
                  type="text"
                  placeholder="Have a coupon code?"
                  value={couponInput}
                  onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponError(''); }}
                  onKeyDown={e => e.key === 'Enter' && applyCoupon()}
                  className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/50 placeholder:text-gray-600"
                />
                <button
                  onClick={applyCoupon}
                  disabled={!couponInput.trim() || couponLoading}
                  className="px-4 py-2.5 bg-white/5 border border-white/10 hover:border-accent/40 text-white text-sm rounded-xl disabled:opacity-40 transition-colors"
                >
                  {couponLoading ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
                </button>
              </div>
            )}
            {couponError && <p className="text-red-400 text-xs mt-1.5">{couponError}</p>}
          </div>

          {/* ── Upgrade confirmation (existing subscriber) ───────────────────── */}
          {order?.isUpgradePreview && plan ? (
            <div className="space-y-4">
              {error && <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">{error}</div>}
              <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-gray-400">{plan.name} plan</span><span className="text-white font-medium">£{interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price}/{interval === 'yearly' ? 'year' : 'month'}</span></div>
                {order.proratedAmount !== null && (
                  <div className="flex justify-between"><span className="text-gray-400">Due today (prorated)</span><span className="text-white font-medium">£{order.proratedAmount?.toFixed(2)}</span></div>
                )}
                <div className="h-px bg-white/[0.08]" />
                <p className="text-gray-500 text-xs">Your card on file will be charged. Future renewals at the full plan price.</p>
              </div>
              {/* Coupon for upgrade */}
              <div>
                {appliedCoupon ? (
                  <div className="flex items-center justify-between bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3">
                    <span className="text-green-400 text-sm font-mono font-medium">{appliedCoupon} ✓</span>
                    <button onClick={() => { setAppliedCoupon(''); setCouponInput(''); }} className="text-gray-500 hover:text-white text-xs">Remove</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input maxLength={200} type="text" placeholder="Have a coupon?" value={couponInput} onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponError(''); }} className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/50 placeholder:text-gray-600" />
                    <button onClick={async () => { setCouponLoading(true); setCouponError(''); try { await api.get(`/billing/validate-coupon?code=${couponInput.trim()}`); setAppliedCoupon(couponInput.trim()); } catch (e: any) { setCouponError(e.response?.data?.message || 'Invalid coupon'); } finally { setCouponLoading(false); } }} disabled={!couponInput.trim() || couponLoading} className="px-4 py-2.5 bg-white/5 border border-white/10 hover:border-accent/40 text-white text-sm rounded-xl disabled:opacity-40 transition-colors">
                      {couponLoading ? <Loader2 size={14} className="animate-spin" /> : 'Apply'}
                    </button>
                  </div>
                )}
                {couponError && <p className="text-red-400 text-xs mt-1.5">{couponError}</p>}
              </div>
              <button
                onClick={async () => { setError(''); setOrder(null); await doCheckout(appliedCoupon || undefined).catch(e => setError(e.response?.data?.message || 'Upgrade failed')); }}
                className="w-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white py-3.5 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                Confirm upgrade
              </button>
              <button onClick={() => nav('/billing')} className="w-full text-gray-500 hover:text-white text-sm py-2 transition-colors">← Back to plans</button>
            </div>
          ) : null}

          {/* ── Stripe ───────────────────────────────────────────────────────── */}
          {provider === 'stripe' && order?.clientSecret && plan ? (
            <Elements
              key={order.clientSecret}
              stripe={stripePromise}
              options={{
                clientSecret: order.clientSecret,
                appearance: {
                  theme: 'night',
                  variables: {
                    colorPrimary: '#6366F1', colorBackground: '#161628',
                    colorText: '#e2e2e2', colorTextSecondary: '#6b6b8a',
                    colorDanger: '#ef4444', borderRadius: '10px',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                  },
                  rules: {
                    '.Input': { backgroundColor: '#1a1a2e', border: '1px solid rgba(255,255,255,0.08)', padding: '12px 14px', fontSize: '14px' },
                    '.Input:focus': { borderColor: '#6366F1', boxShadow: '0 0 0 1px #6366F1' },
                    '.Tab': { backgroundColor: '#1a1a2e', border: '1px solid rgba(255,255,255,0.08)' },
                    '.Tab--selected': { backgroundColor: '#6366F1', borderColor: '#6366F1' },
                    '.Label': { color: '#6b6b8a', fontSize: '13px', marginBottom: '6px' },
                  },
                },
              }}
            >
              <PaymentForm plan={plan} interval={interval} />
            </Elements>
          ) : null}

          {/* ── Razorpay ─────────────────────────────────────────────────────── */}
          {provider === 'razorpay' && order && plan ? (() => {
            const openRzp = () => {
              if (!rzpReady || !order) return;
              setRzpPaying(true);
              const rzp = new window.Razorpay({
                key: order.keyId,
                subscription_id: order.subscriptionId,
                name: 'Augnovo',
                description: `${plan.name} — ${interval === 'yearly' ? 'Yearly' : 'Monthly'}`,
                theme: { color: '#6366F1' },
                modal: { ondismiss: () => setRzpPaying(false) },
                handler: async (resp: any) => {
                  try {
                    await api.post('/billing/confirm', {
                      paymentId: resp.razorpay_payment_id,
                      subscriptionId: resp.razorpay_subscription_id,
                      signature: resp.razorpay_signature,
                    });
                    nav('/billing?success=true', { replace: true });
                  } catch (e: any) {
                    setError(e.response?.data?.message || 'Verification failed. Contact support.');
                    setRzpPaying(false);
                  }
                },
              });
              rzpRef.current = rzp;
              rzp.on('payment.failed', (r: any) => { setError(r.error?.description || 'Payment failed'); setRzpPaying(false); });
              rzp.open();
            };
            const priceUsd = order.priceUsd || (interval === 'yearly' ? Math.round(plan.price * 12 * 0.8) : plan.price);
            return (
              <div className="space-y-4">
                {error && <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">{error}</div>}
                <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-4 space-y-3">
                  <div className="flex justify-between text-sm"><span className="text-gray-400">{plan.name} plan</span><span className="text-white font-medium">£{priceUsd}/{interval === 'yearly' ? 'year' : 'month'}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-gray-400">Currency</span><span className="text-white">{order.currency || 'INR'}</span></div>
                  <div className="h-px bg-white/[0.08]" />
                  <div className="flex justify-between font-semibold"><span className="text-white">Total today</span><span className="text-white">£{priceUsd}</span></div>
                </div>
                <button onClick={openRzp} disabled={!rzpReady || rzpPaying || rzpFailed}
                  className="w-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:bg-accent/90 text-white py-3.5 rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
                  {rzpFailed ? 'Payment unavailable' : rzpPaying || !rzpReady ? <><Loader2 size={16} className="animate-spin" /> Loading...</> : `Pay £${priceUsd} with Razorpay`}
                </button>
                {rzpFailed && (
                  <p className="text-center text-red-400 text-xs">Couldn't load the payment window — check your connection and refresh the page.</p>
                )}
                <p className="text-center text-gray-600 text-xs">Secured by Razorpay · Cancel anytime</p>
                <button onClick={() => nav('/billing')} className="w-full text-gray-500 hover:text-white text-sm py-2 transition-colors">← Back to plans</button>
              </div>
            );
          })() : null}

          {/* ── Skeleton ─────────────────────────────────────────────────────── */}
          {!order && !error ? <RightSkeleton /> : null}
        </div>
      </div>
    </div>
  );
}
