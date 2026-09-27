import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useProject, useProjectBots, useDeleteBot } from '@/hooks/queries';
import { useProjectTokenUsage } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import ProjectHeader from './components/ProjectHeader';
import ProjectStatsCards from './components/ProjectStatsCards';
import ProjectAnalytics from './components/ProjectAnalytics';
import BotGrid from './components/BotGrid';
import ClientPortalSection from './components/ClientPortalSection';
import CreditAllocationSection from './components/CreditAllocationSection';
// import TeamSection from './components/TeamSection';
import TemplatesModal from '@/components/modals/TemplatesModal';
import Gate from '@/components/Gate';
import { useEntitlements } from '@/hooks/useEntitlements';
import type { Bot } from '@/types/bot';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: project, isLoading: projectLoading } = useProject(id!);
  const { data: bots = [], isLoading: botsLoading } = useProjectBots(id!);
  // Ungated: credits must show on every plan (the analytics API is Pro+ only)
  const { data: tokenUsage } = useProjectTokenUsage(id);
  const [showCreateBot, setShowCreateBot] = useState(false);
  const navigate = useNavigate();
  const deleteBot = useDeleteBot();
  const { toast, confirm } = useToast();
  const { hasQuotaFor, promptUpgrade, entitlements } = useEntitlements();

  const requestCreateBot = () => {
    if (!hasQuotaFor('bots', 1)) return promptUpgrade({ resource: 'bots' });
    setShowCreateBot(true);
  };

  const handleEditBot = (bot: Bot) => {
    navigate(`/bots/${bot._id}`);
  };

  const handleDeleteBot = async (bot: Bot) => {
    if (!(await confirm(`Archive "${bot.name}"? The bot will be disabled and removed from your dashboard. All conversation history, leads, and analytics are preserved.`))) return;
    try {
      await deleteBot.mutateAsync(bot._id);
      toast(`"${bot.name}" archived.`, 'success');
    } catch {
      toast('Failed to archive bot', 'error');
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
        tokenUsage={tokenUsage ? { credits: tokenUsage.month.credits, requests: tokenUsage.month.requests } : undefined}
      />

      {/* Bots section — most important, shown first */}
      <div>
        <div className="flex items-center gap-3 mb-5">
          <h2 className="text-white text-lg font-bold">Bots</h2>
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

      {/* Project Analytics — aggregate across all bots in this project */}
      <Gate feature="analytics" featureLabel="Analytics">
        <ProjectAnalytics projectId={id!} />
      </Gate>

      {/* Client credit allocation — the slice of your monthly credits this
          project (and its portal) runs on */}
      <CreditAllocationSection projectId={id!} monthlyCreditLimit={(project as any).monthlyCreditLimit || 0} />

      {/* Client portal sharing — Business & Enterprise only (the section
          renders its own upgrade lock for other plans) */}
      <ClientPortalSection projectId={id!} />


      {/* Team Members — commented out until feature is ready
      {entitlements?.features?.teamEnabled && (
        <TeamSection projectId={id!} />
      )}
      */}

      <TemplatesModal
        open={showCreateBot}
        onClose={() => setShowCreateBot(false)}
        projectId={id}
      />
    </div>
  );
}
