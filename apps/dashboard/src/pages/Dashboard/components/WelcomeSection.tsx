import { Plus, Bot } from 'lucide-react';
import Button from '@/components/ui/Button';

interface WelcomeSectionProps {
  userName: string;
  onNewProject: () => void;
  onCreateChatbot: () => void;
}

export default function WelcomeSection({ userName, onNewProject, onCreateChatbot }: WelcomeSectionProps) {
  const firstName = userName.split(' ')[0];

  return (
    <div className="flex items-start justify-between">
      <div>
        <h1 className="text-3xl font-bold text-white">
          Welcome, {firstName} <span className="inline-block">👋</span>
        </h1>
        <p className="text-muted mt-1">
          Manage your chatbot ecosystem from one intelligent workspace.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={onNewProject}>
          <Plus size={16} />
          New Project
        </Button>
        <Button onClick={onCreateChatbot}>
          <Bot size={16} />
          Create Chatbot
        </Button>
      </div>
    </div>
  );
}
