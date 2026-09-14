import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Badge from '@/components/ui/Badge';
import PlanCard from './PlanCard';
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
  appliesTo: string[];
};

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
          const offer = plan.isFree || plan.isEnterprise ? null : getOfferForPlan(activeOffers, plan.slug);
          const discountPct = offer
            ? (billing === 'annually' ? offer.yearlyDiscount : offer.monthlyDiscount)
            : 0;
          const discountedPrice = discountPct > 0 && !plan.isFree && !plan.isEnterprise
            ? Math.round(basePrice * (1 - discountPct / 100))
            : null;
          return (
            <PlanCard
              key={plan._id}
              planId={plan._id}
              name={plan.name}
              description={plan.isFree ? 'For personal projects' : plan.isEnterprise ? 'Custom pricing' : `Up to ${plan.limits?.bots > 99999 ? 'unlimited' : plan.limits?.bots} bots`}
              price={plan.isFree ? 'Free' : plan.isEnterprise ? 'Custom' : `£${basePrice}`}
              period={plan.isFree || plan.isEnterprise ? '' : '/ per month'}
              isCurrent={isCurrent}
              isFree={plan.isFree}
              isEnterprise={plan.isEnterprise}
              features={[
                `${fmtCreditCount(plan.limits?.creditsPerMonth)} credits/mo`,
                `${plan.limits?.bots > 99999 ? 'Unlimited' : plan.limits?.bots} bot${plan.limits?.bots === 1 ? '' : 's'}`,
                `${plan.limits?.knowledgeSources > 99999 ? 'Unlimited' : plan.limits?.knowledgeSources} knowledge sources`,
                `${fmtStorage(plan.limits?.storageMB)} storage`,
                `${plan.limits?.teamMembers > 99999 ? 'Unlimited' : plan.limits?.teamMembers} team member${plan.limits?.teamMembers === 1 ? '' : 's'}`,
                ...(plan.features?.analytics !== 'none' ? [`${plan.features.analytics.charAt(0).toUpperCase() + plan.features.analytics.slice(1)} analytics`] : []),
                ...(plan.features?.support !== 'community' ? [`${plan.features.support.charAt(0).toUpperCase() + plan.features.support.slice(1)} support`] : []),
                ...(plan.features?.customBranding ? ['Custom branding'] : []),
                ...(plan.features?.slaGuarantee ? ['SLA guarantee'] : []),
              ]}
              interval={billing === 'annually' ? 'yearly' : 'monthly'}
              offerLabel={offer?.couponCode && discountPct > 0 ? `${offer.couponCode} — ${discountPct}% off` : undefined}
              discountedPrice={discountedPrice !== null ? `£${discountedPrice}` : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}
