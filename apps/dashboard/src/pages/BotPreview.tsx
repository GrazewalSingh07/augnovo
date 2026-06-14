import React, { useState, useRef, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Send, Bot, User } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import api from '@/services/client';
import type { Bot as BotType, ChatMessage } from '@/types/bot';

function Message({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === 'user';
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${isUser ? 'bg-accent' : 'bg-card border border-border'}`}>
        {isUser ? <User size={12} className="text-white" /> : <Bot size={12} className="text-muted" />}
      </div>
      <div className={`max-w-[75%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${isUser ? 'bg-accent text-white rounded-tr-sm' : 'bg-card border border-border text-white rounded-tl-sm'}`}>
        {msg.content}
      </div>
    </div>
  );
}

export default function BotPreview() {
  const { id }  = useParams<{ id: string }>();
  const token   = useAuthStore(s => s.token);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput]       = useState('');
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: bot } = useQuery<BotType>({ queryKey: ['bot', id], queryFn: () => api.get(`/bots/${id}`).then(r => r.data) });

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const send = async () => {
    const q = input.trim();
    if (!q || streaming) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);
    setStreaming(true);
    try {
      const res = await fetch(`/api/bots/${id}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question: q, history: messages.slice(-10) }),
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const { content } = JSON.parse(data);
            if (content) setMessages(m => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], content: c[c.length - 1].content + content }; return c; });
          } catch { /* ignore */ }
        }
      }
    } catch {
      setMessages(m => { const c = [...m]; c[c.length - 1] = { ...c[c.length - 1], content: 'Error: Could not get a response.' }; return c; });
    } finally { setStreaming(false); }
  };

  return (
    <div className="p-8 h-full flex flex-col max-w-2xl">
      <div className="flex-shrink-0 mb-6">
        <Link to={`/bots/${id}/documents`} className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-2 transition-colors"><ArrowLeft size={14} /> Documents</Link>
        <h1 className="text-white text-xl font-semibold">Preview — {bot?.name}</h1>
        <p className="text-muted text-sm">Test your bot before embedding</p>
      </div>

      <div className="flex-1 bg-card border border-border rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-400" />
          <span className="text-white text-sm font-medium">{bot?.theme?.botName || 'Assistant'}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center py-8">
              <Bot size={32} className="text-border mb-3" />
              <p className="text-muted text-sm">{bot?.theme?.welcomeMessage || 'Hi! How can I help you?'}</p>
            </div>
          )}
          {messages.map((msg, i) => <Message key={i} msg={msg} />)}
          {streaming && messages[messages.length - 1]?.content === '' && (
            <div className="flex gap-2 pl-10"><span className="text-muted text-sm animate-pulse">Thinking…</span></div>
          )}
          <div ref={bottomRef} />
        </div>
        <div className="p-3 border-t border-border">
          <div className="flex items-center gap-2">
            <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
              placeholder="Ask something…"
              className="flex-1 bg-input-bg border border-input-border rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-accent/60 transition-colors placeholder:text-dim" />
            <button onClick={send} disabled={!input.trim() || streaming} className="bg-accent hover:bg-accent-dim disabled:opacity-40 text-white p-2 rounded-lg transition-colors">
              <Send size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
