import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBot, useDocuments } from '@/hooks/queries';
import { Minus, X, Send, Smile, Paperclip, MessageSquare } from 'lucide-react';
import BotHeader from './components/BotHeader';
import OverviewTab from './components/OverviewTab';
import ChatbotEmbedTab from './components/ChatbotEmbedTab';
import KnowledgeBaseTab from './components/KnowledgeBaseTab';
import api from '@/services/client';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'embed', label: 'Chatbot & Embed' },
  { id: 'knowledge', label: 'Knowledge Base' },
] as const;

type TabId = typeof TABS[number]['id'];

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export default function BotDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bot, isLoading } = useBot(id!);
  const { data: docs = [] } = useDocuments(id!);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const sendMessage = async () => {
    if (!input.trim() || streaming || !bot) return;
    const question = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setStreaming(true);

    try {
      const res = await fetch(`/api/bots/${bot._id}/chat`, {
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

      {/* Floating chat widget — animated */}
      <div
        className={`fixed bottom-6 right-6 w-96 bg-[#1a1a2e] border border-[#2a2a45] rounded-2xl shadow-2xl overflow-hidden flex flex-col z-50 origin-bottom-right transition-all duration-300 ease-in-out ${
          chatOpen ? 'scale-100 opacity-100 translate-y-0' : 'scale-0 opacity-0 translate-y-4 pointer-events-none'
        }`}
        style={{ maxHeight: 500 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-green-400" />
            <span className="text-white text-sm font-semibold">{botName}</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setChatOpen(false)} className="text-white/70 hover:text-white p-1"><Minus size={14} /></button>
            <button onClick={() => { setChatOpen(false); setMessages([]); }} className="text-white/70 hover:text-white p-1"><X size={14} /></button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ maxHeight: 350 }}>
          {messages.length === 0 && (
            <p className="text-muted text-xs text-center py-6">Send a message to test your bot.</p>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-xl px-3 py-2.5 text-sm ${
                msg.role === 'user'
                  ? 'bg-gradient-to-r from-[#635EF2] to-[#4540A5] text-white'
                  : 'bg-[#252540] text-white/90'
              }`}>
                {msg.content || (streaming ? '...' : '')}
              </div>
            </div>
          ))}
        </div>

        {/* Input */}
        <div className="px-3 py-3 border-t border-[#252540]">
          <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }} className="flex items-center gap-2 bg-[#12122a] rounded-full px-4 py-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your message..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-dim outline-none"
              disabled={streaming}
            />
            <button type="submit" disabled={streaming || !input.trim()} className="w-7 h-7 rounded-full bg-accent flex items-center justify-center disabled:opacity-50">
              <Send size={12} className="text-white" />
            </button>
          </form>
        </div>
      </div>

      {/* FAB button */}
      <button
        onClick={() => setChatOpen(true)}
        className={`fixed bottom-6 right-6 w-14 h-14 rounded-full bg-gradient-to-r from-[#635EF2] to-[#221574] shadow-xl flex items-center justify-center z-50 transition-all duration-300 ease-in-out ${
          chatOpen ? 'scale-0 opacity-0 rotate-90 pointer-events-none' : 'scale-100 opacity-100 rotate-0'
        }`}
      >
        <MessageSquare size={22} className="text-white" />
      </button>
    </div>
  );
}
