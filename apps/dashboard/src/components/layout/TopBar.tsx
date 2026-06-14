import { Bell, ChevronDown } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import Avatar from '@/components/ui/Avatar';

export default function TopBar() {
  const user = useAuthStore((s) => s.user);

  return (
    <header className="h-[58px] flex items-center justify-end px-6 border-b border-border bg-surface/50">
      <div className="flex items-center gap-4">
        {/* Notification bell */}
        <button className="relative p-2 rounded-lg text-muted hover:text-white hover:bg-white/5 transition-colors">
          <Bell size={18} />
        </button>

        {/* Divider */}
        <div className="w-px h-6 bg-border" />

        {/* User info */}
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-white text-sm font-medium leading-tight">{user?.name}</p>
            <p className="text-muted text-xs leading-tight">Owner</p>
          </div>
          <ChevronDown size={14} className="text-muted" />
          <Avatar name={user?.name || 'User'} size="sm" />
        </div>
      </div>
    </header>
  );
}
