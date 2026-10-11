import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api from '@/services/client';
import { useBot, useDocuments } from '@/hooks/queries';
import { useBotDetailTabs } from './hooks/useBotDetailTabs';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import AnalyticsTab from './components/AnalyticsTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';
import LeadFormTab from './components/LeadFormTab';
import LeadsTab from './components/LeadsTab';
import AppUsersTab from './components/AppUsersTab';
import CloneBotModal from '@/components/modals/CloneBotModal';
import Gate from '@/components/Gate';

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const isPwa = bot?.deploymentMode === 'pwa';
  const { TABS, activeTab, setActiveTab } = useBotDetailTabs(isPwa);
  const [cloneOpen, setCloneOpen] = useState(false);
  // Unread conversations — shown on the "Leads & Chats" tab so new chats are
  // visible without opening it. Polled gently; opening a chat updates it at once.
  const { data: unreadData } = useQuery<{ unread: number }>({
    queryKey: ['unread', id],
    queryFn: () => api.get(`/bots/${id}/sessions/unread-count`).then(r => r.data),
    enabled: !!id,
    refetchInterval: 60_000,
  });
  const unread = unreadData?.unread ?? 0;

  if (isLoading) {
    return (
      <div className="px-4 md:px-7 py-4 md:py-5">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!bot) {
    return (
      <div className="px-4 md:px-7 py-4 md:py-5 text-center">
        <p className="text-muted">Bot not found.</p>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-7 py-4 md:py-5 flex flex-col gap-6 md:gap-8 relative">
      <BotHeader bot={bot} onClone={() => setCloneOpen(true)} />

      <div className="sticky top-0 z-20 -mx-4 md:mx-0 px-4 md:px-0 bg-main-bg border-b border-border">
        <div className="flex items-center gap-5 md:gap-6 overflow-x-auto no-scrollbar whitespace-nowrap">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 pt-3 md:pt-4 text-sm font-medium transition-colors relative shrink-0 ${
                activeTab === tab.id ? 'text-white' : 'text-muted hover:text-white'
              }`}
            >
              {tab.label}
              {tab.id === 'leads' && unread > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-accent text-white text-[10px] font-semibold align-middle">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
              {activeTab === tab.id && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'overview' && (
        <OverviewTab bot={bot} docCount={docs.length} messageCount={bot.msgCount || 0} />
      )}
      {activeTab === 'analytics' && (
        <Gate feature="analytics" featureLabel="Analytics">
          <AnalyticsTab botId={bot._id} />
        </Gate>
      )}
      {activeTab === 'embed' && <ChatbotEmbedTab bot={bot} />}
      {activeTab === 'knowledge' && <KnowledgeBaseTab botId={bot._id} />}
      {activeTab === 'lead-form' && <LeadFormTab bot={bot} />}
      {activeTab === 'leads' && <LeadsTab botId={bot._id} isPwa={isPwa} />}
      {activeTab === 'app-users' && <AppUsersTab bot={bot} />}

      <CloneBotModal
        open={cloneOpen}
        onClose={() => setCloneOpen(false)}
        botId={bot._id}
        botName={bot.name}
      />
    </div>
  );
}
