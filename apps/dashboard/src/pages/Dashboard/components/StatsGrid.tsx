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
    gradient: 'bg-gradient-to-b from-[#2a3a6e]/80 via-[#1e2a55]/40 to-transparent',
    iconColor: 'text-blue-400',
  },
  {
    key: 'totalBots' as const,
    label: 'Active Chatbots',
    icon: MessageSquare,
    gradient: 'bg-gradient-to-b from-[#6b4420]/80 via-[#4a2e15]/40 to-transparent',
    iconColor: 'text-orange-400',
  },
  {
    key: 'totalConversations' as const,
    label: 'Conversations',
    icon: MessagesSquare,
    gradient: 'bg-gradient-to-b from-[#3a2560]/80 via-[#2a1a45]/40 to-transparent',
    iconColor: 'text-purple-400',
  },
  {
    key: 'totalDocuments' as const,
    label: 'Conversations',
    icon: Database,
    gradient: 'bg-gradient-to-b from-[#1a4a40]/80 via-[#153530]/40 to-transparent',
    iconColor: 'text-teal-400',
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
