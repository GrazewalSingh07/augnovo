import { Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface PlanCardProps {
  planId: string;
  name: string;
  description: string;
  price: string;
  period: string;
  isCurrent: boolean;
  isFree: boolean;
  isEnterprise?: boolean;
  features: string[];
  interval: string;
}

export default function PlanCard({ planId, name, description, price, period, isCurrent, isFree, isEnterprise, features, interval }: PlanCardProps) {
  const nav = useNavigate();

  const handleClick = () => {
    if (isCurrent || isFree) return;
    if (isEnterprise) return; // handled by Talk to Sales CTA
    nav(`/billing/checkout?plan=${planId}&interval=${interval}`);
  };

  return (
    <div className={`bg-card border rounded-xl p-6 flex flex-col ${isCurrent ? 'border-accent' : 'border-border'}`}>
      <div className="mb-4">
        <h3 className="text-white text-lg font-bold">{name}</h3>
        <p className="text-muted text-xs mt-1">{description}</p>
      </div>

      <div className="mb-5">
        <span className="text-white text-3xl font-bold">{price}</span>
        {period && <span className="text-muted text-sm">{period}</span>}
      </div>

      <button
        onClick={handleClick}
        disabled={isCurrent || isFree}
        className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all mb-6 disabled:opacity-50 ${
          isCurrent
            ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white'
            : isEnterprise
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:opacity-90'
              : 'border border-border text-muted hover:text-white hover:border-accent/50'
        }`}
      >
        {isCurrent ? 'Current Plan' : isEnterprise ? 'Talk to Sales' : 'Get Started'}
      </button>

      <div>
        <p className="text-white text-sm font-semibold mb-3">What you will get</p>
        <ul className="flex flex-col gap-2">
          {features.map((feature) => (
            <li key={feature} className="flex items-center gap-2 text-muted text-xs">
              <Check size={14} className="text-accent shrink-0" />
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
