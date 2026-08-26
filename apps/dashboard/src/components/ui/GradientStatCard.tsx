import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

interface GradientStatCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  gradient: string;
  iconColor?: string;
  href?: string;
}

export default function GradientStatCard({
  label,
  value,
  icon: Icon,
  gradient,
  iconColor = 'text-white',
  href,
}: GradientStatCardProps) {
  const inner = (
    <>
      <div className={`absolute inset-x-0 top-0 h-28 ${gradient}`} />
      <div className="relative z-10 mb-auto pt-2">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${iconColor}`}>
          <Icon size={24} />
        </div>
      </div>
      <div className="relative z-10 mt-6">
        <p className="text-muted text-sm">{label}</p>
        <p className="text-white text-2xl font-bold mt-1">{value}</p>
      </div>
    </>
  );

  const cls = 'relative overflow-hidden rounded-xl border border-border bg-card p-5 flex flex-col justify-end min-h-[190px] transition-colors hover:border-white/20 cursor-pointer';

  if (href) {
    return <Link to={href} className={cls}>{inner}</Link>;
  }

  return <div className={cls}>{inner}</div>;
}
