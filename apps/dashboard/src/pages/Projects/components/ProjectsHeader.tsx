import { Plus } from 'lucide-react';
import Button from '@/components/ui/Button';
import type { ProjectsHeaderProps } from '../types';

export default function ProjectsHeader({ onNewProject }: ProjectsHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl xl:text-3xl font-bold text-white">Projects</h1>
        <p className="text-muted mt-1 text-sm xl:text-base">Manage all your chatbot projects in one place.</p>
      </div>
      <Button onClick={onNewProject} className="shrink-0 whitespace-nowrap w-full sm:w-auto">
        <Plus size={16} />
        New Project
      </Button>
    </div>
  );
}
