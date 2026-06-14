import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { SIDEBAR_NAV } from '@/constants/navigation';
import Avatar from '@/components/ui/Avatar';
import ProgressBar from '@/components/ui/ProgressBar';

const navBase = 'flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors w-full';

export default function Sidebar() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <aside className="w-[260px] flex-shrink-0 flex flex-col p-3 gap-2 bg-surface">
      {/* Logo */}
      <div className="px-3 py-4 mb-1">
        <span className="text-white font-bold tracking-[0.25em] text-sm uppercase">
          AUG<span className="text-accent">N</span>OVO
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-0.5">
        {SIDEBAR_NAV.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              `${navBase} ${isActive ? 'bg-accent text-white' : 'text-muted hover:text-white hover:bg-white/5'}`
            }
          >
            <item.icon size={16} />
            {item.label}
            {item.id === 'billing' && (
              <ChevronDown size={14} className="ml-auto" />
            )}
          </NavLink>
        ))}
      </nav>

      {/* Pro Plan Card */}
      <div className="mx-1 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-white text-xs font-semibold">Pro Plan</span>
          <button className="text-accent text-xs font-medium hover:underline">Upgrade</button>
        </div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-muted text-xs">Token Usage</span>
          <span className="text-muted text-xs">200K / 100K</span>
        </div>
        <ProgressBar value={200} max={100} />
      </div>

      {/* User Profile */}
      <div className="mx-1 mt-1 flex items-center gap-3 rounded-xl bg-card p-3 border border-border">
        <Avatar name={user?.name || 'User'} size="sm" />
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-medium truncate">{user?.name}</p>
          <p className="text-muted text-xs truncate">{user?.email}</p>
        </div>
        <button
          onClick={handleLogout}
          className="text-muted hover:text-white transition-colors"
          title="Logout"
        >
          <LogOut size={14} />
        </button>
      </div>
    </aside>
  );
}
