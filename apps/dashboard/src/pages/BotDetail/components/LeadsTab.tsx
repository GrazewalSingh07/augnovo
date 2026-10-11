import { useQuery } from '@tanstack/react-query';
import { Mail, Phone, User, MessageSquare, ChevronLeft, Search, Tag, X, Plus, Calendar, ArrowUpDown, Sparkles } from 'lucide-react';
import api from '@/services/client';
import ReactMarkdown from 'react-markdown';
import type { Message } from '@/types/bot';
import { useLeadsSessions } from '../hooks/useLeadsSessions';
import { TAG_COLORS } from '../constants';

function TagBadge({ tag, onRemove }: { tag: string; onRemove?: () => void }) {
  const cls = TAG_COLORS[tag] || 'bg-white/10 text-muted';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${cls}`}>
      {tag}
      {onRemove && (
        <button onClick={(e) => { e.stopPropagation(); onRemove(); }} className="hover:opacity-70">
          <X size={10} />
        </button>
      )}
    </span>
  );
}

export default function LeadsTab({ botId, isPwa = false }: { botId: string; isPwa?: boolean }) {
  const nobody = isPwa ? 'Signed-in user' : 'Anonymous visitor';
  const {
    selectedSession,
    setSelectedSession,
    openSession,
    searchQuery,
    setSearchQuery,
    tagFilter,
    setTagFilter,
    sortBy,
    setSortBy,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    newTag,
    setNewTag,
    summarizing,
    sessions,
    isLoading,
    allTags,
    filtered,
    generateSummary,
    addTag,
    removeTag,
  } = useLeadsSessions(botId);

  const { data: chatMessages = [], isLoading: chatLoading } = useQuery<Message[]>({
    queryKey: ['chat-history', botId, selectedSession?.sessionId],
    queryFn: () => api.get(`/bots/${botId}/chat/history?sessionId=${selectedSession!.sessionId}&limit=200`).then(r => r.data),
    enabled: !!selectedSession,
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
          <div className="px-5 py-4 border-b border-border">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
                <User size={18} className="text-accent" />
              </div>
              <div className="flex-1">
                <h3 className="text-white text-sm font-semibold">
                  {selectedSession.lead?.name || selectedSession.userEmail || nobody}
                </h3>
                <div className="flex items-center gap-3 text-xs text-muted mt-0.5 flex-wrap">
                  {selectedSession.lead && Object.entries(selectedSession.lead).filter(([k, v]) => v && k !== 'name').map(([key, val]) => (
                    <span key={key} className="flex items-center gap-1">
                      {key === 'email' ? <Mail size={10} /> : key === 'phone' ? <Phone size={10} /> : null}
                      {val}
                    </span>
                  ))}
                  <span>{selectedSession.messageCount} messages</span>
                </div>
              </div>
              <span className="text-xs text-dim">
                {new Date(selectedSession.firstMessage).toLocaleDateString()}
              </span>
            </div>
            {/* Tags */}
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <Tag size={12} className="text-dim" />
              {selectedSession.tags.map(tag => (
                <TagBadge key={tag} tag={tag} onRemove={() => removeTag(selectedSession, tag)} />
              ))}
              <form
                onSubmit={(e) => { e.preventDefault(); addTag(selectedSession, newTag); setNewTag(''); }}
                className="inline-flex items-center gap-1"
              >
                <input maxLength={30}
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="add tag"
                  className="bg-transparent text-xs text-muted outline-none w-16 placeholder:text-dim"
                />
                {newTag && (
                  <button type="submit" className="text-accent hover:text-white">
                    <Plus size={12} />
                  </button>
                )}
              </form>
            </div>
            {/* Summary */}
            <div className="mt-3 flex items-start gap-2">
              <Sparkles size={12} className="text-accent mt-0.5 shrink-0" />
              {selectedSession.summary ? (
                <p className="text-muted text-xs leading-relaxed flex-1">{selectedSession.summary}</p>
              ) : (
                <button
                  onClick={() => generateSummary(selectedSession)}
                  disabled={summarizing}
                  className="text-accent text-xs hover:text-white transition-colors disabled:opacity-40"
                >
                  {summarizing ? 'Generating...' : 'Generate AI summary'}
                </button>
              )}
            </div>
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

  const unreadCount = sessions.filter(s => s.unread).length;

  // Sessions list view
  return (
    <div>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare size={14} className="text-accent" />
              <span className="text-white text-sm font-semibold">Conversations</span>
              <span className="text-dim text-xs">({sessions.length})</span>
              {unreadCount > 0 && (
                <span className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full bg-accent/20 text-accent text-[10px] font-semibold">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input maxLength={100}
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-accent w-48"
              />
            </div>
          </div>

          {/* Filters row */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Sort */}
            <div className="flex items-center gap-1.5">
              <ArrowUpDown size={12} className="text-dim" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-input-bg border border-input-border rounded-lg px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="most-messages">Most messages</option>
              </select>
            </div>

            {/* Tag filter */}
            <div className="flex items-center gap-1.5">
              <Tag size={12} className="text-dim" />
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="bg-input-bg border border-input-border rounded-lg px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="">All tags</option>
                {allTags.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {tagFilter && (
                <button onClick={() => setTagFilter('')} className="text-muted hover:text-white">
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Date filter */}
            <div className="flex items-center gap-1.5">
              <Calendar size={12} className="text-dim" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-input-bg border border-input-border rounded-lg px-2 py-1.5 text-xs text-white outline-none"
              />
              <span className="text-dim text-xs">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-input-bg border border-input-border rounded-lg px-2 py-1.5 text-xs text-white outline-none"
              />
              {(dateFrom || dateTo) && (
                <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="text-muted hover:text-white">
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Rows */}
        {isLoading ? (
          <div className="p-6 text-center text-muted text-sm">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-muted text-sm">
            {sessions.length === 0 ? 'No conversations yet.' : 'No results match your filters.'}
          </div>
        ) : (
          filtered.map((session) => (
            <button
              key={session.sessionId}
              onClick={() => openSession(session)}
              className={`w-full flex items-center gap-4 px-5 py-3.5 border-b border-border last:border-b-0 hover:bg-white/[0.02] transition-colors text-left border-l-2 ${
                session.unread ? 'border-l-accent bg-accent/[0.06]' : 'border-l-transparent'
              }`}
            >
              <div className="relative w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                {session.unread && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-card" aria-label="Unread" />}
                {session.lead || session.userEmail ? (
                  <User size={14} className="text-accent" />
                ) : (
                  <MessageSquare size={14} className="text-muted" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-white text-sm truncate ${session.unread ? 'font-semibold' : 'font-medium'}`}>
                    {session.lead?.name || session.userEmail || nobody}
                  </span>
                  {session.unread && (
                    <span className="px-1.5 py-0.5 rounded-full bg-accent text-white text-[9px] font-semibold uppercase tracking-wide">New</span>
                  )}
                  {session.lead?.email && (
                    <span className="text-dim text-xs truncate">{session.lead.email}</span>
                  )}
                  {!session.lead?.email && session.userEmail && session.lead?.name && (
                    <span className="text-dim text-xs truncate">{session.userEmail}</span>
                  )}
                  {!session.lead?.email && session.lead?.phone && (
                    <span className="text-dim text-xs truncate">{session.lead.phone}</span>
                  )}
                  {session.tags.map(t => <TagBadge key={t} tag={t} />)}
                </div>
                <p className={`text-xs truncate mt-0.5 ${session.unread ? 'text-white/80' : 'text-muted'}`}>
                  {session.summary || (
                    <>
                      {session.lastRole === 'user' ? 'User: ' : 'Bot: '}
                      {session.lastContent?.slice(0, 80)}
                    </>
                  )}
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
