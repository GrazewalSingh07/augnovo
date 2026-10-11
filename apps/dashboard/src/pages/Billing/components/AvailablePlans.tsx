import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Badge from '@/components/ui/Badge';
import PlanCard from './PlanCard';
import EnterprisePlanCard from './EnterprisePlanCard';
import { usePlans, useSubscription } from '@/hooks/queries';
import { fmtCreditCount, fmtStorage } from '@/utils/formatters';
import api from '@/services/client';

type ActiveOffer = {
  _id: string;
  title: string;
  description: string;
  couponCode: string;
  monthlyDiscount: number;
  yearlyDiscount: number;
  showCurrentAsDiscounted: boolean;
  appliesTo: string[];
};

// The add-ons a plan sells are configured per plan in the internal
// dashboard (availableAddons); the card lists exactly those. Test clones
// (test-*) are never shown — they only exist for test plans.
const ADDON_LABELS: Record<string, string> = {
  connectors: 'Sheets connector',
  docsConnector: 'Docs connector',
  customDomain: 'custom domain',
};
function addonLine(keys: unknown): string[] {
  const names = (Array.isArray(keys) ? keys : [])
    .filter((k): k is string => typeof k === 'string' && !k.startsWith('test-'))
    .map((k) => ADDON_LABELS[k])
    .filter(Boolean);
  return names.length ? [`Add-on${names.length > 1 ? 's' : ''} available: ${names.join(', ')}`] : [];
}

function getOfferForPlan(offers: ActiveOffer[], planSlug: string) {
  return offers.find(o =>
    (o.monthlyDiscount > 0 || o.yearlyDiscount > 0) &&
    (o.appliesTo.length === 0 || o.appliesTo.includes(planSlug))
  ) ?? null;
}

