import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, FileText, Link2, MessagesSquare, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import type { Project } from '@/types/project';

interface ProjectCardProps {
  project: Project;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
}

function formatTimeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Updated yesterday';
  return `Updated ${days} days ago`;
}

function formatCount(n: number | undefined): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

const MENU_ITEMS = [
  { id: 'edit', label: 'Edit Project', icon: Pencil },
  { id: 'delete', label: 'Delete Project', icon: Trash2, danger: true },
] as const;

export default function ProjectCard({ project, onEdit, onDelete }: ProjectCardProps) {
  const navigate = useNavigate();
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
    if (action === 'edit') onEdit(project);
    if (action === 'delete') onDelete(project);
  };

  const stats = [
    { icon: MessageSquare, value: formatCount(project.botCount), label: 'Chatbots', color: 'text-accent' },
    { icon: FileText, value: formatCount(project.docCount), label: 'Knowledge', color: 'text-green-400' },
    { icon: Link2, value: '0', label: 'Tokens', color: 'text-muted' },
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
      <div className="grid grid-cols-4 gap-3 mb-5">
        {stats.map((stat) => (
          <div key={stat.label}>
            <div className="flex items-center gap-1.5 mb-1">
              <stat.icon size={14} className="text-muted" />
              <span className="text-white text-base font-semibold">{stat.value}</span>
            </div>
            <span className={`text-xs ${stat.color}`}>{stat.label}</span>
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
