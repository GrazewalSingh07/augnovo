import { Shield, FileText, MessageSquare, Settings } from 'lucide-react';
import ProgressBar from '@/components/ui/ProgressBar';
import type { Bot } from '@/types/bot';

interface OverviewTabProps {
  bot: Bot;
  docCount: number;
  messageCount: number;
}

interface StatCardData {
  label: string;
  icon: React.ElementType;
  value: string;
  sub?: string;
  progress?: { value: number; max: number; label: string };
}

export default function OverviewTab({ bot, docCount, messageCount }: OverviewTabProps) {
  const cards: StatCardData[] = [
    {
      label: 'Status',
      icon: Shield,
      value: bot.isActive ? 'Active' : 'Inactive',
      sub: bot.isActive ? 'Routing 100% of live traffic.' : 'Bot is currently disabled.',
    },
    {
      label: 'Knowledge Sources',
      icon: FileText,
      value: `${docCount}`,
      sub: 'Files',
      progress: { value: 75, max: 100, label: '75% capacity utilized' },
    },
    {
      label: 'Messages',
      icon: MessageSquare,
      value: messageCount.toLocaleString(),
    },
    {
      label: 'Token Usage',
      icon: Settings,
      value: '120K',
      sub: 'Tokens',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div key={card.label} className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-muted text-xs font-medium">{card.label}</span>
            <card.icon size={16} className="text-accent" />
          </div>

          <div className="flex items-baseline gap-1.5">
            {card.label === 'Status' && (
              <span className={`w-2.5 h-2.5 rounded-full inline-block mr-1 ${bot.isActive ? 'bg-green-400' : 'bg-red-400'}`} />
            )}
            <span className="text-white text-2xl font-bold">{card.value}</span>
            {card.sub && card.label !== 'Status' && (
              <span className="text-muted text-sm">{card.sub}</span>
            )}
          </div>

          {card.label === 'Status' && card.sub && (
            <p className="text-muted text-xs mt-1">{card.sub}</p>
          )}

          {card.progress && (
            <div className="mt-3">
              <ProgressBar value={card.progress.value} max={card.progress.max} />
              <p className="text-muted text-xs mt-1.5">{card.progress.label}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
