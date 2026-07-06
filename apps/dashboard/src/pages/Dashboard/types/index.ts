import type { DashboardStats } from '@/types/project';

export interface StatsGridProps {
  stats: DashboardStats | undefined;
  isLoading: boolean;
}

export interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export interface WelcomeSectionProps {
  userName: string;
  onNewProject: () => void;
  onCreateChatbot: () => void;
  onUseTemplate: () => void;
}
