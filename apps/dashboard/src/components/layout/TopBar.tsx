import { Bell, ChevronDown, Menu } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useSidebar } from '@/store/sidebarStore';
import Avatar from '@/components/ui/Avatar';
import Logo from '@/components/ui/Logo';

export default function TopBar() {
  const user = useAuthStore((s) => s.user);
  const openSidebar = useSidebar((s) => s.open);

  return (
    <header className="h-[58px] flex items-center justify-between px-4 md:px-6 border-b border-border bg-surface/50">
      {/* Left — mobile hamburger + logo (both hidden on md+ where sidebar shows logo) */}
      <div className="flex items-center gap-2 md:hidden">
        <button
          onClick={openSidebar}
          className="p-2 -ml-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <Logo size="sm" />
      </div>

      {/* Right — bell + user */}
      <div className="flex items-center gap-3 md:gap-4 ml-auto">
        <button className="relative p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors">
          <Bell size={18} />
        </button>

        <div className="hidden sm:block w-px h-6 bg-border" />

        <div className="flex items-center gap-2 md:gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-white text-sm font-medium leading-tight truncate max-w-[140px]">{user?.name}</p>
            <p className="text-muted text-xs leading-tight">Owner</p>
          </div>
          <ChevronDown size={14} className="text-muted hidden sm:block" />
          <Avatar name={user?.name || 'User'} size="sm" />
        </div>
      </div>
    </header>
  );
}
