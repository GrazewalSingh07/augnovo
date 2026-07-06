import StatCard from '@/components/ui/StatCard';
import { formatCount } from '@/utils/formatters';
import type { DashboardStats } from '@/types/project';
import { STATS_CARDS } from '../constants';

interface ProjectStatsRowProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

const formatValue = (value: number | undefined) => value === undefined ? '—' : formatCount(value);

export default function ProjectStatsRow({ stats, isLoading }: ProjectStatsRowProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {STATS_CARDS.map((c) => (
          <div key={c.key} className="rounded-xl border border-border bg-card h-24 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {STATS_CARDS.map((card) => (
        <StatCard
          key={card.key}
          label={card.label}
          value={formatValue(stats?.[card.key])}
          icon={card.icon}
        />
      ))}
    </div>
  );
}
