import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { useApiStatus } from '@/store/apiStatus';
import { useMe } from '@/hooks/queries/useMe';
import { useAuthStore } from '@/store/authStore';
import UpgradeModal from '@/components/modals/UpgradeModal';
import OnboardingCoach from '@/components/onboarding/OnboardingCoach';
import AccountSetupModal from '@/components/onboarding/AccountSetupModal';

export default function Layout() {
  const isDown = useApiStatus((s) => s.isDown);
  const user = useAuthStore(s => s.user);
  const [setupDismissed, setSetupDismissed] = useState(false);
  // Hydrates user + entitlements into the auth store, and stays cache-warm
  // so mutations can invalidate this to refresh gates instantly.
  useMe();

  const showAccountSetup = !!user && !user.profileSetupCompleted && !setupDismissed;

  return (
    <div className="flex h-screen overflow-hidden bg-surface">
      {/* Sidebar handles its own mobile drawer + backdrop; from md up it's
          a normal flex child taking its 220px slot. */}
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <TopBar />
        {isDown && (
          <div className="bg-red-500/10 border-b border-red-500/20 px-4 md:px-6 py-3 flex items-center justify-center gap-3 shrink-0">
            <WifiOff size={16} className="text-red-400" />
            <p className="text-red-400 text-sm">Something went wrong. Please check back in a moment.</p>
          </div>
        )}
        <main className="flex-1 overflow-y-auto bg-main-bg">
          <Outlet />
        </main>
      </div>
      <UpgradeModal />
      <OnboardingCoach />
      {showAccountSetup && <AccountSetupModal onDone={() => setSetupDismissed(true)} />}
    </div>
  );
}
