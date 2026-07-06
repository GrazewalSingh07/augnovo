import { MessageSquare, FolderOpen, FileCode, Pencil, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const BOT_ICONS: LucideIcon[] = [MessageSquare, FolderOpen, FileCode];

export const MENU_ITEMS = [
  { id: 'edit', label: 'Edit Bot', icon: Pencil, danger: false },
  { id: 'delete', label: 'Delete Bot', icon: Trash2, danger: true },
] as const;
