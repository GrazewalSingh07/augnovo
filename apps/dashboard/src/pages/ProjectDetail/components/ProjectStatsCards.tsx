import { MessageSquare, MessagesSquare, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

interface ProjectStatsCardsProps {
  botCount: number;
  messageCount: number;
  conversationCount: number;
  tokenUsage?: { total: number; requests: number };
}

export default function ProjectStatsCards({ botCount, messageCount, conversationCount, tokenUsage }: ProjectStatsCardsProps) {
  const cards: { label: string; value: string; sub?: string; icon: LucideIcon; gradient: string; iconColor: string }[] = [
    {
      label: 'CHATBOTS',
      value: String(botCount),
      icon: MessageSquare,
      gradient: 'bg-gradient-to-br from-orange-500/30 to-amber-700/20',
      iconColor: 'text-orange-400',
    },
    {
      label: 'Messages',
      value: String(messageCount),
      icon: MessagesSquare,
      gradient: 'bg-gradient-to-br from-emerald-500/30 to-teal-700/20',
      iconColor: 'text-emerald-400',
    },
    {
      label: 'Conversations',
      value: String(conversationCount),
      icon: MessagesSquare,
      gradient: 'bg-gradient-to-br from-purple-500/30 to-indigo-700/20',
      iconColor: 'text-purple-400',
    },
    {
      label: 'Tokens Used',
      value: fmtTokens(tokenUsage?.total || 0),
      sub: `${tokenUsage?.requests || 0} requests this month`,
      icon: Zap,
      gradient: 'bg-gradient-to-br from-orange-500/20 to-red-700/20',
      iconColor: 'text-orange-400',
    },
  ];

  return (
    <div className="grid grid-cols-4 gap-4">
      {cards.map((card) => (
        <div key={card.label} className={`${card.gradient} border border-border rounded-xl p-5 min-h-[120px] flex flex-col justify-end`}>
          <div className={`w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center mb-3 ${card.iconColor}`}>
            <card.icon size={16} />
          </div>
          <p className="text-muted text-xs font-medium uppercase tracking-wider">{card.label}</p>
          <p className="text-white text-xl font-bold mt-1">{card.value}</p>
          {card.sub && <p className="text-muted text-xs mt-0.5">{card.sub}</p>}
        </div>
      ))}
    </div>
  );
}
