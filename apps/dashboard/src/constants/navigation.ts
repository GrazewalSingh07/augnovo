import { LayoutDashboard, FolderKanban, CreditCard, Settings } from 'lucide-react';

export const SIDEBAR_NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/' },
  { id: 'projects',  label: 'Projects',  icon: FolderKanban,   path: '/projects' },
  { id: 'billing',   label: 'Billing',   icon: CreditCard,     path: '/billing' },
  { id: 'settings',  label: 'Settings',  icon: Settings,       path: '/settings' },
] as const;
