import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { getSlug } from './getSlug';

// VITE_API_URL includes the `/api` segment — matches apps/dashboard so the
// same GitHub secret works for both builds.
const API_URL = import.meta.env.VITE_API_URL || 'https://api.augnovo.com/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface BotConfig {
  botId: string;
  apiKey: string;
  theme: {
    primaryColor: string;
    secondaryColor: string;
    backgroundColor: string;
    userBubbleColor: string;
    botBubbleColor: string;
    textColor: string;
    botName: string;
    welcomeMessage: string;
    avatarUrl?: string | null;
  };
}

function BotMessage({ content }: { content: string }) {
  return (
    <ReactMarkdown
      components={{
        p: ({ children }) => <p className="my-1">{children}</p>,
        ul: ({ children }) => <ul className="list-disc ml-4 my-1">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal ml-4 my-1">{children}</ol>,
        li: ({ children }) => <li className="my-0.5">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
        code: ({ children }) => <code className="bg-white/10 px-1 py-0.5 rounded text-xs">{children}</code>,
        pre: ({ children }) => <pre className="bg-white/10 p-2 rounded my-1 overflow-x-auto text-xs">{children}</pre>,
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

export default function ChatPage() {
  const slug = getSlug();
  const [config, setConfig] = useState<BotConfig | null>(null);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [sessionId] = useState(() => `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Block direct browser access — only allow inside iframe
  const isIframe = window.self !== window.top;

  useEffect(() => {
    if (!isIframe) {
      setError('This page can only be loaded through the chatbot widget.');
      return;
    }

    if (!slug) {
      setError('Bot not found.');
      return;
    }

    fetch(`${API_URL}/widget/slug/${slug}/config`)
      .then((r) => {
        if (!r.ok) throw new Error('Bot not found');
        return r.json();
      })
      .then((data) => setConfig(data))
      .catch(() => setError('Bot not found.'));
  }, [slug, isIframe]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || streaming || !config) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);
    setStreaming(true);

    try {
      const res = await fetch(`${API_URL}/widget/${config.botId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, apiKey: config.apiKey, sessionId, history: messages.slice(-8) }),
      });
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      while (reader) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const parsed = JSON.parse(data);
            if (parsed.content) {
              fullText += parsed.content;
              setMessages((m) => {
                const updated = [...m];
                updated[updated.length - 1] = { role: 'assistant', content: fullText };
                return updated;
              });
            } else if (parsed.error && !fullText) {
              setMessages((m) => {
                const updated = [...m];
                updated[updated.length - 1] = { role: 'assistant', content: 'Something went wrong. Please try again.' };
                return updated;
              });
            }
          } catch {}
        }
      }
    } catch {
      setMessages((m) => {
        const updated = [...m];
        updated[updated.length - 1] = { role: 'assistant', content: 'Something went wrong. Please try again.' };
        return updated;
      });
    } finally {
      setStreaming(false);
    }
  };

  if (error) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-950 text-white">
        <p className="text-lg opacity-60">{error}</p>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-950">
        <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  const { theme } = config;

  return (
    <div className="h-screen flex flex-col" style={{ backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        {theme.avatarUrl ? (
          <img src={theme.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
            {theme.botName?.[0]?.toUpperCase()}
          </div>
        )}
        <div>
          <h1 className="text-base font-semibold">{theme.botName}</h1>
          <p className="text-xs opacity-70">Online</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <p className="text-center opacity-50 text-sm">{theme.welcomeMessage}</p>
          </div>
        )}
        {messages.map((msg, i) => {
          const isUser = msg.role === 'user';
          return (
            <div key={i} className={`max-w-[75%] ${isUser ? 'ml-auto' : ''}`}>
              <div
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${isUser ? 'rounded-br-sm' : 'rounded-bl-sm'}`}
                style={{
                  backgroundColor: isUser ? theme.userBubbleColor : theme.botBubbleColor,
                  color: theme.textColor,
                }}
              >
                {msg.content ? (
                  isUser ? msg.content : <BotMessage content={msg.content} />
                ) : (
                  streaming && !isUser && i === messages.length - 1 ? (
                    <span className="flex gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-current opacity-40 animate-pulse" />
                      <span className="w-2 h-2 rounded-full bg-current opacity-40 animate-pulse [animation-delay:0.2s]" />
                      <span className="w-2 h-2 rounded-full bg-current opacity-40 animate-pulse [animation-delay:0.4s]" />
                    </span>
                  ) : null
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-4 py-4 shrink-0 border-t border-white/10">
        <form
          onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
          className="flex items-center gap-3 rounded-full px-5 py-3 bg-white/[0.06]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your message..."
            className="flex-1 bg-transparent text-sm placeholder:opacity-40 outline-none"
            style={{ color: theme.textColor }}
            disabled={streaming}
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-40 transition-opacity"
            style={{ backgroundColor: theme.primaryColor }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
