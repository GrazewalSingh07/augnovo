import { Plus } from 'lucide-react';
import BotCard from './BotCard';
import type { Bot } from '@/types/bot';

interface BotGridProps {
  bots: Bot[];
  projectId: string;
  isLoading: boolean;
  onCreateBot: () => void;
  onSelectBot: (bot: Bot) => void;
  onEditBot: (bot: Bot) => void;
  onDeleteBot: (bot: Bot) => void;
}

export default function BotGrid({ bots, projectId, isLoading, onCreateBot, onSelectBot, onEditBot, onDeleteBot }: BotGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card h-48 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {bots.map((bot, i) => (
        <BotCard key={bot._id} bot={bot} projectId={projectId} index={i} onSelect={onSelectBot} onEdit={onEditBot} onDelete={onDeleteBot} />
      ))}

      <button
        onClick={onCreateBot}
        className="border border-dashed border-border rounded-xl p-5 flex flex-col items-center justify-center gap-3 text-muted hover:text-white hover:border-accent/30 transition-colors min-h-[180px]"
      >
        <div className="w-10 h-10 rounded-lg border border-border flex items-center justify-center">
          <Plus size={18} />
        </div>
        <div className="text-center">
          <p className="text-sm font-medium">Deploy a new bot</p>
          <p className="text-xs text-dim mt-0.5">Create a bot from scratch</p>
        </div>
      </button>
    </div>
  );
}
