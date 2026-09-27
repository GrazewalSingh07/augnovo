import GradientStatCard from '@/components/ui/GradientStatCard';
import { formatCount } from '@/utils/formatters';
import type { StatsGridProps } from '../types';
import { STAT_CARDS } from '../constants';

const formatValue = (value: number | undefined) => value === undefined ? '—' : formatCount(value);

export default function StatsGrid({ stats, isLoading }: StatsGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 xl:gap-5">
        {STAT_CARDS.map((card) => (
          <div key={card.key} className="rounded-xl border border-border bg-card min-h-[136px] xl:min-h-[190px] animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 xl:gap-5">
      {STAT_CARDS.map((card) => (
        <GradientStatCard
          key={card.key}
          label={card.label}
          value={formatValue(stats?.[card.key])}
          icon={card.icon}
          gradient={card.gradient}
          iconColor={card.iconColor}
          href={card.href}
        />
      ))}
    </div>
  );
}