export default function AvailablePlans() {
  const [billing, setBilling] = useState<'monthly' | 'annually'>('monthly');
  const { data: plans = [], isLoading } = usePlans();
  const { data: sub } = useSubscription();
  const { data: activeOffers = [] } = useQuery<ActiveOffer[]>({
    queryKey: ['active-offers'],
    queryFn: () => api.get('/offers/active').then(r => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const currentPlanId = sub?.plan?._id;
  const currentInterval = sub?.interval ?? 'monthly'; // 'monthly' | 'yearly'

  if (isLoading) {
    return <div className="h-60 animate-pulse bg-card rounded-xl" />;
  }

  return (
    <div>
      <h2 className="text-white text-xl font-bold mb-5">Available Plans</h2>

      <div className="flex items-center justify-center gap-1 mb-8">
        <div className="flex items-center bg-card border border-border rounded-full p-1">
          <button
            onClick={() => setBilling('monthly')}
            className={`px-5 py-2 rounded-full text-sm font-medium transition-all ${
              billing === 'monthly'
                ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white'
                : 'text-muted hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setBilling('annually')}
            className={`px-5 py-2 rounded-full text-sm font-medium transition-all flex items-center gap-2 ${
              billing === 'annually'
                ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white'
                : 'text-muted hover:text-white'
            }`}
          >
            Annually
            <Badge variant="green">Save 20%</Badge>
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${plans.length >= 4 ? 'lg:grid-cols-4' : plans.length === 3 ? 'lg:grid-cols-3' : ''}`}>
        {plans.filter((p: any) => !p.isEnterprise).map((plan: any) => {
          const basePrice = billing === 'annually' ? Math.round(plan.price * 0.8) : plan.price;
          const selectedInterval = billing === 'annually' ? 'yearly' : 'monthly';
          const isCurrent = plan._id === currentPlanId && (plan.isFree || currentInterval === selectedInterval);
          // Only show offer on plans that are worth acting on:
          // no sub → all paid plans | same plan diff interval → nudge | higher price → upgrade
          // suppress on cheaper plans so a Business subscriber isn't shown Starter offers
          const currentPlanPrice = sub?.plan?.price ?? 0;
          const isRelevantUpgrade = !plan.isFree && !plan.isEnterprise && (
            !currentPlanId ||
            plan._id.toString() === currentPlanId.toString() ||
            plan.price > currentPlanPrice
          );
          const offer = isCurrent || !isRelevantUpgrade
            ? null : getOfferForPlan(activeOffers, plan.slug);
          const discountPct = offer
            ? (billing === 'annually' ? offer.yearlyDiscount : offer.monthlyDiscount)
            : 0;

          // Two display modes:
          // Normal: real discount — show lower price as the deal, cross out full price
          // showCurrentAsDiscounted: anchor pricing — back-calculate a higher "was" price,
          //   show current price as the deal (no actual price change)
          let displayPrice = plan.isFree ? 'Free' : plan.isEnterprise ? 'Custom' : `£${basePrice}`;
          let discountedPrice: string | undefined;
          let wasPrice: string | undefined;

          if (!plan.isFree && !plan.isEnterprise && offer && discountPct > 0) {
            if (offer.showCurrentAsDiscounted) {
              // Inflate the "was" price so that currentPrice looks like (1 - pct%) of it
              wasPrice = `£${Math.round(basePrice / (1 - discountPct / 100))}`;
              discountedPrice = `£${basePrice}`;   // current price IS the deal
            } else {
              discountedPrice = `£${Math.round(basePrice * (1 - discountPct / 100))}`;
            }
          }

          const effectivePrice  = discountedPrice ?? `£${basePrice}`;
          const effectiveWas    = offer?.showCurrentAsDiscounted ? wasPrice : (discountedPrice ? `£${basePrice}` : undefined);

          let savingLabel: string | undefined;
          if (!plan.isFree && !plan.isEnterprise && offer && discountPct > 0) {
            const wasNum   = offer.showCurrentAsDiscounted ? Math.round(basePrice / (1 - discountPct / 100)) : basePrice;
            const dealNum  = offer.showCurrentAsDiscounted ? basePrice : Math.round(basePrice * (1 - discountPct / 100));
            const savedPmo = wasNum - dealNum;
            if (billing === 'annually') {
              const savedYear = Math.round((plan.price / (1 - discountPct / 100) - plan.price) * 12);
              if (savedYear > 0) savingLabel = offer.showCurrentAsDiscounted
                ? `Save £${savedYear} in your first year vs. normal price`
                : `Save £${Math.round((plan.price - dealNum) * 12)} in your first year`;
            } else {
              if (savedPmo > 0) savingLabel = `Save £${savedPmo} / month`;
            }
          }

          return (
            <PlanCard
              key={plan._id}
              planId={plan._id}
              name={plan.name}
              description={plan.isFree ? 'For personal projects' : plan.isEnterprise ? 'Custom pricing' : `Up to ${plan.limits?.bots > 99999 ? 'unlimited' : plan.limits?.bots} bots`}
              price={effectiveWas ?? displayPrice}
              period={plan.isFree || plan.isEnterprise ? '' : '/ per month'}
              isCurrent={isCurrent}
              isFree={plan.isFree}
              isEnterprise={plan.isEnterprise}
              features={[
                `${fmtCreditCount(plan.limits?.creditsPerMonth)} credits/mo`,
                `${plan.limits?.bots > 99999 ? 'Unlimited' : plan.limits?.bots} bot${plan.limits?.bots === 1 ? '' : 's'}`,
                `${fmtStorage(plan.limits?.storageMB)} knowledge storage`,
                ...(plan.features?.analytics !== 'none' ? [`${plan.features.analytics.charAt(0).toUpperCase() + plan.features.analytics.slice(1)} analytics`] : []),
                // Every plan can brand the widget (colours, name, avatar); only
                // customBranding-tier plans drop the "Powered by Augnovo" badge.
                // The badge itself is not listed on plans that carry it.
                'Custom branding',
                ...(plan.features?.customBranding ? ['No "Powered by Augnovo" badge'] : []),
                ...(plan.features?.clientPortal ? ['Client portal'] : []),
                // Paid add-ons (see the Add-ons section), never part of a plan.
                ...(plan.isFree ? [] : addonLine(plan.availableAddons)),
              ]}
              interval={billing === 'annually' ? 'yearly' : 'monthly'}
              offerLabel={offer?.couponCode && discountPct > 0 ? `${offer.couponCode} — ${discountPct}% off` : undefined}
              discountedPrice={discountedPrice}
              savingLabel={savingLabel}
              discountPct={discountPct > 0 ? discountPct : undefined}
            />
          );
        })}
      </div>

      {/* Enterprise — visible tier, sales-provisioned (no self-serve checkout) */}
      <div className="mt-4">
        <EnterprisePlanCard />
      </div>
    </div>
  );
}
