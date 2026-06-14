import { FolderKanban, MessageSquare, MessagesSquare, Database } from 'lucide-react';
import GradientStatCard from '@/components/ui/GradientStatCard';
import type { DashboardStats } from '@/types/project';

interface StatsGridProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

const STAT_CARDS = [
  {
    key: 'totalProjects' as const,
    label: 'Active Projects',
    icon: FolderKanban,
    gradient: 'bg-gradient-to-br from-blue-600 to-purple-700',
    iconColor: 'text-blue-300',
  },
  {
    key: 'totalBots' as const,
    label: 'Active Chatbots',
    icon: MessageSquare,
    gradient: 'bg-gradient-to-br from-orange-500 to-amber-600',
    iconColor: 'text-orange-300',
  },
  {
    key: 'totalConversations' as const,
    label: 'Conversations',
    icon: MessagesSquare,
    gradient: 'bg-gradient-to-br from-purple-600 to-pink-600',
    iconColor: 'text-purple-300',
  },
  {
    key: 'totalDocuments' as const,
    label: 'Documents',
    icon: Database,
    gradient: 'bg-gradient-to-br from-teal-500 to-emerald-600',
    iconColor: 'text-teal-300',
  },
];

function formatValue(value: number | undefined): string {
  if (value === undefined) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export default function StatsGrid({ stats, isLoading }: StatsGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {STAT_CARDS.map((card) => (
          <div key={card.key} className="rounded-xl border border-border bg-card min-h-[190px] animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {STAT_CARDS.map((card) => (
        <GradientStatCard
          key={card.key}
          label={card.label}
          value={formatValue(stats?.[card.key])}
          icon={card.icon}
          gradient={card.gradient}
          iconColor={card.iconColor}
        />
      ))}
    </div>
  );
}
