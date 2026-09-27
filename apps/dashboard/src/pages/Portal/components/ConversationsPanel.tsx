import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bot as BotIcon, MessageSquare, ArrowLeft, Loader2, Lock, Clock, Globe, Monitor, Smartphone, Tablet,
  ThumbsUp, ThumbsDown, User,
} from 'lucide-react';
import { fetchPortalBotSessions, fetchPortalBotMessages } from '../api';
import { GRADIENT, GRADIENT_BR, SURFACE, Hairline, Pill, LABEL, fmtDate, fmtDateTime, fmtTime } from './ui';

// Read-only, inbox-style transcript viewer for the client portal: session list
// on the left, the selected conversation as a chat panel on the right. Every
// field shown here is already returned by the portal's sessions/messages
// endpoints — nothing new is exposed.

const outcomeTone = (o?: string): 'green' | 'yellow' | 'red' | 'blue' | 'gray' => {
  if (!o) return 'gray';
  if (/lead|resolved|success|converted/i.test(o)) return 'green';
  if (/escalat|handoff|human/i.test(o)) return 'yellow';
  if (/abandon|fail|unresolved/i.test(o)) return 'red';
  return 'blue';
};

const fmtDuration = (s?: number) => {
  if (!s) return null;
  if (s < 60) return `${Math.round(s)}s`;
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${Math.round(s % 60)}s`;
};

const DeviceIcon = ({ type }: { type?: string }) => {
  const t = (type || '').toLowerCase();
  if (t.includes('mobile') || t.includes('phone')) return <Smartphone size={12} />;
  if (t.includes('tablet')) return <Tablet size={12} />;
  return <Monitor size={12} />;
};

const PANEL_H = 'h-[min(72vh,760px)] min-h-[480px]';

function SessionItem({ s, active, onClick }: { s: any; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`relative w-full text-left px-4 py-3.5 border-b border-white/[0.06] last:border-b-0 transition-colors ${
        active ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
      }`}
    >
      {active && <span aria-hidden className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${GRADIENT_BR}`} />}
      <p className={`text-sm leading-snug line-clamp-2 ${active ? 'text-white font-medium' : 'text-white/90'}`}>
        {s.summary || 'Conversation'}
      </p>
      <div className="flex items-center gap-2 mt-2 text-[11px] text-steel flex-wrap">
        <span className="tabular-nums">{fmtDate(s.createdAt)}</span>
        <span aria-hidden>·</span>
        <span className="tabular-nums">{s.messageCount} msg{s.messageCount === 1 ? '' : 's'}</span>
        {s.outcome && (
          <Pill tone={outcomeTone(s.outcome)} className="ml-auto !text-[10px] !py-0">{String(s.outcome).replace(/_/g, ' ')}</Pill>
        )}
      </div>
    </button>
  );
}

