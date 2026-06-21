export interface BotTheme {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  userBubbleColor: string;
  botBubbleColor: string;
  textColor: string;
  botName: string;
  welcomeMessage: string;
  position: 'bottom-right' | 'bottom-left';
  avatarUrl?: string | null;
}

export interface AllowedDomain {
  _id: string;
  domain: string;
  addedAt: string;
}

export interface Bot {
  _id: string;
  project?: string;
  name: string;
  slug?: string;
  description?: string;
  theme: BotTheme;
  apiKey: string;
  isActive: boolean;
  allowedDomains: AllowedDomain[];
  docCount?: number;
  msgCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotDocument {
  _id: string;
  bot: string;
  filename: string;
  originalName: string;
  status: 'processing' | 'ready' | 'failed';
  aiDocId?: string;
  pageCount?: number;
  docTitle?: string;
  size?: number;
  mimeType?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
