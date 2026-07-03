import { useState } from 'react';
import Badge from '@/components/ui/Badge';
import PlanCard from './PlanCard';
import { usePlans, useSubscription } from '@/hooks/queries';

export default function AvailablePlans() {
  const [billing, setBilling] = useState<'monthly' | 'annually'>('monthly');
  const { data: plans = [], isLoading } = usePlans();
  const { data: sub } = useSubscription();

  const currentPlanId = sub?.plan?._id;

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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {plans.map((plan: any) => (
          <PlanCard
            key={plan._id}
            planId={plan._id}
            name={plan.name}
            description={plan.isFree ? 'Best for personal use.' : `Up to ${plan.limits?.bots} bots`}
            price={plan.isFree ? 'Free' : billing === 'annually' ? `$${Math.round(plan.price * 0.8)}` : `$${plan.price}`}
            period={plan.isFree ? '' : '/ per month'}
            isCurrent={plan._id === currentPlanId}
            isFree={plan.isFree}
            features={[
              `${plan.limits?.messagesPerMonth?.toLocaleString() || 'Unlimited'} Messages/mo`,
              `${plan.limits?.bots || 'Unlimited'} Bot${plan.limits?.bots === 1 ? '' : 's'}`,
              `${plan.features?.analytics === 'advanced' ? 'Advanced' : 'Basic'} Analytics`,
              ...(plan.features?.prioritySupport ? ['Priority Support'] : []),
              ...(plan.features?.slaGuarantee ? ['SLA Guarantees'] : []),
              ...(plan.features?.dedicatedSuccessManager ? ['Dedicated Success Manager'] : []),
            ]}
            interval={billing === 'annually' ? 'yearly' : 'monthly'}
          />
        ))}
      </div>
    </div>
  );
}
