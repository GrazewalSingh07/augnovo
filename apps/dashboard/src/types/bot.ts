export interface BotTheme {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  userBubbleColor: string;
  botBubbleColor: string;
  textColor: string;
  botName: string;
  welcomeMessage: string;
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'bottom-center';
  /** Closed-state look on the host page: round bubble, or an input bar that types its prompts */
  launcher?: 'bubble' | 'bar';
  launcherPrompts?: string[];
  launcherGlow?: boolean;
  avatarUrl?: string | null;
  pwaIconUrl?: string | null;
}

export interface AllowedDomain {
  _id: string;
  domain: string;
  addedAt: string;
}

export type BotType = 'general' | 'tech-support' | 'finance' | 'healthcare' | 'legal' | 'education' | 'ecommerce' | 'hr';

export const BOT_TYPE_OPTIONS: { value: BotType; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'tech-support', label: 'Tech Support' },
  { value: 'finance', label: 'Finance' },
  { value: 'healthcare', label: 'Healthcare' },
  { value: 'legal', label: 'Legal' },
  { value: 'education', label: 'Education' },
  { value: 'ecommerce', label: 'E-Commerce' },
  { value: 'hr', label: 'Human Resources' },
];

export type LeadFieldType = 'text' | 'email' | 'tel' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface LeadField {
  key: string;
  label: string;
  type: LeadFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface LeadCapture {
  enabled: boolean;
  askAfterMessages: number;
  title: string;
  fields: LeadField[];
}

export interface ChatAuth {
  enabled: boolean;
  allowedDomains: string[];
}

export type DeploymentMode = 'embed' | 'pwa';

export interface Bot {
  _id: string;
  project?: string;
  name: string;
  slug?: string;
  description?: string;
  type: BotType;
  deploymentMode?: DeploymentMode;
  customInstructions: string;
  supportEmail: string;
  notifyOnNewConversation: boolean;
  theme: BotTheme;
  apiKey: string;
  isActive: boolean;
  allowedDomains: AllowedDomain[];
  allowLocalhost?: boolean;
  chatAuth?: ChatAuth;
  leadCapture?: LeadCapture;
  publishedAt?: string | null;
  docCount?: number;
  msgCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotTemplate {
  _id: string;
  name: string;
  description?: string;
  category: string;
  icon?: string;
  type?: string;
  customInstructions?: string;
  theme?: Partial<BotTheme>;
  leadCapture?: Record<string, unknown>;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotDocument {
  _id: string;
  bot: string;
  filename: string;
  originalName: string;
  status: 'queued' | 'processing' | 'ready' | 'failed';
  aiDocId?: string;
  pageCount?: number;
  wordCount?: number; // converted documents (Google Docs, CSV, text) — PDFs use pageCount
  /** Website entries: every crawled page indexed into this document */
  pages?: { url: string; title: string; wordCount: number }[];
  docTitle?: string;
  size?: number;
  mimeType?: string;
  fileUrl?: string;
  s3Key?: string;
  errorMessage?: string;
  createdAt: string;
  /** 'google_docs' docs are owned by a connector and re-synced from it */
  source?: 'upload' | 'google_docs' | 'word';
  connector?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** What the answer drew on — sent by the server for PWA bots only */
  sources?: { type: 'document' | 'website' | 'sheet'; id: string; name: string; detail?: string; url?: string }[];
}

export interface Session {
  sessionId: string;
  messageCount: number;
  firstMessage: string;
  lastMessage: string;
  lastContent: string;
  lastRole: string;
  tags: string[];
  source: string;
  summary: string;
  lead: Record<string, string> | null;
  /** PWA bots: the signed-in user's email */
  userEmail?: string | null;
  readAt: string | null;
  unread: boolean;
}

export interface Message {
  _id: string;
  role: 'user' | 'assistant';
  content: string;
  feedback?: 'thumbs_up' | 'thumbs_down' | null;
  latencyMs?: number;
  createdAt: string;
}
