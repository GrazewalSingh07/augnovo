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

  return (
    <div
      onClick={() => navigate(`/projects/${project._id}`)}
      className="bg-card border border-border rounded-xl p-5 cursor-pointer hover:border-accent/30 transition-colors"
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <Avatar name={project.name} size="sm" />
          <div>
            <h3 className="text-white text-sm font-semibold">{project.name}</h3>
            <p className="text-muted text-xs">Client: {project.clientName || project.name}</p>
          </div>
        </div>
        <button
          onClick={(e) => e.stopPropagation()}
          className="text-muted hover:text-white p-1 rounded transition-colors"
        >
          <MoreHorizontal size={16} />
        </button>
      </div>

      {/* Status */}
      <div className="mb-4">
        <Badge variant={project.status === 'active' ? 'green' : 'gray'}>
          {project.status === 'active' ? 'Active' : 'Inactive'}
        </Badge>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-5 text-xs text-muted mb-3">
        <span className="flex items-center gap-1.5">
          <MessageSquare size={12} />
          <span className="text-white font-medium">{formatCount(project.botCount)}</span>
          <span className="text-accent">Chatbots</span>
        </span>
        <span className="flex items-center gap-1.5">
          <FileText size={12} />
          <span className="text-white font-medium">{formatCount(project.docCount)}</span>
          <span className="text-green-400">Knowledge</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Link2 size={12} />
          <span className="text-white font-medium">0</span>
          Tokens
        </span>
        <span className="flex items-center gap-1.5">
          <MessagesSquare size={12} />
          <span className="text-white font-medium">{formatCount(project.conversationCount)}</span>
          Conversations
        </span>
      </div>

      {/* Footer */}
      <p className="text-dim text-xs">{formatTimeAgo(project.updatedAt)}</p>
    </div>
  );
}
