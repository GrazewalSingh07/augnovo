import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, User, MessageSquare, ChevronLeft, Search } from 'lucide-react';
import api from '@/services/client';
import ReactMarkdown from 'react-markdown';

interface Session {
  sessionId: string;
  messageCount: number;
  firstMessage: string;
  lastMessage: string;
  lastContent: string;
  lastRole: string;
  lead: {
    name?: string;
    email?: string;
    phone?: string;
  } | null;
}

interface Message {
  _id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export default function LeadsTab({ botId }: { botId: string }) {
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const { data: sessions = [], isLoading } = useQuery<Session[]>({
    queryKey: ['sessions', botId],
    queryFn: () => api.get(`/bots/${botId}/sessions`).then(r => r.data),
  });

  const { data: chatMessages = [], isLoading: chatLoading } = useQuery<Message[]>({
    queryKey: ['chat-history', botId, selectedSession?.sessionId],
    queryFn: () => api.get(`/bots/${botId}/chat/history?sessionId=${selectedSession!.sessionId}&limit=200`).then(r => r.data),
    enabled: !!selectedSession,
  });

  const filtered = sessions.filter(s => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (s.lead?.name?.toLowerCase().includes(q))
      || (s.lead?.email?.toLowerCase().includes(q))
      || (s.lead?.phone?.includes(q))
      || (s.lastContent?.toLowerCase().includes(q));
  });

  // Chat history view
  if (selectedSession) {
    return (
      <div>
        <button
          onClick={() => setSelectedSession(null)}
          className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-4 transition-colors"
        >
          <ChevronLeft size={14} /> Back to conversations
        </button>

        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {/* Session info header */}
          <div className="px-5 py-4 border-b border-border flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
              <User size={18} className="text-accent" />
            </div>
            <div>
              <h3 className="text-white text-sm font-semibold">
                {selectedSession.lead?.name || 'Anonymous visitor'}
              </h3>
              <div className="flex items-center gap-3 text-xs text-muted mt-0.5">
                {selectedSession.lead?.email && (
                  <span className="flex items-center gap-1"><Mail size={10} /> {selectedSession.lead.email}</span>
                )}
                {selectedSession.lead?.phone && (
                  <span className="flex items-center gap-1"><Phone size={10} /> {selectedSession.lead.phone}</span>
                )}
                <span>{selectedSession.messageCount} messages</span>
              </div>
            </div>
            <span className="ml-auto text-xs text-dim">
              {new Date(selectedSession.firstMessage).toLocaleDateString()}
            </span>
          </div>

          {/* Chat messages */}
          <div className="p-5 space-y-3 max-h-[600px] overflow-y-auto">
            {chatLoading ? (
              <div className="text-center text-muted text-sm py-8">Loading conversation...</div>
            ) : chatMessages.length === 0 ? (
              <div className="text-center text-muted text-sm py-8">No messages found.</div>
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

  // Sessions list view
  return (
    <div>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <MessageSquare size={14} className="text-accent" />
            <span className="text-white text-sm font-semibold">Conversations</span>
            <span className="text-dim text-xs">({sessions.length})</span>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-accent w-48"
            />
          </div>
        </div>

        {/* Rows */}
        {isLoading ? (
          <div className="p-6 text-center text-muted text-sm">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-muted text-sm">
            {sessions.length === 0 ? 'No conversations yet.' : 'No results match your search.'}
          </div>
        ) : (
          filtered.map((session) => (
            <button
              key={session.sessionId}
              onClick={() => setSelectedSession(session)}
              className="w-full flex items-center gap-4 px-5 py-3.5 border-b border-border last:border-b-0 hover:bg-white/[0.02] transition-colors text-left"
            >
              <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                {session.lead ? (
                  <User size={14} className="text-accent" />
                ) : (
                  <MessageSquare size={14} className="text-muted" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-white text-sm font-medium truncate">
                    {session.lead?.name || 'Anonymous visitor'}
                  </span>
                  {session.lead?.email && (
                    <span className="text-dim text-xs truncate">{session.lead.email}</span>
                  )}
                </div>
                <p className="text-muted text-xs truncate mt-0.5">
                  {session.lastRole === 'user' ? 'User: ' : 'Bot: '}
                  {session.lastContent?.slice(0, 80)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-dim text-xs">{new Date(session.lastMessage).toLocaleDateString()}</div>
                <div className="text-dim text-[10px] mt-0.5">{session.messageCount} msgs</div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
