import type { Bot } from '@/types/bot';
import type { Project } from '@/types/project';

export interface ProjectHeaderProps {
  project: Project;
  onCreateBot: () => void;
}

export interface ProjectStatsCardsProps {
  botCount: number;
  messageCount: number;
  conversationCount: number;
  tokenUsage?: { credits: number; requests: number };
}

export interface BotCardProps {
  bot: Bot;
  projectId: string;
  index: number;
  onSelect: (bot: Bot) => void;
  onEdit: (bot: Bot) => void;
  onDelete: (bot: Bot) => void;
}

export interface BotGridProps {
  bots: Bot[];
  projectId: string;
  isLoading: boolean;
  onCreateBot: () => void;
  onSelectBot: (bot: Bot) => void;
  onEditBot: (bot: Bot) => void;
  onDeleteBot: (bot: Bot) => void;
}
