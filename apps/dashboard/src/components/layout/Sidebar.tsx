import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogOut, Zap } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';

const navBase = 'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors';

export default function Sidebar() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <aside className="w-56 flex-shrink-0 border-r border-border flex flex-col p-4 gap-2 bg-surface">
      <div className="flex items-center gap-2 px-3 py-3 mb-2">
        <div className="w-6 h-6 rounded-md bg-accent/20 flex items-center justify-center">
          <Zap size={13} className="text-accent" />
        </div>
        <span className="text-white font-bold tracking-widest text-xs uppercase">Augnovo</span>
      </div>

      <nav className="flex-1 flex flex-col gap-1">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `${navBase} ${isActive ? 'bg-accent text-white' : 'text-muted hover:text-white hover:bg-white/5'}`
          }
        >
          <LayoutDashboard size={16} /> Bots
        </NavLink>
      </nav>

      <div className="border-t border-border pt-3 mt-2">
        <div className="px-3 py-1 mb-1">
          <p className="text-white text-sm font-medium truncate">{user?.name}</p>
          <p className="text-muted text-xs truncate">{user?.email}</p>
        </div>
        <button
          onClick={handleLogout}
          className={`${navBase} text-muted hover:text-white hover:bg-white/5 w-full`}
        >
          <LogOut size={16} /> Logout
        </button>
      </div>
    </aside>
  );
}
