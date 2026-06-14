import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjects, useDashboardStats, useDeleteProject } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import ProjectsHeader from './components/ProjectsHeader';
import ProjectStatsRow from './components/ProjectStatsRow';
import ProjectFilters from './components/ProjectFilters';
import ProjectGrid from './components/ProjectGrid';
import CreateProjectModal from '@/pages/Dashboard/components/CreateProjectModal';
import type { Project } from '@/types/project';

export default function Projects() {
  const { data: projects = [], isLoading } = useProjects();
  const { data: stats, isLoading: statsLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);
  const navigate = useNavigate();
  const deleteProject = useDeleteProject();
  const { toast, confirm } = useToast();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('updatedAt');
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const handleEdit = (project: Project) => {
    navigate(`/projects/${project._id}`);
  };

  const handleDelete = async (project: Project) => {
    if (!(await confirm(`Are you sure you want to delete "${project.name}"? All bots and documents in this project will also be deleted.`))) return;
    await deleteProject.mutateAsync(project._id);
    toast(`"${project.name}" has been deleted.`, 'success');
  };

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
    <div className="px-7 py-5 flex flex-col gap-8">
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
      <ProjectGrid
        projects={filtered}
        view={view}
        isLoading={isLoading}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />

      <CreateProjectModal
        open={showCreateProject}
        onClose={() => setShowCreateProject(false)}
      />
    </div>
  );
}
