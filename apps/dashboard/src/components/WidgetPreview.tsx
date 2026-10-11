import { useState, useRef, useEffect, useMemo } from 'react';
import BotMessage from '@/components/BotMessage';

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

export interface LeadFieldConfig {
  key: string;
  label: string;
  type: string;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface LeadCaptureConfig {
  enabled?: boolean;
  askAfterMessages?: number;
  title?: string;
  fields?: LeadFieldConfig[];
}

export interface WidgetPreviewProps {
  messages?: ChatMessage[];
  streaming?: boolean;
  status?: string; // Backend-driven loading label ("Reading 3 sections…" etc)
  onSend?: (message: string) => void;
  theme?: WidgetTheme;
  leadCapture?: LeadCaptureConfig;
  previewMessages?: ChatMessage[];
  preview?: boolean;
  alwaysOpen?: boolean;
  floating?: boolean;
  open?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  onMinimize?: () => void;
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

// Phone and number fields must not accept letters at all, not just fail
// validation later: keep only what the field type allows as it is typed.
function cleanLeadValue(type: string | undefined, v: string): string {
  if (type === 'tel') return v.replace(/[^0-9+\s().-]/g, '');
  if (type === 'number') return v.replace(/[^0-9.]/g, '');
  return v;
}
function inputModeFor(type: string | undefined): 'tel' | 'decimal' | undefined {
  return type === 'tel' ? 'tel' : type === 'number' ? 'decimal' : undefined;
}

export default function WidgetPreview({
  messages: externalMessages,
  streaming: externalStreaming,
  status,
  onSend,
  theme: themeProp,
  leadCapture,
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
  const [leadFields, setLeadFields] = useState<Record<string, string>>({});
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [leadSkipped, setLeadSkipped] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const isOpen = alwaysOpen || (externalOpen !== undefined ? externalOpen : internalOpen);
  const streaming = externalStreaming ?? false;
  const rawMessages = previewMessages || externalMessages || [];

  // Match widget-host EmbedPage's trigger: once the visitor has sent enough
  // messages (default 3), reveal the lead form once. Preview mode also honors
  // this so bot creators can test the form flow from the dashboard.
  const userMessageCount = rawMessages.filter((m) => m.role === 'user').length;
  const shouldShowLead =
    !!leadCapture?.enabled &&
    !leadSubmitted &&
    !leadSkipped &&
    userMessageCount >= (leadCapture.askAfterMessages ?? 3);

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

  // Prepend the welcome message as the first bot bubble so visitors see it
  // when the chat opens (rather than a subtle gray text that vanishes the
  // moment they type). Purely a UI concern — this synthetic message is NOT
  // sent to the AI service; the real conversation still starts from rawMessages.
  const displayMessages = useMemo(() => {
    const welcome = (theme.welcomeMessage || '').trim();
    if (!welcome) return rawMessages;
    return [{ role: 'assistant' as const, content: welcome, time: '' }, ...rawMessages];
  }, [rawMessages, theme.welcomeMessage]);

  const cssVars = {
    '--aw-primary': theme.primaryColor,
    '--aw-secondary': theme.secondaryColor,
    '--aw-bg': theme.backgroundColor,
    '--aw-user-bubble': theme.userBubbleColor,
    '--aw-bot-bubble': theme.botBubbleColor,
    '--aw-text': theme.textColor,
  } as React.CSSProperties;

  useEffect(() => {
    // Scroll ONLY the messages list to its bottom — using scrollIntoView here
    // (even with block: 'nearest') can trigger the whole page to scroll when
    // the widget is first mounted below the fold, yanking the viewport to
    // the preview section. Setting scrollTop on the parent avoids that.
    const parent = bottomRef.current?.parentElement;
    if (parent) parent.scrollTop = parent.scrollHeight;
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
          {!alwaysOpen && (
            <div className="flex items-center gap-1">
              <button onClick={handleMinimize} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
                <MinusIcon color="currentColor" />
              </button>
              <button onClick={handleClose} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
                <CloseIcon color="currentColor" size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ maxHeight: messagesMaxHeight }}>
          {displayMessages.length === 0 && !theme.welcomeMessage && (
            <p className="text-center text-sm opacity-50 py-6">How can I help?</p>
          )}
          {displayMessages.map((msg, i) => {
            const isUser = msg.role === 'user';
            const avatar = !isUser && (
              theme.avatarUrl
                ? <img src={theme.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                : <div
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--aw-primary)', color: 'var(--aw-text)' }}
                  >
                    {theme.botName?.[0]?.toUpperCase()}
                  </div>
            );
            return (
              <div key={i} className={`flex items-end gap-2 aw-fade-in ${isUser ? 'justify-end' : ''}`}>
                {avatar}
                <div className={`max-w-[80%]`}>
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
                        // Bouncing dots only — the AI service used to emit
                        // status labels like "Looking through your knowledge…"
                        // but those leaked internal RAG steps to end visitors
                        // (D2C product, not admin-only preview). Killed at the
                        // source; the dots stay for perceived responsiveness.
                        <span className="flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-current aw-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current aw-bounce [animation-delay:0.15s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-current aw-bounce [animation-delay:0.3s]" />
                        </span>
                      ) : null
                    )}
                  </div>
                  {(() => {
                    // Server sends these only for PWA bots: what the answer drew on
                    const sources = (msg as { sources?: { type: string; name: string; detail?: string; url?: string }[] }).sources;
                    if (isUser || !sources?.length || (streaming && i === displayMessages.length - 1)) return null;
                    const chipClass = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] max-w-[220px] truncate opacity-80';
                    const chipStyle = { borderColor: 'var(--aw-primary)', color: 'var(--aw-text)' };
                    return (
                      <div className="flex flex-wrap gap-1 mt-1.5 ml-1" aria-label="Sources">
                        {sources.map((src, k) => {
                          const inner = (
                            <>
                              <span aria-hidden>{src.type === 'sheet' ? '▦' : src.type === 'website' ? '⌂' : '▤'}</span>
                              <span className="truncate">{src.name}</span>
                            </>
                          );
                          const title = src.detail ? `${src.name} — ${src.detail}` : src.name;
                          return src.url ? (
                            <a key={k} href={src.url} target="_blank" rel="noopener noreferrer" title={title} className={`${chipClass} hover:opacity-100 hover:underline`} style={chipStyle}>{inner}</a>
                          ) : (
                            <span key={k} title={title} className={chipClass} style={chipStyle}>{inner}</span>
                          );
                        })}
                      </div>
                    );
                  })()}
                  {msg.time && (
                    <div className={`mt-1 ${isUser ? 'text-right' : ''}`}>
                      <span className="text-[10px] opacity-40">{msg.time}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {/* Lead capture form — mirrors what widget-host shows on real sites so
              creators can test the form UX end-to-end from the dashboard. */}
          {shouldShowLead && leadCapture?.fields && leadCapture.fields.length > 0 && (
            <div
              className="rounded-xl p-3 mt-2"
              style={{ backgroundColor: 'var(--aw-bot-bubble)', color: 'var(--aw-text)' }}
            >
              <p className="text-xs font-semibold mb-1">{leadCapture.title || 'Leave your details'}</p>
              <p className="text-[11px] opacity-60 mb-3">Fill in what applies — we'll get back to you.</p>
              <form
                onSubmit={(e) => { e.preventDefault(); setLeadSubmitted(true); setLeadFields({}); }}
                className="space-y-2"
              >
                {leadCapture.fields.map((f) => (
                  <div key={f.key}>
                    <label className="text-[10px] opacity-70 block mb-0.5">
                      {f.label}{f.required && <span className="text-red-400"> *</span>}
                    </label>
                    {f.type === 'textarea' ? (
                      <textarea maxLength={500}
                        rows={2}
                        placeholder={f.placeholder}
                        value={leadFields[f.key] || ''}
                        onChange={(e) => setLeadFields((s) => ({ ...s, [f.key]: e.target.value }))}
                        required={f.required}
                        className="w-full bg-white/10 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none placeholder:opacity-40"
                        style={{ color: 'var(--aw-text)' }}
                      />
                    ) : f.type === 'select' ? (
                      <select
                        value={leadFields[f.key] || ''}
                        onChange={(e) => setLeadFields((s) => ({ ...s, [f.key]: e.target.value }))}
                        required={f.required}
                        className="w-full bg-white/10 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none"
                        style={{ color: 'var(--aw-text)' }}
                      >
                        <option value="">{f.placeholder || 'Select…'}</option>
                        {(f.options || []).map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : f.type === 'checkbox' ? (
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={!!leadFields[f.key]}
                          onChange={(e) => setLeadFields((s) => ({ ...s, [f.key]: e.target.checked ? 'yes' : '' }))}
                          required={f.required}
                        />
                        {f.placeholder || 'Yes'}
                      </label>
                    ) : (
                      <input maxLength={500}
                        type={f.type}
                        inputMode={inputModeFor(f.type)}
                        placeholder={f.placeholder}
                        value={leadFields[f.key] || ''}
                        onChange={(e) => setLeadFields((s) => ({ ...s, [f.key]: cleanLeadValue(f.type, e.target.value) }))}
                        required={f.required}
                        className="w-full bg-white/10 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs outline-none placeholder:opacity-40"
                        style={{ color: 'var(--aw-text)' }}
                      />
                    )}
                  </div>
                ))}
                <div className="flex gap-2 mt-1">
                  <button
                    type="submit"
                    className="flex-1 text-xs font-medium py-1.5 rounded-lg"
                    style={{ backgroundColor: 'var(--aw-primary)', color: 'var(--aw-text)' }}
                  >
                    Submit
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLeadSkipped(true); setLeadFields({}); }}
                    className="rounded-lg py-1.5 px-3 text-xs opacity-50 hover:opacity-80"
                    style={{ color: 'var(--aw-text)' }}
                  >
                    Skip
                  </button>
                </div>
              </form>
            </div>
          )}
          {leadSubmitted && (
            <div
              className="text-center text-xs py-2 rounded-lg"
              style={{ backgroundColor: 'var(--aw-bot-bubble)', color: 'var(--aw-text)', opacity: 0.85 }}
            >
              Thanks — we'll be in touch.
            </div>
          )}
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
              className="flex items-end gap-2 rounded-2xl px-4 py-2 bg-white/[0.06]"
            >
              <textarea maxLength={4000}
                rows={1}
                onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px`; }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type your message..."
                className="resize-none flex-1 bg-transparent text-sm placeholder:opacity-40 outline-none break-words [overflow-wrap:anywhere]"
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
