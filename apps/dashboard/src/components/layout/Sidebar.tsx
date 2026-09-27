import { useState, useEffect } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { ChevronUp, ChevronDown, ChevronRight, LogOut, X, Bot as BotIcon, FolderKanban } from 'lucide-react';
import { useProjects, useBots } from '@/hooks/queries';
import { useAuthStore } from '@/store/authStore';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useSidebar } from '@/store/sidebarStore';
import { SIDEBAR_NAV } from '@/constants/navigation';
import Avatar from '@/components/ui/Avatar';
import ProgressBar from '@/components/ui/ProgressBar';
import Logo from '@/components/ui/Logo';

// Projects → bots tree under the Projects nav item. Expanded state follows
// the URL (the project of the open bot/project auto-expands) and remembers
// what the user opened by hand.
function ProjectTree({ activeProjectId, activeBotId }: { activeProjectId?: string; activeBotId?: string }) {
  const { data: projects = [] } = useProjects();
  const { data: bots = [] } = useBots();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (activeProjectId) setOpen((o) => (o[activeProjectId] ? o : { ...o, [activeProjectId]: true }));
  }, [activeProjectId]);
  if (!projects.length) return null;
  const botsOf = (pid: string) => bots.filter((b) => b.project === pid);
  return (
    <div className="ml-3 mt-1 mb-1 flex flex-col gap-0.5 border-l border-white/10 pl-2">
      {projects.map((p) => {
        const isOpen = !!open[p._id];
        const pActive = activeProjectId === p._id && !activeBotId;
        const pBots = botsOf(p._id);
        return (
          <div key={p._id}>
            <div className={`flex items-center rounded-lg text-[13px] transition-colors ${pActive ? 'bg-white/10 text-white' : 'text-muted hover:text-white hover:bg-white/5'}`}>
              <button
                onClick={() => setOpen((o) => ({ ...o, [p._id]: !isOpen }))}
                className="p-1.5 pl-2 text-dim hover:text-white shrink-0"
                aria-label={isOpen ? 'Collapse' : 'Expand'}
              >
                {pBots.length ? (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : <span className="inline-block w-3" />}
              </button>
              <NavLink to={`/projects/${p._id}`} className="flex items-center gap-2 py-1.5 pr-2 min-w-0 flex-1">
                <FolderKanban size={13} className="shrink-0 opacity-80" />
                <span className="truncate">{p.name}</span>
                {!!pBots.length && <span className="ml-auto text-[10px] text-dim">{pBots.length}</span>}
              </NavLink>
            </div>
            {isOpen && pBots.length > 0 && (
              <div className="ml-5 flex flex-col gap-0.5 border-l border-white/10 pl-2 my-0.5">
                {pBots.map((b) => (
                  <NavLink
                    key={b._id}
                    to={`/bots/${b._id}`}
                    className={({ isActive }) => `flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] min-w-0 transition-colors ${isActive ? 'bg-white/10 text-white' : 'text-muted hover:text-white hover:bg-white/5'}`}
                  >
                    <BotIcon size={12} className="shrink-0 opacity-80" />
                    <span className="truncate">{b.name}</span>
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const navBase = 'flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors w-full';

export default function Sidebar() {
  const { user, logout } = useAuthStore();
  const { plan, usage, limits } = useEntitlements();
  const { isOpen, close } = useSidebar();
  const navigate = useNavigate();
  const location = useLocation();
  const [expanded, setExpanded] = useState<string | null>(() => {
    if (/^\/(projects|bots)\//.test(location.pathname)) return 'projects';
    const match = SIDEBAR_NAV.find(item => item.children && location.pathname.startsWith(item.path));
    return match?.id || null;
  });

  // Any route change closes the mobile drawer — tapping a link shouldn't
  // leave the drawer covering the destination page.
  useEffect(() => { close(); }, [location.pathname, close]);
  useEffect(() => {
    if (/^\/(projects|bots)\//.test(location.pathname)) setExpanded('projects');
  }, [location.pathname]);

  const handleLogout = () => { logout(); navigate('/login'); };

  const activeProjectId = location.pathname.match(/^\/projects\/([a-f0-9]{24})/)?.[1];
  const activeBotId = location.pathname.match(/^\/bots\/([a-f0-9]{24})/)?.[1];
  const { data: allBots = [] } = useBots();
  const botProjectId = activeBotId ? allBots.find((b) => b._id === activeBotId)?.project : undefined;
  const treeProjectId = activeProjectId || botProjectId;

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
                  className={`${navBase} ${isActive ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white shadow-[0_6px_20px_-8px_rgba(99,94,242,0.6)]' : 'text-muted hover:text-white hover:bg-white/5'}`}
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

          if (item.id === 'projects') {
            const projectsActive = isActive || !!activeBotId;
            const open = expanded === 'projects';
            return (
              <div key={item.id}>
                <div className={`${navBase} !px-0 !py-0 overflow-hidden ${projectsActive ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white shadow-[0_6px_20px_-8px_rgba(99,94,242,0.6)]' : 'text-muted hover:text-white hover:bg-white/5'}`}>
                  <NavLink to={item.path} end className="flex items-center gap-3 px-4 py-2.5 flex-1 min-w-0">
                    <item.icon size={16} />
                    {item.label}
                  </NavLink>
                  <button
                    onClick={() => toggleExpand('projects')}
                    className="px-3 py-2.5 shrink-0 opacity-80 hover:opacity-100"
                    aria-label={open ? 'Collapse projects' : 'Expand projects'}
                  >
                    {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
                {open && <ProjectTree activeProjectId={treeProjectId} activeBotId={activeBotId} />}
              </div>
            );
          }

          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive: active }) =>
                `${navBase} ${active ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white shadow-[0_6px_20px_-8px_rgba(99,94,242,0.6)]' : 'text-muted hover:text-white hover:bg-white/5'}`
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
          aria-label="Log out"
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
