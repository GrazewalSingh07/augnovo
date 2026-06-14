import { FolderKanban, MessageSquare, MessagesSquare, Database } from 'lucide-react';
import StatCard from '@/components/ui/StatCard';
import type { DashboardStats } from '@/types/project';

interface ProjectStatsRowProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

function formatValue(value: number | undefined): string {
  if (value === undefined) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

const CARDS = [
  { key: 'totalProjects' as const, label: 'Total Projects', icon: FolderKanban },
  { key: 'totalBots' as const, label: 'Total Chatbots', icon: MessageSquare },
  { key: 'totalConversations' as const, label: 'Total Conversations', icon: MessagesSquare },
  { key: 'totalDocuments' as const, label: 'Token Usage', icon: Database },
];

export default function ProjectStatsRow({ stats, isLoading }: ProjectStatsRowProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {CARDS.map((c) => (
          <div key={c.key} className="rounded-xl border border-border bg-card h-24 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {CARDS.map((card) => (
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
