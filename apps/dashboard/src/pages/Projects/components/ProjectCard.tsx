import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, FileText, Link2, MessagesSquare, MoreHorizontal } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import { formatTimeAgo, formatCount } from '@/utils/formatters';
import { useClickOutside } from '@/hooks/useClickOutside';
import type { ProjectCardProps } from '../types';
import { MENU_ITEMS } from '../constants';

export default function ProjectCard({ project, onEdit, onDelete, onShare }: ProjectCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  const handleMenuAction = (action: string) => {
    setMenuOpen(false);
    if (action === 'edit') onEdit(project);
    if (action === 'share') onShare(project);
    if (action === 'delete') onDelete(project);
  };

  const tokens = project.tokenUsage || 0;

  const stats = [
    { icon: MessageSquare, value: formatCount(project.botCount), label: 'Chatbots', color: 'text-accent' },
    { icon: FileText, value: formatCount(project.docCount), label: 'Knowledge', color: 'text-green-400' },
    { icon: Link2, value: formatCount(tokens), label: 'Tokens used', color: 'text-muted' },
    { icon: MessagesSquare, value: formatCount(project.conversationCount), label: 'Conversations', color: 'text-muted' },
  ];

  return (
    <div
      onClick={() => navigate(`/projects/${project._id}`)}
      className="group relative overflow-hidden rounded-2xl p-6 cursor-pointer flex flex-col transition-all
        border border-[#7B6FFF]/25 bg-gradient-to-br from-[#635EF2]/[0.14] via-[#2A2A2A]/80 to-[#221574]/[0.28]
        backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_40px_-18px_rgba(99,94,242,0.55)]
        hover:border-[#7B6FFF]/60 hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_-20px_rgba(99,94,242,0.7)]"
    >
      {/* Header */}
      <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#7B6FFF]/25 blur-3xl group-hover:bg-[#7B6FFF]/35 transition-colors" />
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
