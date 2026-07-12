import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { Check, Zap, Shield, Headphones, BarChart3, Loader2 } from 'lucide-react';
import Lottie from 'lottie-react';
import paymentAnimation from '@/assets/payment-animation.json';
import api from '@/services/client';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLIC_KEY || '');

const formatTokens = (n: number) =>
  n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${n / 1000}K` : String(n);

/**
 * Compact plan summary shown only below the `lg` breakpoint. The desktop
 * layout renders a full-height marketing panel with a Lottie animation; on
 * mobile we drop the illustration entirely and lead with the numbers so the
 * payment form is above the fold.
 */
function MobilePlanCard({
  plan,
  interval,
  price,
  currentPlan,
}: {
  plan: any;
  interval: string;
  price: number;
  currentPlan?: any;
}) {
  return (
    <div className="lg:hidden w-full bg-gradient-to-br from-[#12122a] to-[#0a0a18] px-5 pt-6 pb-5 border-b border-white/5">
      {/* Plan chip + optional "upgrading from" badge */}
      <div className="flex items-center gap-2 flex-wrap mb-3">
        {currentPlan && (
          <>
            <span className="text-gray-500 text-[11px] line-through">
              {currentPlan.name} ${currentPlan.price}/mo
            </span>
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-accent">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </>
        )}
        <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1">
          <div className="w-1.5 h-1.5 rounded-full bg-accent" />
          <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
        </div>
      </div>

      {/* Price */}
      {interval === 'yearly' ? (
        <div className="flex items-baseline gap-2 mb-3">
          <h1 className="text-white text-3xl font-bold">
            ${Math.round(plan.price * 12 * 0.8).toLocaleString()}
          </h1>
          <span className="text-gray-500 text-sm">/year</span>
          <span className="text-green-400 text-xs ml-auto">Save 20%</span>
        </div>
      ) : (
        <div className="flex items-baseline gap-2 mb-3">
          <h1 className="text-white text-3xl font-bold">${price}</h1>
          <span className="text-gray-500 text-sm">/month</span>
        </div>
      )}

      {/* Numbers strip */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <MetricCell value={plan.limits.bots > 9999 ? '∞' : plan.limits.bots} label="Bots" />
        <MetricCell value={formatTokens(plan.limits.tokensPerMonth || 0)} label="Tokens/mo" />
        <MetricCell value={plan.limits.knowledgeSources > 9999 ? '∞' : plan.limits.knowledgeSources} label="Sources" />
      </div>

      {/* Trust badges — small, inline */}
      <div className="flex items-center gap-3 flex-wrap text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1"><Shield size={11} className="text-green-500" /> SSL</span>
        <span className="inline-flex items-center gap-1"><Check size={11} className="text-green-500" /> Cancel anytime</span>
        <span className="inline-flex items-center gap-1"><Zap size={11} className="text-green-500" /> Instant access</span>
      </div>
    </div>
  );
}

function MetricCell({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="bg-white/5 rounded-lg px-2.5 py-2 text-center">
      <p className="text-white text-sm font-bold">{value}</p>
      <p className="text-gray-500 text-[10px]">{label}</p>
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
      confirmParams: {
        return_url: `${window.location.origin}/billing?success=true`,
      },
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
        <div className="mt-4 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full mt-6 bg-accent hover:bg-accent/90 text-white py-3.5 rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
      >
        {loading ? (
          <><Loader2 size={16} className="animate-spin" /> Processing...</>
        ) : interval === 'yearly' ? (
          `Subscribe — $${Math.round(plan.price * 12 * 0.8).toLocaleString()}/year`
        ) : (
          `Subscribe — $${plan.price}/month`
        )}
      </button>

      <p className="text-center text-gray-600 text-xs mt-4">
        By subscribing you agree to our terms. Cancel anytime.
      </p>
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
      <div className="w-20 h-3 bg-white/5 rounded mb-4" />
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-md bg-white/5" />
            <div className="h-3 bg-white/5 rounded" style={{ width: `${120 + i * 20}px` }} />
          </div>
        ))}
      </div>
      <div className="h-px bg-white/5 my-6" />
      <div className="flex gap-6">
        <div className="w-24 h-3 bg-white/5 rounded" />
        <div className="w-24 h-3 bg-white/5 rounded" />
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
  const [clientSecret, setClientSecret] = useState('');
  const [plan, setPlan] = useState<any>(null);
  const [currentPlan, setCurrentPlan] = useState<any>(null);
  const [error, setError] = useState('');

  const planId = params.get('plan') || '';
  const interval = params.get('interval') || 'monthly';

  // Handle browser back — go to /billing instead of staying in checkout
  useEffect(() => {
    const handlePopState = () => nav('/billing', { replace: true });
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [nav]);

  useEffect(() => {
    if (!planId) { nav('/billing', { replace: true }); return; }

    // Check if user already has this exact plan
    api.get('/billing/subscription').then(({ data }) => {
      if (data?.plan?._id === planId) {
        nav('/billing', { replace: true });
        return;
      }
      return api.post('/billing/checkout', { planId, interval });
    })
      .then((res) => {
        if (!res) return;
        setClientSecret(res.data.clientSecret);
        setPlan(res.data.plan);
        if (res.data.currentPlan) setCurrentPlan(res.data.currentPlan);
      })
      .catch(() => setError('Unable to start checkout. Please try again.'));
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
    { icon: Shield, text: `${plan.limits.knowledgeSources > 9999 ? 'Unlimited' : plan.limits.knowledgeSources} knowledge sources` },
    { icon: BarChart3, text: `${plan.features.analytics === 'advanced' ? 'Advanced' : 'Basic'} analytics` },
    ...(plan.features.prioritySupport ? [{ icon: Headphones, text: 'Priority support' }] : []),
    ...(plan.features.customBranding ? [{ icon: Check, text: 'Custom branding' }] : []),
    ...(plan.features.slaGuarantee ? [{ icon: Shield, text: 'SLA guarantee' }] : []),
    ...(plan.features.dedicatedSuccessManager ? [{ icon: Headphones, text: 'Dedicated success manager' }] : []),
  ] : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col lg:flex-row bg-[#0a0a14] overflow-y-auto lg:overflow-hidden">
      {/* ── Mobile plan summary — compact card, only shown below lg ──────── */}
      {plan && (
        <MobilePlanCard
          plan={plan}
          interval={interval}
          price={price}
          currentPlan={currentPlan}
        />
      )}

      {/* ── Desktop left panel (lg+): full plan summary + illustration ──── */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-[#12122a] to-[#0a0a18] overflow-y-auto flex-col">
        {plan ? (
          <div className="flex-1 flex flex-col justify-center max-w-[400px] ml-auto mr-16">
            {/* Lottie animation */}
            <div className="w-48 h-48 mb-6 -ml-4">
              <Lottie animationData={paymentAnimation} loop />
            </div>

            {/* Upgrade badge */}
            {currentPlan ? (
              <div className="flex items-center gap-2 mb-5">
                <span className="text-gray-500 text-xs line-through">{currentPlan.name} ${currentPlan.price}/mo</span>
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-accent"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
                <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1">
                  <div className="w-2 h-2 rounded-full bg-accent" />
                  <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
                </div>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-full px-3 py-1 mb-5 w-fit">
                <div className="w-2 h-2 rounded-full bg-accent" />
                <span className="text-accent text-xs font-medium">{plan.name} Plan</span>
              </div>
            )}

            {interval === 'yearly' ? (
              <>
                <h1 className="text-white text-4xl font-bold mb-1">
                  ${Math.round(plan.price * 12 * 0.8).toLocaleString()}<span className="text-lg text-gray-500 font-normal">/year</span>
                </h1>
                <p className="text-green-400 text-sm mb-6">
                  ${price}/mo — Save 20% vs monthly
                </p>
              </>
            ) : (
              <>
                <h1 className="text-white text-4xl font-bold mb-1">
                  ${price}<span className="text-lg text-gray-500 font-normal">/month</span>
                </h1>
                <div className="mb-6" />
              </>
            )}

            {/* Visual card */}
            <div className="relative bg-gradient-to-br from-accent/20 via-accent/5 to-transparent border border-accent/10 rounded-2xl p-5 mb-7 overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-accent/10 rounded-full blur-3xl -mr-10 -mt-10" />
              <div className="absolute bottom-0 left-0 w-24 h-24 bg-purple-500/10 rounded-full blur-2xl -ml-8 -mb-8" />
              <div className="relative">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
                    <Zap size={18} className="text-accent" />
                  </div>
                  <div>
                    <p className="text-white text-sm font-semibold">{plan.name}</p>
                    <p className="text-gray-500 text-xs">Augnovo AI Platform</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-white/5 rounded-lg px-3 py-2 text-center">
                    <p className="text-white text-sm font-bold">{plan.limits.bots > 9999 ? '∞' : plan.limits.bots}</p>
                    <p className="text-gray-500 text-[10px]">Bots</p>
                  </div>
                  <div className="bg-white/5 rounded-lg px-3 py-2 text-center">
                    <p className="text-white text-sm font-bold">{
                      plan.limits.tokensPerMonth >= 1_000_000
                        ? (plan.limits.tokensPerMonth / 1_000_000) + 'M'
                        : plan.limits.tokensPerMonth >= 1000
                          ? (plan.limits.tokensPerMonth / 1000) + 'K'
                          : plan.limits.tokensPerMonth
                    }</p>
                    <p className="text-gray-500 text-[10px]">Tokens/mo</p>
                  </div>
                  <div className="bg-white/5 rounded-lg px-3 py-2 text-center">
                    <p className="text-white text-sm font-bold">{plan.limits.knowledgeSources > 9999 ? '∞' : plan.limits.knowledgeSources}</p>
                    <p className="text-gray-500 text-[10px]">Sources</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Features */}
            <p className="text-gray-500 text-xs uppercase tracking-widest font-medium mb-4">What's included</p>
            <div className="space-y-2.5 mb-7">
              {features.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-5 h-5 rounded-full bg-accent/10 flex items-center justify-center">
                    <Check size={10} className="text-accent" />
                  </div>
                  <span className="text-gray-300 text-sm">{item.text}</span>
                </div>
              ))}
            </div>

            {/* Trust */}
            <div className="flex items-center gap-5 pt-2 border-t border-white/5">
              <div className="flex items-center gap-2 pt-4">
                <Shield size={13} className="text-green-500" />
                <span className="text-gray-500 text-xs">SSL Encrypted</span>
              </div>
              <div className="flex items-center gap-2 pt-4">
                <Check size={13} className="text-green-500" />
                <span className="text-gray-500 text-xs">Cancel anytime</span>
              </div>
              <div className="flex items-center gap-2 pt-4">
                <Zap size={13} className="text-green-500" />
                <span className="text-gray-500 text-xs">Instant access</span>
              </div>
            </div>
          </div>
        ) : (
          <LeftSkeleton />
        )}
      </div>

      {/* Right — payment form */}
      <div className="w-full lg:w-1/2 lg:overflow-y-auto bg-[#0e0e1c] border-t lg:border-t-0 lg:border-l border-white/5">
        <div className="max-w-[420px] mx-auto lg:mr-auto lg:ml-16 px-5 lg:px-0 py-6 lg:py-14">
          <h2 className="text-white text-lg font-semibold mb-1">Payment details</h2>
          <p className="text-gray-500 text-sm mb-8">Complete your subscription setup.</p>

          {clientSecret && plan ? (
            <Elements
              stripe={stripePromise}
              options={{
                clientSecret,
                appearance: {
                  theme: 'night',
                  variables: {
                    colorPrimary: '#6366F1',
                    colorBackground: '#161628',
                    colorText: '#e2e2e2',
                    colorTextSecondary: '#6b6b8a',
                    colorDanger: '#ef4444',
                    borderRadius: '10px',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    spacingUnit: '4px',
                  },
                  rules: {
                    '.Input': {
                      backgroundColor: '#1a1a2e',
                      border: '1px solid rgba(255,255,255,0.08)',
                      padding: '12px 14px',
                      fontSize: '14px',
                    },
                    '.Input:focus': {
                      borderColor: '#6366F1',
                      boxShadow: '0 0 0 1px #6366F1',
                    },
                    '.Tab': {
                      backgroundColor: '#1a1a2e',
                      border: '1px solid rgba(255,255,255,0.08)',
                    },
                    '.Tab--selected': {
                      backgroundColor: '#6366F1',
                      borderColor: '#6366F1',
                    },
                    '.Label': {
                      color: '#6b6b8a',
                      fontSize: '13px',
                      marginBottom: '6px',
                    },
                  },
                },
              }}
            >
              <PaymentForm plan={plan} interval={interval} />
            </Elements>
          ) : (
            <RightSkeleton />
          )}
        </div>
      </div>
    </div>
  );
}
