import { ArrowLeft, MoreHorizontal, Bot } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import type { Project } from '@/types/project';

interface ProjectHeaderProps {
  project: Project;
  onCreateBot: () => void;
}

function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function ProjectHeader({ project, onCreateBot }: ProjectHeaderProps) {
  const navigate = useNavigate();

  return (
    <div>
      <button onClick={() => navigate('/projects')} className="text-muted hover:text-white mb-3 transition-colors">
        <ArrowLeft size={18} />
      </button>

      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={project.name} size="lg" />
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white">{project.name}</h1>
              <Badge variant={project.status === 'active' ? 'green' : 'gray'}>
                {project.status === 'active' ? 'Active' : 'Inactive'}
              </Badge>
              <button className="text-muted hover:text-white transition-colors">
                <MoreHorizontal size={18} />
              </button>
            </div>
            <p className="text-muted text-sm mt-1">
              Manage chatbots, knowledge sources, and deployment settings for this project.
            </p>
            <div className="mt-2">
              <span className="text-dim text-xs border border-border rounded-md px-2 py-0.5">
                Created on {formatDate(project.createdAt)}
              </span>
            </div>
          </div>
        </div>

        <Button onClick={onCreateBot}>
          <Bot size={14} />
          create chatbot
        </Button>
      </div>
    </div>
  );
}
