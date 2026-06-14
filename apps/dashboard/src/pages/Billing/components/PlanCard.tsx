import { Check } from 'lucide-react';

interface PlanCardProps {
  name: string;
  description: string;
  price: string;
  period: string;
  isCurrent: boolean;
  features: readonly string[];
}

export default function PlanCard({ name, description, price, period, isCurrent, features }: PlanCardProps) {
  return (
    <div className={`bg-card border rounded-xl p-6 flex flex-col ${isCurrent ? 'border-accent' : 'border-border'}`}>
      {/* Header */}
      <div className="mb-4">
        <h3 className="text-white text-lg font-bold">{name}</h3>
        <p className="text-muted text-xs mt-1">{description}</p>
      </div>

      {/* Price */}
      <div className="mb-5">
        <span className="text-white text-3xl font-bold">{price}</span>
        {period && <span className="text-muted text-sm">{period}</span>}
      </div>

      {/* CTA */}
      <button
        className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all mb-6 ${
          isCurrent
            ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white'
            : 'border border-border text-muted hover:text-white hover:border-accent/50'
        }`}
      >
        {isCurrent ? 'Current Plan' : 'Get Started'}
      </button>

      {/* Features */}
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
