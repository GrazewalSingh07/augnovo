import type { Bot } from '@/types/bot';

export interface BotHeaderProps {
  bot: Bot;
  onTestBot: () => void;
  onClone: () => void;
}

export interface OverviewTabProps {
  bot: Bot;
  docCount: number;
  messageCount: number;
}

export interface ChatbotEmbedTabProps {
  bot: Bot;
}

export interface KnowledgeBaseTabProps {
  botId: string;
}
