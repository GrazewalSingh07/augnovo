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
      <div className={`absolute inset-x-0 top-0 h-20 xl:h-28 ${gradient} opacity-90`} />
      {/* glass: frosted layer + top highlight + soft inner glow */}
      <div className="absolute inset-0 bg-white/[0.03] backdrop-blur-md" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
      <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10 blur-3xl" />
      <div className="relative z-10 mb-auto pt-1 xl:pt-2">
        <div className={`w-9 h-9 xl:w-10 xl:h-10 rounded-lg flex items-center justify-center ${iconColor}`}>
          <Icon size={22} />
        </div>
      </div>
      <div className="relative z-10 mt-4 xl:mt-6">
        <p className="text-muted text-xs xl:text-sm">{label}</p>
        <p className="text-white text-xl xl:text-2xl font-bold mt-0.5 xl:mt-1 tabular-nums">{value}</p>
      </div>
    </>
  );

  const cls = 'group relative overflow-hidden rounded-2xl border border-white/10 bg-card p-4 xl:p-5 flex flex-col justify-end min-h-[136px] xl:min-h-[190px] transition-all hover:border-white/25 hover:-translate-y-0.5 hover:shadow-[0_20px_50px_-20px_rgba(123,111,255,0.45)] cursor-pointer';

  if (href) {
    return <Link to={href} className={cls}>{inner}</Link>;
  }

  return <div className={cls}>{inner}</div>;
}
