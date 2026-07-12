import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useProject, useProjectBots, useDeleteBot } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';
import ProjectHeader from './components/ProjectHeader';
import ProjectStatsCards from './components/ProjectStatsCards';
import ProjectAnalytics from './components/ProjectAnalytics';
import BotGrid from './components/BotGrid';
import ClientPortalSection from './components/ClientPortalSection';
import CustomDomainSection from './components/CustomDomainSection';
import TeamSection from './components/TeamSection';
import TemplatesModal from '@/components/modals/TemplatesModal';
import Gate from '@/components/Gate';
import { useEntitlements } from '@/hooks/useEntitlements';
import type { Bot } from '@/types/bot';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: project, isLoading: projectLoading } = useProject(id!);
  const { data: bots = [], isLoading: botsLoading } = useProjectBots(id!);
  const { data: tokenUsage } = useQuery({
    queryKey: ['project-token-usage', id],
    queryFn: () => api.get(`/projects/${id}/token-usage`).then(r => r.data),
    enabled: !!id,
  });
  const [showCreateBot, setShowCreateBot] = useState(false);
  const navigate = useNavigate();
  const deleteBot = useDeleteBot();
  const { toast, confirm } = useToast();
  const { hasQuotaFor, promptUpgrade, can } = useEntitlements();

  const requestCreateBot = () => {
    if (!hasQuotaFor('bots', 1)) return promptUpgrade({ resource: 'bots' });
    setShowCreateBot(true);
  };

  const handleEditBot = (bot: Bot) => {
    navigate(`/bots/${bot._id}`);
  };

  const handleDeleteBot = async (bot: Bot) => {
    if (!(await confirm(`Are you sure you want to delete "${bot.name}"? This action cannot be undone.`))) return;
    try {
      await deleteBot.mutateAsync(bot._id);
      toast(`"${bot.name}" has been deleted.`, 'success');
    } catch {
      toast('Failed to delete bot', 'error');
    }
  };

  if (projectLoading) {
    return (
      <div className="px-4 md:px-7 py-4 md:py-5">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="px-4 md:px-7 py-4 md:py-5 text-center">
        <p className="text-muted">Project not found.</p>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-7 py-4 md:py-5 flex flex-col gap-6 md:gap-8">
      <ProjectHeader
        project={project}
        onCreateBot={requestCreateBot}
      />

      <ProjectStatsCards
        botCount={bots.length}
        messageCount={project.messageCount || 0}
        conversationCount={project.conversationCount || 0}
        tokenUsage={tokenUsage?.month}
      />

      {/* Analytics — gated */}
      <Gate feature="analytics" featureLabel="Analytics">
        <ProjectAnalytics projectId={id!} />
      </Gate>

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
          onCreateBot={requestCreateBot}
          onSelectBot={(bot) => navigate(`/bots/${bot._id}`)}
          onEditBot={handleEditBot}
          onDeleteBot={handleDeleteBot}
        />
      </div>

      {/* Team Members — gated */}
      <Gate feature="teamEnabled" featureLabel="Team collaboration">
        <TeamSection projectId={id!} />
      </Gate>

      {/* Client Portal — gated */}
      <Gate feature="clientPortal" featureLabel="Client portal">
        <ClientPortalSection projectId={id!} />
      </Gate>

      {/* Custom Domain — gated */}
      <Gate feature="customDomain" featureLabel="Custom domain">
        <CustomDomainSection project={project} />
      </Gate>

      <TemplatesModal
        open={showCreateBot}
        onClose={() => setShowCreateBot(false)}
        projectId={id}
      />
    </div>
  );
}
