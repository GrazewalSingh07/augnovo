import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBot, useDocuments } from '@/hooks/queries';
import { useBotDetailTabs } from './hooks/useBotDetailTabs';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import AnalyticsTab from './components/AnalyticsTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';
import LeadFormTab from './components/LeadFormTab';
import LeadsTab from './components/LeadsTab';
import PrivacyTab from './components/PrivacyTab';
import CloneBotModal from '@/components/modals/CloneBotModal';
import Gate from '@/components/Gate';

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const { TABS, activeTab, setActiveTab } = useBotDetailTabs();
  const [cloneOpen, setCloneOpen] = useState(false);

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

      {/* Tabs — sticky at top of scroll area so switching tabs never requires
          scrolling back up. Horizontal scroll on mobile keeps all tabs reachable. */}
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
      {activeTab === 'analytics' && (
        <Gate feature="analytics" featureLabel="Analytics">
          <AnalyticsTab botId={bot._id} />
        </Gate>
      )}
      {activeTab === 'embed' && <ChatbotEmbedTab bot={bot} />}
      {activeTab === 'knowledge' && <KnowledgeBaseTab botId={bot._id} />}
      {activeTab === 'lead-form' && <LeadFormTab bot={bot} />}
      {activeTab === 'leads' && <LeadsTab botId={bot._id} />}
      {activeTab === 'privacy' && <PrivacyTab botId={bot._id} />}

      <CloneBotModal
        open={cloneOpen}
        onClose={() => setCloneOpen(false)}
        botId={bot._id}
        botName={bot.name}
      />
    </div>
  );
}
