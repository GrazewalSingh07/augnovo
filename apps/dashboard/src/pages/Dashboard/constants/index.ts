import { FolderKanban, MessageSquare, Users, Database } from 'lucide-react';

export const STAT_CARDS = [
  {
    key: 'totalProjects' as const,
    label: 'Active Projects',
    icon: FolderKanban,
    gradient: 'bg-gradient-to-b from-[#2a3a6e]/80 via-[#1e2a55]/40 to-transparent',
    iconColor: 'text-blue-400',
    href: '/projects',
  },
  {
    key: 'totalBots' as const,
    label: 'Active Chatbots',
    icon: MessageSquare,
    gradient: 'bg-gradient-to-b from-[#6b4420]/80 via-[#4a2e15]/40 to-transparent',
    iconColor: 'text-orange-400',
    href: '/projects',
  },
  {
    key: 'totalLeads' as const,
    label: 'Leads Generated',
    icon: Users,
    gradient: 'bg-gradient-to-b from-[#3a2560]/80 via-[#2a1a45]/40 to-transparent',
    iconColor: 'text-purple-400',
    href: '/leads',
  },
  {
    key: 'totalDocuments' as const,
    label: 'Documents',
    icon: Database,
    gradient: 'bg-gradient-to-b from-[#1a4a40]/80 via-[#153530]/40 to-transparent',
    iconColor: 'text-teal-400',
    href: '/projects',
  },
];
