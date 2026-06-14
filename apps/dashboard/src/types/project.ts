export interface Project {
  _id: string;
  name: string;
  clientName?: string;
  description?: string;
  status: 'active' | 'inactive';
  botCount?: number;
  docCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStats {
  totalProjects: number;
  totalBots: number;
  totalConversations: number;
  totalDocuments: number;
}
