import { useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useDashboardStats } from '@/hooks/queries';
import WelcomeSection from './components/WelcomeSection';
import StatsGrid from './components/StatsGrid';
import CreateProjectModal from './components/CreateProjectModal';
import CreateBotModal from '@/components/modals/CreateBotModal';
import TemplatesModal from '@/components/modals/TemplatesModal';

export default function Dashboard() {
  const user = useAuthStore((s) => s.user);
  const { data: stats, isLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [showCreateBot, setShowCreateBot] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);

  return (
    <div className="px-7 py-5">
      <WelcomeSection
        userName={user?.name || 'User'}
        onNewProject={() => setShowCreateProject(true)}
        onCreateChatbot={() => setShowCreateBot(true)}
        onUseTemplate={() => setShowTemplates(true)}
      />

      <div className="mt-10">
        <StatsGrid stats={stats} isLoading={isLoading} />
      </div>

      <CreateProjectModal
        open={showCreateProject}
        onClose={() => setShowCreateProject(false)}
      />

      <CreateBotModal
        open={showCreateBot}
        onClose={() => setShowCreateBot(false)}
      />

      <TemplatesModal
        open={showTemplates}
        onClose={() => setShowTemplates(false)}
      />
    </div>
  );
}
