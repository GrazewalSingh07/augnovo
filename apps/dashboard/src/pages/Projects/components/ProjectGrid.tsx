import { FolderKanban } from 'lucide-react';
import ProjectCard from './ProjectCard';
import type { ProjectGridProps } from '../types';

export default function ProjectGrid({ projects, view, isLoading, onEdit, onDelete, onShare }: ProjectGridProps) {
  if (isLoading) {
    return (
      <div className={view === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5' : 'flex flex-col gap-4'}>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={`rounded-2xl border border-white/[0.06] bg-[#1c1b26]/90 animate-pulse ${view === 'grid' ? 'h-44' : 'h-14'}`} />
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

  if (view === 'list') {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#1c1b26]/90 overflow-hidden">
        <div className="hidden md:grid items-center gap-3 px-4 py-2.5 border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-dim
          md:grid-cols-[minmax(0,2.2fr)_5.5rem_repeat(4,minmax(0,1fr))_6rem_2.5rem]">
          <span>Project</span><span>Status</span><span>Chatbots</span><span>Knowledge</span><span>Conversations</span><span>Tokens</span><span>Updated</span><span />
        </div>
        {projects.map((project) => (
          <ProjectCard key={project._id} project={project} view="list" onEdit={onEdit} onDelete={onDelete} onShare={onShare} />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-5">
      {projects.map((project) => (
        <ProjectCard key={project._id} project={project} view="grid" onEdit={onEdit} onDelete={onDelete} onShare={onShare} />
      ))}
    </div>
  );
}
