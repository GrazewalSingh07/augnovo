export interface Project {
  _id: string;
  name: string;
  clientName?: string;
  description?: string;
  industry?: string;
  customDomain?: {
    domain: string;
    verified: boolean;
    cname: string;
  };
  status: 'active' | 'inactive';
  botCount?: number;
  docCount?: number;
  messageCount?: number;
  conversationCount?: number;
  tokenUsage?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStats {
  totalProjects: number;
  totalBots: number;
  totalConversations: number;
  totalLeads: number;
  totalDocuments: number;
  totalTokens: number;
}

export interface CreateProjectPayload {
  name: string;
  clientName?: string;
  description?: string;
  industry?: string;
}

export interface UpdateProjectPayload {
  name?: string;
  clientName?: string;
  description?: string;
  industry?: string;
  status?: 'active' | 'inactive';
}
