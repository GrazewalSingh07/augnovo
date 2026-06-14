import { useState, useRef, useEffect } from 'react';
import { MoreHorizontal, MessageSquare, FolderOpen, FileCode, Pencil, Trash2 } from 'lucide-react';
import type { Bot } from '@/types/bot';
import type { LucideIcon } from 'lucide-react';

const BOT_ICONS: LucideIcon[] = [MessageSquare, FolderOpen, FileCode];

interface BotCardProps {
  bot: Bot;
  projectId: string;
  index: number;
  onSelect: (bot: Bot) => void;
  onEdit: (bot: Bot) => void;
  onDelete: (bot: Bot) => void;
}

function formatTimeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

const MENU_ITEMS = [
  { id: 'edit', label: 'Edit Bot', icon: Pencil },
  { id: 'delete', label: 'Delete Bot', icon: Trash2, danger: true },
] as const;

export default function BotCard({ bot, projectId, index, onSelect, onEdit, onDelete }: BotCardProps) {
  const Icon = BOT_ICONS[index % BOT_ICONS.length];
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    if (menuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const handleMenuAction = (action: string) => {
    setMenuOpen(false);
    if (action === 'edit') onEdit(bot);
    if (action === 'delete') onDelete(bot);
  };

  return (
    <div
      onClick={() => onSelect(bot)}
      className="bg-card border border-border rounded-xl p-5 cursor-pointer hover:border-accent/30 transition-colors relative"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="w-10 h-10 rounded-lg bg-accent/15 flex items-center justify-center">
          <Icon size={18} className="text-accent" />
        </div>
        <div className="relative" ref={menuRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
            className="text-muted hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5"
          >
            <MoreHorizontal size={16} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-20 w-40 bg-card border border-border rounded-xl shadow-xl overflow-hidden">
              {MENU_ITEMS.map((item) => (
                <button
                  key={item.id}
                  onClick={(e) => { e.stopPropagation(); handleMenuAction(item.id); }}
                  className={`flex items-center gap-2.5 w-full px-4 py-2.5 text-sm transition-colors ${
                    item.danger
                      ? 'text-red-400 hover:bg-red-500/10'
                      : 'text-muted hover:text-white hover:bg-white/5'
                  }`}
                >
                  <item.icon size={14} />
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info */}
      <h3 className="text-white text-sm font-semibold mb-1">{bot.name}</h3>
      <p className="text-muted text-xs leading-relaxed mb-4 line-clamp-2">
        {bot.description || 'No description provided.'}
      </p>

      {/* Meta */}
      <div className="flex flex-col gap-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-muted">Allowed Domain</span>
          <span className="text-white">{bot.allowedDomains?.[0]?.domain || '—'}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted">Last Trained</span>
          <span className="text-white">{formatTimeAgo(bot.updatedAt)}</span>
        </div>
      </div>
    </div>
  );
}
