import { useState } from 'react';
import Badge from '@/components/ui/Badge';
import PlanCard from './PlanCard';
import { usePlans, useSubscription } from '@/hooks/queries';

function fmtTokens(n: number) {
  if (!n || n >= 999999999) return 'Unlimited';
  if (n >= 1000000) return (n / 1000000) + 'M';
  if (n >= 1000) return (n / 1000) + 'K';
  return String(n);
}

function fmtStorage(mb: number) {
  if (!mb || mb >= 999999) return 'Unlimited';
  if (mb >= 1024) return (mb / 1024) + 'GB';
  return mb + 'MB';
}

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

      <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 ${plans.length >= 4 ? 'lg:grid-cols-4' : plans.length === 3 ? 'lg:grid-cols-3' : ''}`}>
        {plans.filter((p: any) => !p.isEnterprise).map((plan: any) => (
          <PlanCard
            key={plan._id}
            planId={plan._id}
            name={plan.name}
            description={plan.isFree ? 'For personal projects' : plan.isEnterprise ? 'Custom pricing' : `Up to ${plan.limits?.bots > 99999 ? 'unlimited' : plan.limits?.bots} bots`}
            price={plan.isFree ? 'Free' : plan.isEnterprise ? 'Custom' : billing === 'annually' ? `$${Math.round(plan.price * 0.8)}` : `$${plan.price}`}
            period={plan.isFree || plan.isEnterprise ? '' : '/ per month'}
            isCurrent={plan._id === currentPlanId}
            isFree={plan.isFree}
            isEnterprise={plan.isEnterprise}
            features={[
              `${fmtTokens(plan.limits?.tokensPerMonth)} tokens/mo`,
              `${plan.limits?.bots > 99999 ? 'Unlimited' : plan.limits?.bots} bot${plan.limits?.bots === 1 ? '' : 's'}`,
              `${plan.limits?.knowledgeSources > 99999 ? 'Unlimited' : plan.limits?.knowledgeSources} knowledge sources`,
              `${fmtStorage(plan.limits?.storageMB)} storage`,
              `${plan.limits?.teamMembers > 99999 ? 'Unlimited' : plan.limits?.teamMembers} team member${plan.limits?.teamMembers === 1 ? '' : 's'}`,
              `${plan.features?.model === 'sonnet' ? 'Sonnet' : 'Haiku'} AI model`,
              ...(plan.features?.analytics !== 'none' ? [`${plan.features.analytics.charAt(0).toUpperCase() + plan.features.analytics.slice(1)} analytics`] : []),
              ...(plan.features?.support !== 'community' ? [`${plan.features.support.charAt(0).toUpperCase() + plan.features.support.slice(1)} support`] : []),
              ...(plan.features?.customBranding ? ['Custom branding'] : []),
              ...(plan.features?.apiAccess ? ['API access'] : []),
              ...(plan.features?.slaGuarantee ? ['SLA guarantee'] : []),
            ]}
            interval={billing === 'annually' ? 'yearly' : 'monthly'}
          />
        ))}
      </div>
    </div>
  );
}