function Transcript({ token, botId, botName, session, onBack }: {
  token: string; botId: string; botName: string; session: any; onBack: () => void;
}) {
  const { data: messagesData, isLoading } = useQuery({
    queryKey: ['portal-transcript', token, botId, session.sessionId],
    queryFn: () => fetchPortalBotMessages(token, botId, session.sessionId),
  });
  const messages: any[] = Array.isArray(messagesData) ? messagesData : [];
  const duration = fmtDuration(session.durationSeconds);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-4 md:px-5 py-4 border-b border-white/[0.06] shrink-0">
        <button onClick={onBack} className="lg:hidden inline-flex items-center gap-1.5 text-silver hover:text-white text-xs mb-3">
          <ArrowLeft size={12} /> All conversations
        </button>
        <div className="flex items-start gap-3">
          <div className={`w-9 h-9 rounded-xl ${GRADIENT_BR} flex items-center justify-center shrink-0 text-white`}>
            <BotIcon size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white text-sm font-semibold leading-snug">{session.summary || 'Conversation'}</p>
            <div className="flex items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-steel flex-wrap">
              <span className="tabular-nums">{fmtDateTime(session.createdAt)}</span>
              <span className="inline-flex items-center gap-1 tabular-nums"><MessageSquare size={11} /> {session.messageCount} messages</span>
              {duration && <span className="inline-flex items-center gap-1 tabular-nums"><Clock size={11} /> {duration}</span>}
              {session.deviceType && <span className="inline-flex items-center gap-1 capitalize"><DeviceIcon type={session.deviceType} /> {session.deviceType}</span>}
              {session.country && <span className="inline-flex items-center gap-1"><Globe size={11} /> {session.country}</span>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {session.outcome && <Pill tone={outcomeTone(session.outcome)}>{String(session.outcome).replace(/_/g, ' ')}</Pill>}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-5 py-5 space-y-4 bg-black/10">
        {isLoading ? (
          <div className="flex items-center justify-center h-full text-silver text-sm gap-2">
            <Loader2 size={16} className="animate-spin text-accent" /> Loading transcript…
          </div>
        ) : messages.length === 0 ? (
          <p className="text-silver text-sm text-center py-10">No messages recorded for this conversation.</p>
        ) : messages.map((m: any) => {
          const isUser = m.role === 'user';
          return (
            <div key={m._id} className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
              {!isUser && (
                <div className={`w-7 h-7 rounded-lg ${GRADIENT_BR} flex items-center justify-center shrink-0 text-white`} title={botName}>
                  <BotIcon size={13} />
                </div>
              )}
              <div className={`max-w-[78%] flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div className={`rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed break-words ${
                  isUser ? `${GRADIENT} text-white rounded-br-md` : 'bg-card border border-white/[0.08] text-gray-100 rounded-bl-md'
                }`}>
                  {m.content}
                </div>
                <div className="flex items-center gap-2 mt-1 px-1 text-[10px] text-steel">
                  <span>{isUser ? 'Visitor' : botName}</span>
                  {m.createdAt && <><span aria-hidden>·</span><span className="tabular-nums">{fmtTime(m.createdAt)}</span></>}
                  {m.feedback === 'thumbs_up' && <span className="inline-flex items-center gap-1 text-green-400"><ThumbsUp size={10} /> Helpful</span>}
                  {m.feedback === 'thumbs_down' && <span className="inline-flex items-center gap-1 text-red-400"><ThumbsDown size={10} /> Not helpful</span>}
                </div>
              </div>
              {isUser && (
                <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0 text-silver">
                  <User size={13} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Read-only footer */}
      <div className="px-4 md:px-5 py-2.5 border-t border-white/[0.06] shrink-0 flex items-center gap-2 text-[11px] text-steel">
        <Lock size={11} /> Read-only transcript · shared with you for review
      </div>
    </div>
  );
}

export default function ConversationsPanel({ token, bot }: { token: string; bot: any }) {
  const [selected, setSelected] = useState<any>(null);

  const { data: sessionsData, isLoading } = useQuery({
    queryKey: ['portal-bot-sessions', token, bot._id],
    queryFn: () => fetchPortalBotSessions(token, bot._id),
  });
  const sessions: any[] = Array.isArray(sessionsData) ? sessionsData : [];

  // Switching bots resets the selection; on desktop, open the newest
  // conversation straight away so the panel is never an empty box.
  useEffect(() => { setSelected(null); }, [bot._id]);
  useEffect(() => {
    if (!selected && sessions.length > 0 && window.matchMedia('(min-width: 1024px)').matches) setSelected(sessions[0]);
  }, [sessions, selected]);

  if (isLoading) {
    return (
      <div className={`${SURFACE} ${PANEL_H} flex items-center justify-center`}>
        <Loader2 size={18} className="animate-spin text-accent" />
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className={`${SURFACE} py-16 text-center`}>
        <Hairline />
        <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-3">
          <MessageSquare size={18} className="text-steel" />
        </div>
        <p className="text-white text-sm font-medium">No conversations yet</p>
        <p className="text-steel text-xs mt-1">Conversations appear here as soon as visitors start chatting.</p>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] gap-3 md:gap-4 ${PANEL_H}`}>
      {/* Session list */}
      <div className={`${SURFACE} flex-col min-h-0 ${selected ? 'hidden lg:flex' : 'flex'}`}>
        <Hairline />
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <p className={LABEL}>Conversations</p>
          <span className="text-silver text-xs bg-white/[0.06] border border-white/[0.08] rounded-full px-2 py-0.5 tabular-nums">{sessions.length}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {sessions.map((s: any) => (
            <SessionItem key={s._id} s={s} active={selected?._id === s._id} onClick={() => setSelected(s)} />
          ))}
        </div>
      </div>

      {/* Transcript */}
      <div className={`${SURFACE} min-h-0 ${selected ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}>
        <Hairline />
        {selected ? (
          <Transcript token={token} botId={bot._id} botName={bot.settings?.botName || bot.name} session={selected} onBack={() => setSelected(null)} />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mb-3">
              <MessageSquare size={20} className="text-steel" />
            </div>
            <p className="text-white text-sm font-medium">Select a conversation</p>
            <p className="text-steel text-xs mt-1">Pick one from the list to read the full transcript.</p>
          </div>
        )}
      </div>
    </div>
  );
}
