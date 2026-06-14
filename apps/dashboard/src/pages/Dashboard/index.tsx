import { useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useDashboardStats } from '@/hooks/queries';
import WelcomeSection from './components/WelcomeSection';
import StatsGrid from './components/StatsGrid';
import CreateProjectModal from './components/CreateProjectModal';
import CreateBotModal from '@/components/modals/CreateBotModal';

export default function Dashboard() {
  const user = useAuthStore((s) => s.user);
  const { data: stats, isLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [showCreateBot, setShowCreateBot] = useState(false);

  return (
    <div className="p-8 max-w-[1200px] mx-auto">
      <WelcomeSection
        userName={user?.name || 'User'}
        onNewProject={() => setShowCreateProject(true)}
        onCreateChatbot={() => setShowCreateBot(true)}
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
    </div>
  );
}
