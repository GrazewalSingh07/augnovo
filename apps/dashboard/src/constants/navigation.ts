import { LayoutDashboard, FolderKanban, CreditCard, Settings, Users, Globe } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface SubNavItem {
  id: string;
  label: string;
  path: string;
}

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  path: string;
  children?: SubNavItem[];
}

export const SIDEBAR_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/' },
  { id: 'projects',  label: 'Projects',  icon: FolderKanban,   path: '/projects' },
  { id: 'portals',   label: 'Client Portals', icon: Globe,     path: '/portals' },
  { id: 'leads',     label: 'Leads',     icon: Users,          path: '/leads' },
  {
    id: 'billing',
    label: 'Billing',
    icon: CreditCard,
    path: '/billing',
    children: [
      { id: 'billing-plans',   label: 'Billing & Plans',  path: '/billing' },
      { id: 'billing-history', label: 'Billing History',   path: '/billing/history' },
    ],
  },
  { id: 'settings',  label: 'Account & Settings',  icon: Settings, path: '/settings' },
];
