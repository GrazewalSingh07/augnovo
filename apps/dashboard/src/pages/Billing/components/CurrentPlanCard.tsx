import Badge from '@/components/ui/Badge';
import ProgressBar from '@/components/ui/ProgressBar';
import { CURRENT_PLAN } from '@/constants/billing';

export default function CurrentPlanCard() {
  const plan = CURRENT_PLAN;

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-xl font-bold">{plan.name}</h2>
          <Badge variant="green">Active</Badge>
        </div>
        <div className="text-right">
          <span className="text-white text-3xl font-bold">${plan.price}</span>
          <span className="text-muted text-sm">/{plan.period}</span>
        </div>
      </div>
      <p className="text-muted text-sm mb-6">
        Your plan automatically renews on {plan.renewalDate}.
      </p>

      {/* Usage stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {plan.usage.map((item) => (
          <div key={item.label} className="bg-surface border border-border rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-muted text-xs font-medium">{item.label}</span>
              <span className="text-muted text-xs">{item.used} / {item.total}</span>
            </div>
            <ProgressBar value={item.percent} max={100} />
          </div>
        ))}
      </div>
    </div>
  );
}
