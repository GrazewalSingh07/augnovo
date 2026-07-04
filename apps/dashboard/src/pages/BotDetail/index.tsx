import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBot, useDocuments } from '@/hooks/queries';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';
import LeadsTab from './components/LeadsTab';
import WidgetPreview from '@/components/WidgetPreview';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'embed', label: 'Chatbot & Embed' },
  { id: 'knowledge', label: 'Knowledge Base' },
  { id: 'leads', label: 'Leads & Chats' },
] as const;

type TabId = typeof TABS[number]['id'];

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const tabParam = searchParams.get('tab') as TabId | null;
  const [activeTab, setActiveTabState] = useState<TabId>(TABS.some(t => t.id === tabParam) ? tabParam! : 'overview');

  const setActiveTab = (tab: TabId) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
  };
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);

  const sendMessage = async (question: string) => {
    if (!question || streaming || !bot) return;
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setStreaming(true);

    try {
      const apiBase = import.meta.env.VITE_API_URL || '/api';
      const res = await fetch(`${apiBase}/bots/${bot._id}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('augnovo-auth') ? JSON.parse(localStorage.getItem('augnovo-auth')!).state?.token : ''}`,
        },
        body: JSON.stringify({ question, sessionId: 'preview', history: messages.slice(-10) }),
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') break;
            try {
              const parsed = JSON.parse(data);
              if (parsed.content) {
                fullText += parsed.content;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: 'assistant', content: fullText };
                  return updated;
                });
              }
            } catch {}
          }
        }
      }
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: 'Failed to get response. Make sure documents are uploaded.' }]);
    } finally {
      setStreaming(false);
    }
  };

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
    <div className="px-7 py-5 flex flex-col gap-8 relative">
      <BotHeader bot={bot} onTestBot={() => setChatOpen(true)} />

      {/* Tabs */}
      <div className="border-b border-border">
        <div className="flex items-center gap-6">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium transition-colors relative ${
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
      {activeTab === 'embed' && <ChatbotEmbedTab bot={bot} />}
      {activeTab === 'knowledge' && <KnowledgeBaseTab botId={bot._id} />}
      {activeTab === 'leads' && <LeadsTab botId={bot._id} />}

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
        onClose={() => { setChatOpen(false); setMessages([]); }}
        onSend={sendMessage}
      />
    </div>
  );
}
