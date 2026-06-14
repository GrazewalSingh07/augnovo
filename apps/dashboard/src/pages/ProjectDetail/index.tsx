import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useProject, useProjectBots } from '@/hooks/queries';
import ProjectHeader from './components/ProjectHeader';
import ProjectStatsCards from './components/ProjectStatsCards';
import BotGrid from './components/BotGrid';
import CreateBotModal from '@/components/modals/CreateBotModal';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: project, isLoading: projectLoading } = useProject(id!);
  const { data: bots = [], isLoading: botsLoading } = useProjectBots(id!);
  const [showCreateBot, setShowCreateBot] = useState(false);
  const navigate = useNavigate();

  if (projectLoading) {
    return (
      <div className="p-8 max-w-[1200px] mx-auto">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="p-8 max-w-[1200px] mx-auto text-center py-20">
        <p className="text-muted">Project not found.</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col gap-8">
      <ProjectHeader
        project={project}
        onCreateBot={() => setShowCreateBot(true)}
      />

      <ProjectStatsCards
        botCount={bots.length}
        docCount={project.docCount || 0}
      />

      {/* Bots section */}
      <div>
        <div className="flex items-center gap-3 mb-5">
          <h2 className="text-white text-lg font-bold">Bots</h2>
          <div className="w-8 h-0.5 bg-accent rounded-full" />
        </div>

        <BotGrid
          bots={bots}
          projectId={id!}
          isLoading={botsLoading}
          onCreateBot={() => setShowCreateBot(true)}
          onSelectBot={(bot) => navigate(`/bots/${bot._id}`)}
        />
      </div>

      <CreateBotModal
        open={showCreateBot}
        onClose={() => setShowCreateBot(false)}
        projectId={id}
      />
    </div>
  );
}
