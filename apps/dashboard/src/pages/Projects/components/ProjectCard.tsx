import { useNavigate } from 'react-router-dom';
import { MessageSquare, FileText, Link2, MessagesSquare, MoreHorizontal } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import type { Project } from '@/types/project';

interface ProjectCardProps {
  project: Project;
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

export default function ProjectCard({ project }: ProjectCardProps) {
  const navigate = useNavigate();

  const stats = [
    { icon: MessageSquare, value: formatCount(project.botCount), label: 'Chatbots', color: 'text-accent' },
    { icon: FileText, value: formatCount(project.docCount), label: 'Knowledge', color: 'text-green-400' },
    { icon: Link2, value: '0', label: 'Tokens', color: 'text-muted' },
    { icon: MessagesSquare, value: formatCount(project.conversationCount), label: 'Conversations', color: 'text-muted' },
  ];

  return (
    <div
      onClick={() => navigate(`/projects/${project._id}`)}
      className="bg-card border border-border rounded-xl p-6 cursor-pointer hover:border-accent/30 transition-colors flex flex-col"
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
        <button
          onClick={(e) => e.stopPropagation()}
          className="text-muted hover:text-white p-1 rounded transition-colors"
        >
          <MoreHorizontal size={18} />
        </button>
      </div>

      {/* Status */}
      <div className="mb-5">
        <Badge variant={project.status === 'active' ? 'green' : 'gray'}>
          {project.status === 'active' ? 'Active' : 'Inactive'}
        </Badge>
      </div>

      {/* Stats — 4 column grid */}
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
