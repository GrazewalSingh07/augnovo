import { MessageSquare, FileText, Link2 } from 'lucide-react';
import ProgressBar from '@/components/ui/ProgressBar';
import type { LucideIcon } from 'lucide-react';

interface StatCard {
  label: string;
  value: string;
  icon: LucideIcon;
  gradient: string;
  iconColor: string;
  extra?: { usedPercent: number; renewsIn: string };
}

interface ProjectStatsCardsProps {
  botCount: number;
  docCount: number;
}

export default function ProjectStatsCards({ botCount, docCount }: ProjectStatsCardsProps) {
  const cards: StatCard[] = [
    {
      label: 'CHATBOTS',
      value: String(botCount),
      icon: MessageSquare,
      gradient: 'bg-gradient-to-br from-orange-500/30 to-amber-700/20',
      iconColor: 'text-orange-400',
    },
    {
      label: 'Knowledge Sources',
      value: `${docCount} Files`,
      icon: FileText,
      gradient: 'bg-gradient-to-br from-emerald-500/30 to-teal-700/20',
      iconColor: 'text-emerald-400',
    },
    {
      label: 'Token Usage',
      value: '120K/ 500K',
      icon: Link2,
      gradient: 'bg-gradient-to-br from-purple-500/30 to-indigo-700/20',
      iconColor: 'text-purple-400',
      extra: { usedPercent: 24, renewsIn: '12d' },
    },
  ];

  return (
    <div className="grid grid-cols-3 gap-4">
      {cards.map((card) => (
        <div key={card.label} className={`${card.gradient} border border-border rounded-xl p-5 min-h-[120px] flex flex-col justify-end`}>
          <div className={`w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center mb-3 ${card.iconColor}`}>
            <card.icon size={16} />
          </div>
          <p className="text-muted text-xs font-medium uppercase tracking-wider">{card.label}</p>
          <p className="text-white text-xl font-bold mt-1">{card.value}</p>
          {card.extra && (
            <div className="mt-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-green-400">{card.extra.usedPercent}% Used</span>
                <span className="text-xs text-muted">Renews in {card.extra.renewsIn}</span>
              </div>
              <ProgressBar value={card.extra.usedPercent} max={100} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
