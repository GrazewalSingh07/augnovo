import { FolderKanban } from 'lucide-react';
import ProjectCard from './ProjectCard';
import type { ProjectGridProps } from '../types';

export default function ProjectGrid({ projects, view, isLoading, onEdit, onDelete, onShare }: ProjectGridProps) {
  if (isLoading) {
    return (
      <div className={view === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5' : 'flex flex-col gap-4'}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-border bg-card h-48 animate-pulse" />
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="text-center py-16 border border-dashed border-border rounded-2xl">
        <FolderKanban size={24} className="mx-auto text-dim mb-3" />
        <p className="text-white text-sm font-medium">No projects yet</p>
        <p className="text-muted text-xs mt-1">A project groups a client's bots, knowledge and portal. Create your first one to get started.</p>
      </div>
    );
  }

  return (
    <div className={view === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5' : 'flex flex-col gap-4'}>
      {projects.map((project) => (
        <ProjectCard key={project._id} project={project} onEdit={onEdit} onDelete={onDelete} onShare={onShare} />
      ))}
    </div>
  );
}
