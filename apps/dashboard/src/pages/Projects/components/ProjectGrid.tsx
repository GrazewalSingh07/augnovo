import ProjectCard from './ProjectCard';
import type { Project } from '@/types/project';

interface ProjectGridProps {
  projects: Project[];
  view: 'grid' | 'list';
  isLoading: boolean;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
}

export default function ProjectGrid({ projects, view, isLoading, onEdit, onDelete }: ProjectGridProps) {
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
      <div className="text-center py-16">
        <p className="text-muted text-sm">No projects found. Create your first project to get started.</p>
      </div>
    );
  }

  return (
    <div className={view === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5' : 'flex flex-col gap-4'}>
      {projects.map((project) => (
        <ProjectCard key={project._id} project={project} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </div>
  );
}
