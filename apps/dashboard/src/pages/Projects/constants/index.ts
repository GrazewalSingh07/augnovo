import { Pencil, Trash2, Share2, FolderKanban, MessageSquare, MessagesSquare, Database } from 'lucide-react';

export const MENU_ITEMS = [
  { id: 'edit', label: 'Edit Project', icon: Pencil, danger: false },
  { id: 'share', label: 'Share with Client', icon: Share2, danger: false },
  { id: 'delete', label: 'Delete Project', icon: Trash2, danger: true },
] as const;

export const STATS_CARDS = [
  { key: 'totalProjects' as const, label: 'Total Projects', icon: FolderKanban },
  { key: 'totalBots' as const, label: 'Total Chatbots', icon: MessageSquare },
  { key: 'totalConversations' as const, label: 'Total Conversations', icon: MessagesSquare },
  { key: 'totalTokens' as const, label: 'Tokens (All-time)', icon: Database },
];
