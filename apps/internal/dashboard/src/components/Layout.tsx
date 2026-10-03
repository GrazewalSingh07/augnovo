import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, Users, CreditCard, Package, Receipt, LogOut, UserCheck, Tag, Megaphone, Sparkles, Building2, Puzzle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const NAV = [
  { to: '/', icon: LayoutDashboard, label: 'Overview', end: true },
  { to: '/users', icon: Users, label: 'Users' },
  { to: '/plans', icon: Package, label: 'Plans' },
  { to: '/addons', icon: Puzzle, label: 'Add-ons' },
  { to: '/subscriptions', icon: CreditCard, label: 'Subscriptions' },
  { to: '/payments', icon: Receipt, label: 'Payments' },
  { to: '/coupons', icon: Tag, label: 'Coupons' },
  { to: '/offers', icon: Sparkles, label: 'Offers' },
  { to: '/enterprise', icon: Building2, label: 'Enterprise' },
  { to: '/sales-leads', icon: UserCheck, label: 'Sales Leads' },
  { to: '/broadcast', icon: Megaphone, label: 'Broadcast' },
];

export default function Layout() {
  const logout = useAuth((s) => s.logout);

  return (
    <div className="flex h-screen">
      {/* Sidebar */}
      <aside className="w-56 bg-[#111122] border-r border-white/10 flex flex-col">
        <div className="px-5 py-5 border-b border-white/10">
          <h1 className="text-white text-sm font-bold tracking-wide">AUGNOVO INTERNAL</h1>
        </div>
        <nav className="flex-1 py-3 px-3 space-y-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive ? 'bg-indigo-600/20 text-indigo-400' : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`
              }
            >
              <item.icon size={16} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button onClick={logout} className="flex items-center gap-3 px-6 py-4 text-sm text-gray-500 hover:text-red-400 border-t border-white/10 transition-colors">
          <LogOut size={16} /> Logout
        </button>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-y-auto p-8">
        <Outlet />
      </main>
    </div>
  );
}
