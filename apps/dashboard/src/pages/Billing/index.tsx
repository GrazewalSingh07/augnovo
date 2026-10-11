import { useEffect, useRef } from 'react';
import { CheckCircle, Loader2, ArrowDownCircle } from 'lucide-react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import usePaymentConfirmation from './hooks/usePaymentConfirmation';
import CurrentPlanCard from './components/CurrentPlanCard';
import AvailablePlans from './components/AvailablePlans';
import AddonsSection from './components/AddonsSection';
import CompareFeatures from './components/CompareFeatures';
import CustomSolutionCTA from './components/CustomSolutionCTA';
import { useMarkOnboarded } from '@/hooks/queries';
import { useSubscription, usePlans, useAddons, usePaymentMethods, useTokenUsage } from '@/hooks/queries/useBilling';
import { useAddonModal } from '@/store/addonModalStore';

export default function Billing() {
  const { status } = usePaymentConfirmation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const markOnboarded = useMarkOnboarded();
  const plansRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    markOnboarded.mutate();
  }, []);

  // Scroll to the plans section after an "Upgrade" link or a redirect.
  // The cards above it (current plan, add-ons) load after mount and grow;
  // scrolling before they are in makes the page jump as they appear. So
  // wait until every query the page renders has settled, let the browser
  // lay it out, then do ONE smooth scroll. A 3s fallback covers a request
  // that hangs.
  const sub = useSubscription();
  const plans = usePlans();
  const addons = useAddons();
  const methods = usePaymentMethods();
  const usage = useTokenUsage();
  const settled = [sub, plans, addons, methods, usage].every((q) => !q.isLoading);
  const scrolled = useRef(false);
  useEffect(() => {
    if (params.get('scrollToPlans') !== '1' || scrolled.current) return;
    const go = () => {
      if (scrolled.current) return;
      scrolled.current = true;
      requestAnimationFrame(() => requestAnimationFrame(() =>
        plansRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
    };
    if (settled) { go(); return; }
    const fallback = setTimeout(go, 3000);
    return () => clearTimeout(fallback);
  }, [params, settled]);
  // Back from Stripe's card page (or any deep link): reopen the add-on
  // purchase with the coupon it was started with.
  const openAddon = useAddonModal((s) => s.openAddon);
  useEffect(() => {
    const addon = params.get('addon');
    if (addon !== 'connectors' && addon !== 'docsConnector' && addon !== 'customDomain') return;
    openAddon({ key: addon, projectId: params.get('projectId'), couponCode: params.get('coupon') });
    const next = new URLSearchParams(params);
    ['addon', 'projectId', 'coupon', 'card'].forEach((k) => next.delete(k));
    navigate({ pathname: '/billing', search: next.toString() ? `?${next}` : '' }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const downgradePlan = params.get('plan');
  const downgradeDate = params.get('date');
  const isDowngradeNotice = params.get('downgrade') === '1' && downgradePlan && downgradeDate;

  return (
    <div className="px-7 py-5 flex flex-col gap-10">
      {/* Confirming banner */}
      {status === 'confirming' && (
        <div className="bg-accent/10 border border-accent/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <Loader2 size={20} className="text-accent animate-spin shrink-0" />
          <div>
            <p className="text-accent font-semibold text-sm">Confirming your payment...</p>
            <p className="text-accent/60 text-xs">This will only take a moment.</p>
          </div>
        </div>
      )}

      {/* Success banner */}
      {status === 'success' && (
        <div className="bg-green-500/10 border border-green-500/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <CheckCircle size={20} className="text-green-400 shrink-0" />
          <div>
            <p className="text-green-400 font-semibold text-sm">Plan updated successfully!</p>
            <p className="text-green-400/70 text-xs">Your subscription is now active.</p>
          </div>
        </div>
      )}

      {/* Payment pending banner — confirm failed, webhook may still settle it */}
      {status === 'pending' && (
        <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <Loader2 size={20} className="text-yellow-400 animate-spin shrink-0" />
          <div>
            <p className="text-yellow-400 font-semibold text-sm">Payment is being processed</p>
            <p className="text-yellow-400/70 text-xs">
              We couldn't confirm it instantly. If you were charged, your plan will activate within a few minutes — refresh this page. Otherwise, please try again.
            </p>
          </div>
        </div>
      )}

      {/* Downgrade scheduled banner */}
      {isDowngradeNotice && (
        <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <ArrowDownCircle size={20} className="text-blue-400 shrink-0" />
          <div>
            <p className="text-blue-400 font-semibold text-sm">
              Downgrade to {downgradePlan} scheduled
            </p>
            <p className="text-blue-400/70 text-xs">
              Your current plan stays active until{' '}
              {new Date(downgradeDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.
              No charge until renewal.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Billing & Plans</h1>
        <p className="text-muted text-sm mt-1 max-w-lg">
          Manage your subscription, view current usage, and upgrade your plan to unlock higher limits and advanced enterprise features.
        </p>
      </div>

      <CurrentPlanCard />
      <AddonsSection />
      <div ref={plansRef}>
        <AvailablePlans />
      </div>
      {/* <CompareFeatures /> */}
      <CustomSolutionCTA />

    </div>
  );
}
