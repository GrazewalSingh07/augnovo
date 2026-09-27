import { useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useDashboardStats } from '@/hooks/queries';
import WelcomeSection from './components/WelcomeSection';
import StatsGrid from './components/StatsGrid';
import CreateProjectModal from './components/CreateProjectModal';
import OfferBanner from '@/components/OfferBanner';

export default function Dashboard() {
  const user = useAuthStore((s) => s.user);
  const { data: stats, isLoading } = useDashboardStats();
  const [showCreateProject, setShowCreateProject] = useState(false);

  return (
    <div className="px-4 md:px-7 py-4 md:py-5">
      <OfferBanner />
      <WelcomeSection
        userName={user?.name || 'User'}
        onNewProject={() => setShowCreateProject(true)}
      />

      <div className="mt-6 xl:mt-10">
        <StatsGrid stats={stats} isLoading={isLoading} />
      </div>

      <CreateProjectModal
        open={showCreateProject}
        onClose={() => setShowCreateProject(false)}
      />
    </div>
  );
}
