import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBot, useDocuments } from '@/hooks/queries';
import { useChat } from '@/hooks/useChat';
import { useBotDetailTabs } from './hooks/useBotDetailTabs';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import AnalyticsTab from './components/AnalyticsTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';
import LeadFormTab from './components/LeadFormTab';
import LeadsTab from './components/LeadsTab';
import PrivacyTab from './components/PrivacyTab';
import WidgetPreview from '@/components/WidgetPreview';
import CloneBotModal from '@/components/modals/CloneBotModal';
import Gate from '@/components/Gate';

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const { TABS, activeTab, setActiveTab } = useBotDetailTabs();
  const [chatOpen, setChatOpen] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
  const { messages, streaming, sendMessage, clearMessages } = useChat(bot?._id);

  if (isLoading) {
    return (
      <div className="px-7 py-5">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!bot) {
    return (
      <div className="px-7 py-5 text-center py-20">
        <p className="text-muted">Bot not found.</p>
      </div>
    );
  }

  const botName = bot.theme?.botName || bot.name;
  const primaryColor = bot.theme?.primaryColor || '#7B6FFF';
  const secondaryColor = bot.theme?.secondaryColor || '#1a1a2e';

  return (
    <div className="px-4 md:px-7 py-4 md:py-5 flex flex-col gap-6 md:gap-8 relative">
      <BotHeader bot={bot} onTestBot={() => setChatOpen(true)} onClone={() => setCloneOpen(true)} />

      {/* Tabs — horizontal scroll on mobile so all 7 tabs remain reachable */}
      <div className="border-b border-border -mx-4 md:mx-0 px-4 md:px-0">
        <div className="flex items-center gap-5 md:gap-6 overflow-x-auto no-scrollbar whitespace-nowrap">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium transition-colors relative shrink-0 ${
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

      {/* Floating test chat widget */}
      <WidgetPreview
        theme={{
          primaryColor,
          secondaryColor,
          backgroundColor: bot.theme?.backgroundColor || '#1A1A2E',
          userBubbleColor: bot.theme?.userBubbleColor || primaryColor,
          botBubbleColor: bot.theme?.botBubbleColor || '#2D2D44',
          textColor: bot.theme?.textColor || '#FFFFFF',
          botName,
          avatarUrl: bot.theme?.avatarUrl || null,
          welcomeMessage: bot.theme?.welcomeMessage || 'Send a message to test your bot.',
        }}
        floating
        messages={messages}
        streaming={streaming}
        open={chatOpen}
        onOpen={() => setChatOpen(true)}
        onMinimize={() => setChatOpen(false)}
        onClose={() => { setChatOpen(false); clearMessages(); }}
        onSend={sendMessage}
      />

      <CloneBotModal
        open={cloneOpen}
        onClose={() => setCloneOpen(false)}
        botId={bot._id}
        botName={bot.name}
      />
    </div>
  );
}
