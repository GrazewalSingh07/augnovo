import { useState } from 'react';
import Badge from '@/components/ui/Badge';
import PlanCard from './PlanCard';
import { PLANS } from '@/constants/billing';

export default function AvailablePlans() {
  const [billing, setBilling] = useState<'monthly' | 'annually'>('monthly');

  return (
    <div>
      <h2 className="text-white text-xl font-bold mb-5">Available Plans</h2>

      {/* Toggle */}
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

      {/* Plan cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            name={plan.name}
            description={plan.description}
            price={billing === 'annually' && plan.priceNum ? `$${Math.round(plan.priceNum * 0.8)}` : plan.price}
            period={plan.period}
            isCurrent={plan.isCurrent}
            features={plan.features}
          />
        ))}
      </div>
    </div>
  );
}
