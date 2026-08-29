import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, FileText, Link2, MessagesSquare, MoreHorizontal } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import { formatTimeAgo, formatCount } from '@/utils/formatters';
import { useClickOutside } from '@/hooks/useClickOutside';
import type { ProjectCardProps } from '../types';
import { MENU_ITEMS } from '../constants';

export default function ProjectCard({ project, onEdit, onDelete }: ProjectCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  const handleMenuAction = (action: string) => {
    setMenuOpen(false);
    if (action === 'edit') onEdit(project);
    if (action === 'delete') onDelete(project);
  };

  // 1 credit ≈ 1000 tokens (matches Plan.limits.creditsPerMonth vs tokensPerMonth ratio).
  const tokens = project.tokenUsage || 0;
  const credits = Math.ceil(tokens / 1000);

  const stats = [
    { icon: MessageSquare, value: formatCount(project.botCount), label: 'Chatbots', color: 'text-accent' },
    { icon: FileText, value: formatCount(project.docCount), label: 'Knowledge', color: 'text-green-400' },
    { icon: Link2, value: formatCount(credits), sublabel: `${formatCount(tokens)} tokens`, label: 'Credits used', color: 'text-muted' },
    { icon: MessagesSquare, value: formatCount(project.conversationCount), label: 'Conversations', color: 'text-muted' },
  ];

  return (
    <div
      onClick={() => navigate(`/projects/${project._id}`)}
      className="bg-card border border-border rounded-xl p-6 cursor-pointer hover:border-accent/30 transition-colors flex flex-col relative"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <Avatar name={project.name} size="lg" />
          <div>
            <h3 className="text-white text-base font-semibold">{project.name}</h3>
            <p className="text-muted text-sm">Client: {project.clientName || project.name}</p>
          </div>
        </div>
        <div className="relative" ref={menuRef}>
          <button
            onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
            className="text-muted hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
          >
            <MoreHorizontal size={18} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-8 z-20 w-44 bg-card border border-border rounded-xl shadow-xl overflow-hidden">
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

      {/* Status */}
      <div className="mb-5">
        <Badge variant={project.status === 'active' ? 'green' : 'gray'}>
          {project.status === 'active' ? 'Active' : 'Inactive'}
        </Badge>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 mb-5">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              <stat.icon size={13} className="text-muted shrink-0" />
              <span className="text-white text-sm font-semibold truncate">{stat.value}</span>
            </div>
            <span className={`text-xs truncate block ${stat.color}`}>{stat.label}</span>
            {stat.sublabel && (
              <div className="text-[10px] text-muted/70 truncate">{stat.sublabel}</div>
            )}
          </div>
        ))}
      </div>

      {/* Divider + Footer */}
      <div className="border-t border-border pt-4 mt-auto">
        <p className="text-muted text-sm">{formatTimeAgo(project.updatedAt)}</p>
      </div>
    </div>
  );
}
