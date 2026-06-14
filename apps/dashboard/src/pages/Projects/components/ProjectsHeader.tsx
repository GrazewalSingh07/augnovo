import { Plus } from 'lucide-react';
import Button from '@/components/ui/Button';

interface ProjectsHeaderProps {
  onNewProject: () => void;
}

export default function ProjectsHeader({ onNewProject }: ProjectsHeaderProps) {
  return (
    <div className="flex items-start justify-between">
      <div>
        <h1 className="text-3xl font-bold text-white">Projects</h1>
        <p className="text-muted mt-1">Manage all your chatbot projects in one place.</p>
      </div>
      <Button onClick={onNewProject}>
        <Plus size={16} />
        New Project
      </Button>
    </div>
  );
}
