import { useState, useEffect } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { ChevronUp, ChevronDown, LogOut, X } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useSidebar } from '@/store/sidebarStore';
import { SIDEBAR_NAV } from '@/constants/navigation';
import Avatar from '@/components/ui/Avatar';
import ProgressBar from '@/components/ui/ProgressBar';
import Logo from '@/components/ui/Logo';

const navBase = 'flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors w-full';

export default function Sidebar() {
  const { user, logout } = useAuthStore();
  const { plan, usage, limits } = useEntitlements();
  console.log('plan', plan);
  const { isOpen, close } = useSidebar();
  const navigate = useNavigate();
  const location = useLocation();
  const [expanded, setExpanded] = useState<string | null>(() => {
    const match = SIDEBAR_NAV.find(item => item.children && location.pathname.startsWith(item.path));
    return match?.id || null;
  });

  // Any route change closes the mobile drawer — tapping a link shouldn't
  // leave the drawer covering the destination page.
  useEffect(() => { close(); }, [location.pathname, close]);

  const handleLogout = () => { logout(); navigate('/login'); };

  const toggleExpand = (id: string) => {
    setExpanded(prev => prev === id ? null : id);
  };

  return (
    <>
      {/* Mobile backdrop — click-anywhere-to-close */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={close}
        />
      )}

      <aside
        className={`fixed md:static top-0 left-0 z-40 h-full md:h-auto w-[240px] md:w-[220px] flex-shrink-0 flex flex-col p-3 gap-2 bg-surface border-r border-border md:border-0 transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
      {/* Logo + mobile close button */}
      <div className="px-3 py-4 mb-1 flex items-center justify-between">
        <Logo size="md" />
        <button
          onClick={close}
          className="md:hidden text-muted hover:text-white transition-colors -mr-1"
          aria-label="Close menu"
        >
          <X size={20} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-0.5">
        {SIDEBAR_NAV.map((item) => {
          const hasChildren = !!item.children;
          const isExpanded = expanded === item.id;
          const isActive = hasChildren
            ? location.pathname.startsWith(item.path)
            : item.path === '/'
              ? location.pathname === '/'
              : location.pathname.startsWith(item.path);

          if (hasChildren) {
            return (
              <div key={item.id}>
                <button
                  onClick={() => toggleExpand(item.id)}
                  className={`${navBase} ${isActive ? 'bg-accent text-white' : 'text-muted hover:text-white hover:bg-white/5'}`}
                >
                  <item.icon size={16} />
                  {item.label}
                  <span className="ml-auto">
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </button>
                {isExpanded && (
                  <div className="ml-7 mt-1 flex flex-col gap-0.5">
                    {item.children!.map((child) => (
                      <NavLink
                        key={child.id}
                        to={child.path}
                        end={child.path === item.path}
                        className={({ isActive: childActive }) =>
                          `px-4 py-2 rounded-lg text-sm transition-colors ${
                            childActive ? 'text-white font-medium' : 'text-muted hover:text-white'
                          }`
                        }
                      >
                        {child.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive: active }) =>
                `${navBase} ${active ? 'bg-accent text-white' : 'text-muted hover:text-white hover:bg-white/5'}`
              }
            >
              <item.icon size={16} />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      {/* Plan Card */}
      <div className="mx-1 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-white text-xs font-semibold">{plan?.name || 'Free'} Plan</span>
          {plan?.slug !== 'business' && !(plan as any)?.isEnterprise && (
            <button onClick={() => navigate('/billing')} className="text-accent text-xs font-medium hover:underline">Upgrade</button>
          )}
        </div>
        {usage && limits ? (
          <>
            <div className="flex items-center justify-between mb-2">
              <span className="text-muted text-xs">Bots</span>
              <span className="text-muted text-xs">{usage.bots}/{limits.bots}</span>
            </div>
            <ProgressBar value={usage.bots} max={limits.bots} />
            <div className="flex items-center justify-between mt-3 mb-2">
              <span className="text-muted text-xs">Projects</span>
              <span className="text-muted text-xs">{usage.projects}/{limits.projects}</span>
            </div>
            <ProgressBar value={usage.projects} max={limits.projects} />
          </>
        ) : (
          <p className="text-dim text-xs">Connect to see usage</p>
        )}
      </div>

      {/* User Profile */}
      <div className="mx-1 mt-1 flex items-center gap-3 rounded-xl bg-card p-3 border border-border">
        <Avatar name={user?.name || 'User'} size="sm" />
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-medium truncate capitalize">{user?.name}</p>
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
      <div className="mx-1 mt-2 px-2 flex items-center gap-3 text-[11px] text-dim">
        <Link to="/terms" target="_blank" className="hover:text-muted">Terms</Link>
        <span>·</span>
        <Link to="/privacy" target="_blank" className="hover:text-muted">Privacy</Link>
      </div>
      </aside>
    </>
  );
}
