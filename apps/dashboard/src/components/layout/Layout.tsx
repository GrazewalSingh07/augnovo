import { Outlet } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { useApiStatus } from '@/store/apiStatus';
import { useMe } from '@/hooks/queries/useMe';
import UpgradeModal from '@/components/modals/UpgradeModal';
import OnboardingCoach from '@/components/onboarding/OnboardingCoach';

export default function Layout() {
  const isDown = useApiStatus((s) => s.isDown);
  useMe();

  return (
    <div className="flex h-screen overflow-hidden bg-surface">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <TopBar />
        {isDown && (
          <div className="bg-red-500/10 border-b border-red-500/20 px-4 md:px-6 py-3 flex items-center justify-center gap-3 shrink-0">
            <WifiOff size={16} className="text-red-400" />
            <p className="text-red-400 text-sm">Something went wrong. Please check back in a moment.</p>
          </div>
        )}
        <main className="relative flex-1 overflow-y-auto bg-main-bg">
          {/* Ambient light — gives the frosted panels something to blur */}
          <div aria-hidden className="pointer-events-none absolute -top-40 -left-32 w-[560px] h-[560px] rounded-full bg-[#635EF2]/20 blur-[140px]" />
          <div aria-hidden className="pointer-events-none absolute top-1/3 -right-40 w-[520px] h-[520px] rounded-full bg-[#221574]/40 blur-[140px]" />
          <div aria-hidden className="pointer-events-none absolute bottom-0 left-1/3 w-[420px] h-[420px] rounded-full bg-emerald-500/10 blur-[140px]" />
          <div className="relative">
            <Outlet />
          </div>
        </main>
      </div>
      <UpgradeModal />
      <OnboardingCoach />
    </div>
  );
}
