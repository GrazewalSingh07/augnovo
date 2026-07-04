import { Outlet } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import { useApiStatus } from '@/store/apiStatus';

export default function Layout() {
  const isDown = useApiStatus((s) => s.isDown);

  return (
    <div className="flex h-screen overflow-hidden bg-surface">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <TopBar />
        {isDown && (
          <div className="bg-red-500/10 border-b border-red-500/20 px-6 py-3 flex items-center justify-center gap-3 shrink-0">
            <WifiOff size={16} className="text-red-400" />
            <p className="text-red-400 text-sm">Something went wrong. Please check back in a moment.</p>
          </div>
        )}
        <main className="flex-1 overflow-y-auto bg-main-bg">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
