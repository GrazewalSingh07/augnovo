import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjects, useDashboardStats, useDeleteProject } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import useProjectsFilter from './hooks/useProjectsFilter';
import ProjectsHeader from './components/ProjectsHeader';
import ProjectStatsRow from './components/ProjectStatsRow';
import ProjectFilters from './components/ProjectFilters';
import ProjectGrid from './components/ProjectGrid';
import CreateProjectModal from '@/pages/Dashboard/components/CreateProjectModal';
import DeleteProjectModal from '@/components/modals/DeleteProjectModal';
import ShareProjectModal from '@/components/modals/ShareProjectModal';
import { useEntitlements } from '@/hooks/useEntitlements';
import type { Project } from '@/types/project';

export default function Projects() {
  const { data: projects = [], isLoading } = useProjects();
  const { data: stats, isLoading: statsLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [pendingShare, setPendingShare] = useState<Project | null>(null);
  const navigate = useNavigate();
  const deleteProject = useDeleteProject();
  const { toast } = useToast();
  const { hasQuotaFor, promptUpgrade, can } = useEntitlements();

  const requestCreateProject = () => {
    if (!hasQuotaFor('projects', 1)) return promptUpgrade({ resource: 'projects' });
    setShowCreateProject(true);
  };

  const { search, setSearch, status, setStatus, sort, setSort, view, setView, filtered } = useProjectsFilter(projects);

  const handleEdit = (project: Project) => {
    navigate(`/projects/${project._id}`);
  };

  const handleDelete = (project: Project) => {
    setPendingDelete(project);
  };

  const handleShare = (project: Project) => {
    // The invite endpoint is clientPortal-gated server-side — surface the
    // upgrade prompt here instead of letting the request 402.
    if (!can('clientPortal')) return promptUpgrade({ feature: 'clientPortal' });
    setPendingShare(project);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await deleteProject.mutateAsync(pendingDelete._id);
    toast(`"${pendingDelete.name}" has been deleted.`, 'success');
    setPendingDelete(null);
  };

  return (
    <div className="px-4 md:px-7 py-4 md:py-5 flex flex-col gap-6 md:gap-8">
      <ProjectsHeader onNewProject={requestCreateProject} />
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
        onShare={handleShare}
      />

      <CreateProjectModal
        open={showCreateProject}
        onClose={() => setShowCreateProject(false)}
      />

      <DeleteProjectModal
        open={!!pendingDelete}
        projectId={pendingDelete?._id || null}
        projectName={pendingDelete?.name}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />

      {pendingShare && (
        <ShareProjectModal
          projectId={pendingShare._id}
          projectName={pendingShare.name}
          onClose={() => setPendingShare(null)}
        />
      )}
    </div>
  );
}
