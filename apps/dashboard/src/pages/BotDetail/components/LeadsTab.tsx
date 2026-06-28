import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, User, MessageSquare, ChevronLeft, Search } from 'lucide-react';
import api from '@/services/client';
import ReactMarkdown from 'react-markdown';

interface Lead {
  _id: string;
  sessionId: string;
  name?: string;
  email?: string;
  phone?: string;
  messageCount: number;
  createdAt: string;
}

interface Message {
  _id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export default function LeadsTab({ botId }: { botId: string }) {
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const { data: leads = [], isLoading } = useQuery<Lead[]>({
    queryKey: ['leads', botId],
    queryFn: () => api.get(`/bots/${botId}/leads`).then(r => r.data),
  });

  const { data: chatMessages = [], isLoading: chatLoading } = useQuery<Message[]>({
    queryKey: ['chat-history', botId, selectedLead?.sessionId],
    queryFn: () => api.get(`/bots/${botId}/chat/history?sessionId=${selectedLead!.sessionId}&limit=200`).then(r => r.data),
    enabled: !!selectedLead,
  });

  const filtered = leads.filter(l => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (l.name?.toLowerCase().includes(q)) || (l.email?.toLowerCase().includes(q)) || (l.phone?.includes(q));
  });

  // Chat history view
  if (selectedLead) {
    return (
      <div>
        <button
          onClick={() => setSelectedLead(null)}
          className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-4 transition-colors"
        >
          <ChevronLeft size={14} /> Back to leads
        </button>

        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {/* Lead info header */}
          <div className="px-5 py-4 border-b border-border flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
              <User size={18} className="text-accent" />
            </div>
            <div>
              <h3 className="text-white text-sm font-semibold">{selectedLead.name || 'Anonymous'}</h3>
              <div className="flex items-center gap-3 text-xs text-muted mt-0.5">
                {selectedLead.email && (
                  <span className="flex items-center gap-1"><Mail size={10} /> {selectedLead.email}</span>
                )}
                {selectedLead.phone && (
                  <span className="flex items-center gap-1"><Phone size={10} /> {selectedLead.phone}</span>
                )}
                <span>{selectedLead.messageCount} messages</span>
              </div>
            </div>
            <span className="ml-auto text-xs text-dim">{new Date(selectedLead.createdAt).toLocaleDateString()}</span>
          </div>

          {/* Chat messages */}
          <div className="p-5 space-y-3 max-h-[600px] overflow-y-auto">
            {chatLoading ? (
              <div className="text-center text-muted text-sm py-8">Loading conversation...</div>
            ) : chatMessages.length === 0 ? (
              <div className="text-center text-muted text-sm py-8">No messages found for this session.</div>
            ) : (
              chatMessages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div key={msg._id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[70%] rounded-xl px-4 py-2.5 text-sm ${
                      isUser
                        ? 'bg-accent/20 text-white rounded-br-sm'
                        : 'bg-surface border border-border text-muted rounded-bl-sm'
                    }`}>
                      {isUser ? (
                        msg.content
                      ) : (
                        <ReactMarkdown
                          components={{
                            p: ({ children }) => <p className="my-1">{children}</p>,
                            ul: ({ children }) => <ul className="list-disc ml-4 my-1">{children}</ul>,
                            ol: ({ children }) => <ol className="list-decimal ml-4 my-1">{children}</ol>,
                            li: ({ children }) => <li className="my-0.5">{children}</li>,
                            strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      )}
                      <div className="text-[10px] opacity-40 mt-1">
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  // Leads list view
  return (
    <div>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <User size={14} className="text-accent" />
            <span className="text-white text-sm font-semibold">Leads</span>
            <span className="text-dim text-xs">({leads.length})</span>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search leads..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-accent w-48"
            />
          </div>
        </div>

        {/* Column headers */}
        <div className="grid grid-cols-[2fr_2fr_1.5fr_1fr_1fr_0.8fr] gap-2 px-5 py-3 border-b border-border text-xs text-muted font-medium">
          <span>Name</span>
          <span>Email</span>
          <span>Phone</span>
          <span>Messages</span>
          <span>Date</span>
          <span>Action</span>
        </div>

        {/* Rows */}
        {isLoading ? (
          <div className="p-6 text-center text-muted text-sm">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-muted text-sm">
            {leads.length === 0 ? 'No leads captured yet. Leads appear after users submit their info in the chat widget.' : 'No leads match your search.'}
          </div>
        ) : (
          filtered.map((lead) => (
            <div key={lead._id} className="grid grid-cols-[2fr_2fr_1.5fr_1fr_1fr_0.8fr] gap-2 px-5 py-3 border-b border-border last:border-b-0 hover:bg-white/[0.02] transition-colors items-center">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                  <User size={12} className="text-accent" />
                </div>
                <span className="text-white text-sm truncate">{lead.name || '—'}</span>
              </div>
              <span className="text-muted text-sm truncate">{lead.email || '—'}</span>
              <span className="text-muted text-sm">{lead.phone || '—'}</span>
              <span className="text-muted text-sm">{lead.messageCount}</span>
              <span className="text-dim text-xs">{new Date(lead.createdAt).toLocaleDateString()}</span>
              <button
                onClick={() => setSelectedLead(lead)}
                className="flex items-center gap-1 text-accent hover:text-white text-xs transition-colors"
              >
                <MessageSquare size={12} /> View
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
