import type { Project } from '@/types/project';

export interface ProjectsHeaderProps {
  onNewProject: () => void;
}

export interface ProjectFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  status: string;
  onStatusChange: (value: string) => void;
  sort: string;
  onSortChange: (value: string) => void;
  view: 'grid' | 'list';
  onViewChange: (view: 'grid' | 'list') => void;
}

export interface ProjectGridProps {
  projects: Project[];
  view: 'grid' | 'list';
  isLoading: boolean;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onShare: (project: Project) => void;
}

export interface ProjectCardProps {
  project: Project;
  /** 'grid' renders a tile, 'list' a compact single row */
  view?: 'grid' | 'list';
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onShare: (project: Project) => void;
}
