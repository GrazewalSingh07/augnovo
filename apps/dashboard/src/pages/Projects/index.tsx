import { useState, useMemo } from 'react';
import { useProjects, useDashboardStats } from '@/hooks/queries';
import ProjectsHeader from './components/ProjectsHeader';
import ProjectStatsRow from './components/ProjectStatsRow';
import ProjectFilters from './components/ProjectFilters';
import ProjectGrid from './components/ProjectGrid';
import CreateProjectModal from '@/pages/Dashboard/components/CreateProjectModal';

export default function Projects() {
  const { data: projects = [], isLoading } = useProjects();
  const { data: stats, isLoading: statsLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('updatedAt');
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const filtered = useMemo(() => {
    let result = [...projects];

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.clientName?.toLowerCase().includes(q)
      );
    }

    if (status) {
      result = result.filter((p) => p.status === status);
    }

    result.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'createdAt') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return result;
  }, [projects, search, status, sort]);

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col gap-8">
      <ProjectsHeader onNewProject={() => setShowCreateProject(true)} />
      <ProjectStatsRow stats={stats} isLoading={statsLoading} />
      <ProjectFilters
        search={search}
        onSearchChange={setSearch}
        status={status}
        onStatusChange={setStatus}
        sort={sort}
        onSortChange={setSort}
        view={view}
        onViewChange={setView}
      />
      <ProjectGrid projects={filtered} view={view} isLoading={isLoading} />

      <CreateProjectModal
        open={showCreateProject}
        onClose={() => setShowCreateProject(false)}
      />
    </div>
  );
}
