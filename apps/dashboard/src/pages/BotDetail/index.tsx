import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBot, useDocuments } from '@/hooks/queries';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'embed', label: 'Chatbot & Embed' },
  { id: 'knowledge', label: 'Knowledge Base' },
] as const;

type TabId = typeof TABS[number]['id'];

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  if (isLoading) {
    return (
      <div className="p-8 max-w-[1200px] mx-auto">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!bot) {
    return (
      <div className="p-8 max-w-[1200px] mx-auto text-center py-20">
        <p className="text-muted">Bot not found.</p>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-[1200px] mx-auto flex flex-col gap-8">
      <BotHeader bot={bot} />

      {/* Tabs */}
      <div className="border-b border-border">
        <div className="flex items-center gap-6">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium transition-colors relative ${
                activeTab === tab.id
                  ? 'text-white'
                  : 'text-muted hover:text-white'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      {activeTab === 'overview' && (
        <OverviewTab bot={bot} docCount={docs.length} messageCount={bot.msgCount || 0} />
      )}
      {activeTab === 'embed' && (
        <ChatbotEmbedTab bot={bot} />
      )}
      {activeTab === 'knowledge' && (
        <KnowledgeBaseTab botId={bot._id} />
      )}
    </div>
  );
}
