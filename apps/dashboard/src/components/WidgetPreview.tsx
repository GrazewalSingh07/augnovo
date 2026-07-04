import { useState, useRef, useEffect, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'bot';
  content: string;
  time?: string;
}

export interface WidgetTheme {
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  userBubbleColor?: string;
  botBubbleColor?: string;
  textColor?: string;
  botName?: string;
  avatarUrl?: string | null;
  welcomeMessage?: string;
}

export interface WidgetPreviewProps {
  messages?: ChatMessage[];
  streaming?: boolean;
  onSend?: (message: string) => void;
  theme?: WidgetTheme;
  previewMessages?: ChatMessage[];
  preview?: boolean;
  alwaysOpen?: boolean;
  floating?: boolean;
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onMinimize?: () => void;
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

const ChatIcon = ({ color = 'white' }: { color?: string }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2">
    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
  </svg>
);

const CloseIcon = ({ color = 'white', size = 16 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5">
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

const MinusIcon = ({ color = 'white', size = 14 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5">
    <path d="M5 12h14" />
  </svg>
);

const SendIcon = ({ color = 'white' }: { color?: string }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5">
    <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" />
  </svg>
);

export default function WidgetPreview({
  messages: externalMessages,
  streaming: externalStreaming,
  onSend,
  theme: themeProp,
  previewMessages,
  preview = false,
  alwaysOpen = false,
  floating = false,
  open: externalOpen,
  onOpen,
  onClose,
  onMinimize,
}: WidgetPreviewProps) {
  const [internalOpen, setInternalOpen] = useState(alwaysOpen);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const isOpen = alwaysOpen || (externalOpen !== undefined ? externalOpen : internalOpen);
  const streaming = externalStreaming ?? false;
  const displayMessages = previewMessages || externalMessages || [];

  const theme = useMemo<Required<WidgetTheme>>(() => ({
    primaryColor: '#6366F1',
    secondaryColor: '#1A1A2E',
    backgroundColor: '#1A1A2E',
    userBubbleColor: '#6366F1',
    botBubbleColor: '#2D2D44',
    textColor: '#FFFFFF',
    botName: 'Assistant',
    avatarUrl: null,
    welcomeMessage: 'Hi! How can I help you?',
    ...themeProp,
  }), [themeProp]);

  const cssVars = {
    '--aw-primary': theme.primaryColor,
    '--aw-secondary': theme.secondaryColor,
    '--aw-bg': theme.backgroundColor,
    '--aw-user-bubble': theme.userBubbleColor,
    '--aw-bot-bubble': theme.botBubbleColor,
    '--aw-text': theme.textColor,
  } as React.CSSProperties;

  useEffect(() => {
    // Scroll within the widget container only, not the whole page
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [displayMessages]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || preview || streaming) return;
    setInput('');
    onSend?.(q);
  };

  const handleOpen = () => {
    onOpen?.();
    if (externalOpen === undefined) setInternalOpen(true);
  };

  const handleMinimize = () => {
    onMinimize?.();
    if (externalOpen === undefined) setInternalOpen(false);
  };

  const handleClose = () => {
    onClose?.();
    if (externalOpen === undefined) setInternalOpen(false);
  };

  const windowClasses = [
    'rounded-2xl shadow-2xl overflow-hidden flex flex-col',
    floating
      ? `fixed bottom-24 right-6 w-[360px] z-[9999] origin-bottom-right transition-all duration-300 ease-in-out ${
          isOpen ? 'scale-100 opacity-100 translate-y-0' : 'scale-0 opacity-0 translate-y-4 pointer-events-none'
        }`
      : 'w-80',
  ].join(' ');

  const maxHeight = floating ? 520 : 420;
  const messagesMaxHeight = floating ? 380 : 300;

  return (
    <div style={cssVars} className="font-sans">
      <div
        className={windowClasses}
        style={{ maxHeight, backgroundColor: 'var(--aw-bg)', color: 'var(--aw-text)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ backgroundColor: 'var(--aw-primary)' }}
        >
          <div className="flex items-center gap-2">
            {theme.avatarUrl ? (
              <img src={theme.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">
                {theme.botName?.[0]?.toUpperCase()}
              </div>
            )}
            <span className="text-sm font-semibold">{theme.botName}</span>
          </div>
          <div className="flex items-center gap-1">
            {preview ? (
              <>
                <span className="opacity-50"><MinusIcon color="currentColor" /></span>
                <span className="opacity-50"><CloseIcon color="currentColor" size={14} /></span>
              </>
            ) : (
              <>
                <button onClick={handleMinimize} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
                  <MinusIcon color="currentColor" />
                </button>
                <button onClick={handleClose} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
                  <CloseIcon color="currentColor" size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ maxHeight: messagesMaxHeight }}>
          {displayMessages.length === 0 && (
            <p className="text-center text-sm opacity-50 py-6">{theme.welcomeMessage}</p>
          )}
          {displayMessages.map((msg, i) => {
            const isUser = msg.role === 'user';
            return (
              <div key={i}>
                <div className={`max-w-[85%] ${isUser ? 'ml-auto' : ''}`}>
                  <div
                    className={`rounded-xl px-3 py-2.5 text-sm leading-relaxed ${isUser ? 'rounded-br-sm' : 'rounded-bl-sm'}`}
                    style={{
                      backgroundColor: isUser ? 'var(--aw-user-bubble)' : 'var(--aw-bot-bubble)',
                      color: 'var(--aw-text)',
                    }}
                  >
                    {msg.content ? (
                      isUser ? msg.content : <BotMessage content={msg.content} />
                    ) : (
                      streaming && !isUser && i === displayMessages.length - 1 ? (
                        <span className="flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-40 animate-pulse" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-40 animate-pulse [animation-delay:0.2s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-40 animate-pulse [animation-delay:0.4s]" />
                        </span>
                      ) : null
                    )}
                  </div>
                </div>
                {msg.time && (
                  <div className={`flex items-center gap-1.5 mt-1 ${isUser ? 'justify-end' : ''}`}>
                    {!isUser && (
                      theme.avatarUrl
                        ? <img src={theme.avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover" />
                        : <div
                            className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold"
                            style={{ backgroundColor: 'var(--aw-primary)' }}
                          >
                            {theme.botName?.[0]?.toUpperCase()}
                          </div>
                    )}
                    <span className="text-[10px] opacity-40">{msg.time}</span>
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-3 py-3 shrink-0 border-t border-white/[0.08]">
          {preview ? (
            <div className="flex items-center gap-2 rounded-full px-4 py-2.5 bg-white/[0.06]">
              <span className="flex-1 text-sm opacity-40">Type your message...</span>
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center"
                style={{ backgroundColor: 'var(--aw-primary)' }}
              >
                <SendIcon />
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => { e.preventDefault(); handleSend(); }}
              className="flex items-center gap-2 rounded-full px-4 py-2.5 bg-white/[0.06]"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type your message..."
                className="flex-1 bg-transparent text-sm placeholder:opacity-40 outline-none"
                style={{ color: 'var(--aw-text)' }}
                disabled={streaming}
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="w-7 h-7 rounded-full flex items-center justify-center disabled:opacity-40 transition-opacity"
                style={{ backgroundColor: 'var(--aw-primary)' }}
              >
                <SendIcon />
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Floating launcher */}
      {floating && !alwaysOpen && (
        <button
          onClick={isOpen ? handleClose : handleOpen}
          className="fixed bottom-6 right-6 w-14 h-14 rounded-full shadow-xl flex items-center justify-center z-[9998] transition-all duration-200 hover:scale-105"
          style={{ backgroundColor: 'var(--aw-primary)' }}
        >
          {isOpen ? <CloseIcon size={20} /> : <ChatIcon />}
        </button>
      )}
    </div>
  );
}
