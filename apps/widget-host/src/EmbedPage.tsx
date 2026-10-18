import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, MotionConfig, LayoutGroup } from 'framer-motion';

// Motion vocabulary for the chat: a lively spring for things that appear,
// a softer one for things that resize. MotionConfig reducedMotion="user"
// turns the transforms off for visitors who asked their OS for less motion.
const SPRING = { type: 'spring', stiffness: 420, damping: 30, mass: 0.8 } as const;
const SOFT = { type: 'spring', stiffness: 260, damping: 26 } as const;
const reveal = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};
const rise = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: SPRING },
};
import BotMessage from './BotMessage';

// VITE_API_URL includes the `/api` segment — matches the convention used by
// apps/dashboard so the same GitHub secret works for both builds.
const API_URL = import.meta.env.VITE_API_URL || 'https://api.augnovo.com/api';

// Generate or retrieve a stable anonymous visitor ID
function getVisitorId(): string {
  const key = 'augnovo_vid';
  let vid = localStorage.getItem(key);
  if (!vid) {
    vid = `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, vid);
  }
  return vid;
}

function getDeviceType(): 'desktop' | 'mobile' | 'tablet' {
  const ua = navigator.userAgent;
  if (/tablet|ipad|playbook|silk/i.test(ua)) return 'tablet';
  if (/mobile|iphone|ipod|android.*mobile|windows phone/i.test(ua)) return 'mobile';
  return 'desktop';
}

function getBrowser(): string {
  const ua = navigator.userAgent;
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('Chrome/')) return 'Chrome';
  if (ua.includes('Safari/')) return 'Safari';
  if (ua.includes('Opera') || ua.includes('OPR/')) return 'Opera';
  return 'Other';
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  messageId?: string;
  feedback?: 'thumbs_up' | 'thumbs_down' | null;
  sources?: { type: 'document' | 'website' | 'sheet'; id: string; name: string; detail?: string; url?: string }[];
}

interface BotConfig {
  botId: string;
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
    position?: string;
    launcher?: 'bubble' | 'bar';
    launcherPrompts?: string[];
    launcherGlow?: boolean;
  };
  leadCapture?: {
    enabled?: boolean;
    askAfterMessages?: number;
    title?: string;
    fields?: { key: string; label: string; type: string; required: boolean; placeholder?: string; options?: string[] }[];
  };
  supportEmail?: string;
  branding?: boolean;
}


// What to say when the assistant produced nothing at all. Never leave an
// empty bubble — the visitor should know it is us, not them.
function unavailableMessage(status: number, supportEmail?: string | null): string {
  const contact = supportEmail ? ` If it's urgent, email ${supportEmail}.` : '';
  if (status === 402) return `This assistant has paused for now. Please try again later.${contact}`;
  if (status === 403) return `This assistant isn't available on this page.${contact}`;
  if (status === 429) return `A lot of messages are coming in at once. Please wait a moment and try again.${contact}`;
  return `We can't reach the assistant right now. Please try again in a moment.${contact}`;
}

// The composer grows with the text instead of scrolling it out of sight
// sideways. Enter sends, Shift+Enter starts a new line.
function useAutoGrow(value: string, max = 120) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }, [value, max]);
  return ref;
}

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

// Three glow hues derived from the brand colour, as "r g b" CSS variables
// (mirrors glowVars in public/loader.js so the bar and the composer match).
function glowVars(hex: string): Record<string, string> {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  let [r, g, b] = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [99, 102, 241];
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) { const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min); h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  const S = Math.max(0.6, s), L = Math.min(0.68, Math.max(0.5, l));
  const toRgb = (H: number) => { H = ((H % 360) + 360) % 360 / 360; const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q; const f = (t: number) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }; return [f(H + 1 / 3), f(H), f(H - 1 / 3)].map((v) => Math.round(v * 255)).join(' '); };
  return { '--aw-g1': toRgb(h), '--aw-g2': toRgb(h + 38), '--aw-g3': toRgb(h - 48) };
}

// Types each phrase, holds, deletes, moves on. Paused (last text kept) when
// `active` is false; a single phrase is typed once and left.
function useTypewriter(phrases: string[], active: boolean): string {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setText(phrases[0] || ''); return; }
    let phrase = 0, pos = 0, deleting = false, timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      const full = phrases[phrase % phrases.length] || '';
      if (!deleting) {
        pos++; setText(full.slice(0, pos));
        if (pos >= full.length) { if (phrases.length === 1) return; deleting = true; timer = setTimeout(tick, 1700); return; }
        timer = setTimeout(tick, 34 + Math.random() * 28);
      } else {
        pos--; setText(full.slice(0, pos));
        if (pos <= 0) { deleting = false; phrase++; timer = setTimeout(tick, 380); return; }
        timer = setTimeout(tick, 16);
      }
    };
    setText('');
    timer = setTimeout(tick, 500);
    return () => { if (timer) clearTimeout(timer); };
  }, [phrases, active]);
  return text;
}

export default function EmbedPage() {
  const [config, setConfig] = useState<BotConfig | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState('bottom-right');
  const [sessionId] = useState(() => {
    try {
      const stored = sessionStorage.getItem('augnovo:sessionId');
      if (stored) return stored;
      const id = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('augnovo:sessionId', id);
      return id;
    } catch {
      // Safari blocks sessionStorage in cross-origin iframes with ITP enabled
      return `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }
  });
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const stored = sessionStorage.getItem('augnovo:messages');
      return stored ? JSON.parse(stored) : [];
    } catch { return []; }
  });
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState('');
  const [composerFocused, setComposerFocused] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const staggerUntil = useRef(0);
  const lastOpenSeen = useRef(-1);
  // Ghost prompt typed into the empty composer (same lines as the launcher bar)
  const ghostPrompts = useMemo(() => {
    const list = (config?.theme?.launcherPrompts || []).filter((p: string) => p && p.trim());
    return list.length ? list : [config?.theme?.welcomeMessage || 'Hi! How can I help you today?'];
  }, [config]);
  const ghost = useTypewriter(ghostPrompts, !input && !composerFocused && !!config);
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  // Skip is separate from Submit so we can suppress the "Thanks — we'll be in
  // touch." toast when the visitor explicitly declined to leave details.
  const [leadSkipped, setLeadSkipped] = useState(false);
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadForm, setLeadForm] = useState<Record<string, string>>({});
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'augnovo:open') {
        // Replay the bubbles' entrance each time the panel opens — the
        // welcome bubble mounted while the iframe was hidden, so its first
        // run was never seen. Remount via key; stagger what is on screen.
        setIsOpen(true);
        setOpenCount((c) => c + 1);
        return;
      }
      if (e.data?.type !== 'augnovo:init') return;
      if (e.data.isRefresh) {
        try {
          sessionStorage.removeItem('augnovo:sessionId');
          sessionStorage.removeItem('augnovo:messages');
        } catch {}
        setMessages([]);
      }
      const key = e.data.key;
      const parentOrigin = e.data.origin || '';
      if (!key) return;
      setApiKey(key);
      if (e.data.position) setPosition(e.data.position);

      fetch(`${API_URL}/widget/embed/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key, origin: parentOrigin }),
      })
        .then((r) => {
          if (!r.ok) throw new Error('Unauthorized');
          return r.json();
        })
        .then((data) => {
          setConfig(data);
          // Use server's saved position (overrides data-position attribute)
          const serverPos = data.theme?.position || 'bottom-right';
          setPosition(serverPos);
          if (window.parent !== window) {
            window.parent.postMessage({
              type: 'augnovo:config',
              position: serverPos,
              color: data.theme?.primaryColor || '#6366f1',
              launcher: data.theme?.launcher || 'bubble',
              prompts: Array.isArray(data.theme?.launcherPrompts) ? data.theme.launcherPrompts : [],
              glow: data.theme?.launcherGlow !== false,
              botName: data.theme?.botName || data.name || '',
              avatarUrl: data.theme?.avatarUrl || '',
              textColor: data.theme?.textColor || '#ffffff',
              backgroundColor: data.theme?.backgroundColor || '#1a1a2e',
            }, '*');
          }
        })
        .catch(() => setError('Unauthorized'));
    };

    window.addEventListener('message', handler);

    // Signal to the parent page that React has mounted and we're ready to
    // receive augnovo:init. Fixes race condition on Safari where iframe.onload
    // fires before React's useEffect, causing the init message to be dropped.
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'augnovo:ready' }, '*');
    }

    return () => window.removeEventListener('message', handler);
  }, []);

  const hasOpened = useRef(false);
  useEffect(() => {
    if (isOpen) hasOpened.current = true;
    if (!hasOpened.current) return; // don't send closed on initial mount
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: isOpen ? 'augnovo:opened' : 'augnovo:closed' },
        '*',
      );
    }
  }, [isOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showLeadForm]);

  useEffect(() => {
    if (messages.length > 0) {
      try { sessionStorage.setItem('augnovo:messages', JSON.stringify(messages)); } catch {}
    }
  }, [messages]);

  const userMessageCount = messages.filter((m) => m.role === 'user').length;
  const shouldShowLead = config?.leadCapture?.enabled && !leadSubmitted && !leadSkipped && userMessageCount >= (config.leadCapture.askAfterMessages ?? 3);

  useEffect(() => {
    if (shouldShowLead && !showLeadForm) setShowLeadForm(true);
  }, [shouldShowLead, showLeadForm]);

  const [leadError, setLeadError] = useState('');
  const validateLead = (): string => {
    for (const [key, raw] of Object.entries(leadForm)) {
      const k = key.toLowerCase();
      const v = (raw || '').trim();
      if (!v) continue;
      if (/e-?mail/.test(k) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Please enter a valid email address';
      if (/phone|mobile|whatsapp|tel\b/.test(k) && !/^\+?\d{7,15}$/.test(v.replace(/[\s\-().]/g, ''))) return 'Please enter a valid phone number (7 to 15 digits)';
    }
    return '';
  };

  const submitLead = async () => {
    if (!config || !Object.values(leadForm).some((v) => v.trim())) return;
    const problem = validateLead();
    if (problem) { setLeadError(problem); return; }
    setLeadError('');
    try {
      await fetch(`${API_URL}/widget/${config.botId}/lead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: leadForm, apiKey, sessionId }),
      });
    } catch {}
    setLeadSubmitted(true);
    setShowLeadForm(false);
  };

  const submitFeedback = useCallback(async (index: number, feedback: 'thumbs_up' | 'thumbs_down') => {
    if (!config) return;
    let newFeedback: 'thumbs_up' | 'thumbs_down' | null = null;
    setMessages((m) => {
      const updated = [...m];
      // Toggle: clicking same button removes feedback, different button changes it
      newFeedback = updated[index].feedback === feedback ? null : feedback;
      updated[index] = { ...updated[index], feedback: newFeedback };
      return updated;
    });
    // Only call API when setting feedback, not when removing it
    if (newFeedback !== null) {
      try {
        await fetch(`${API_URL}/widget/${config.botId}/feedback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, feedback: newFeedback, apiKey }),
        });
      } catch {}
    }
  }, [config, sessionId, apiKey]);

  const composerRef = useAutoGrow(input);

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || streaming || !config) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);
    setStreaming(true);
    setStatus('');

    try {
      const res = await fetch(`${API_URL}/widget/${config.botId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q, apiKey, sessionId,
          history: messages.slice(-4),
          visitorId: getVisitorId(),
          pageUrl: window.parent !== window ? document.referrer : window.location.href,
          referrerUrl: document.referrer,
          deviceType: getDeviceType(),
          browser: getBrowser(),
        }),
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
            if (parsed.status) {
              setStatus(parsed.status);
            }
            if (parsed.content) {
              setStatus('');
              fullText += parsed.content;
              setMessages((m) => {
                const updated = [...m];
                updated[updated.length - 1] = { role: 'assistant', content: fullText };
                return updated;
              });
            } else if (Array.isArray(parsed.sources)) {
              // Sent only for PWA apps, right before [DONE]
              setMessages((m) => {
                const updated = [...m];
                const last = updated[updated.length - 1];
                if (last && last.role === 'assistant') updated[updated.length - 1] = { ...last, sources: parsed.sources };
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
      // A stream that ends with nothing in it leaves an empty bubble — say
      // something useful instead (non-2xx replies are JSON, never SSE).
      if (!fullText) setMessages((m) => {
        const updated = [...m];
        updated[updated.length - 1] = { role: 'assistant', content: unavailableMessage(res.status, config.supportEmail) };
        return updated;
      });
    } catch {
      setMessages((m) => {
        const updated = [...m];
        updated[updated.length - 1] = { role: 'assistant', content: unavailableMessage(0, config.supportEmail) };
        return updated;
      });
    } finally {
      setStreaming(false);
      setStatus('');
    }
  };

  const leadFields = config?.leadCapture?.fields || [
    { key: 'name', label: 'Name', type: 'text', required: false, placeholder: 'Your name' },
    { key: 'email', label: 'Email', type: 'email', required: false, placeholder: 'your@email.com' },
    { key: 'phone', label: 'Phone', type: 'tel', required: false, placeholder: 'Phone number' },
  ];

  if (!config && !error) return null;
  if (error) return null;

  const { theme } = config!;

  return (
    <MotionConfig reducedMotion="user">
    <motion.div
      key={openCount}
      variants={reveal} initial="hidden" animate="show"
      className="w-full h-full flex flex-col font-sans overflow-hidden rounded-2xl shadow-2xl"
      style={{ backgroundColor: theme.backgroundColor, color: theme.textColor }}
    >
        {/* Header */}
        <motion.div variants={rise} className="flex items-center justify-between px-4 py-3 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
          <div className="flex items-center gap-2">
            {/* The avatar breathes slowly — the one always-on sign of life */}
            <motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }} className="shrink-0">
              {theme.avatarUrl ? (
                <img src={theme.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">
                  {theme.botName?.[0]?.toUpperCase()}
                </div>
              )}
            </motion.div>
            <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING, delay: 0.12 }} className="text-sm font-semibold">{theme.botName}</motion.span>
          </div>
          <div className="flex items-center gap-1">
            <motion.button whileHover={{ scale: 1.15 }} whileTap={{ scale: 0.85 }} transition={SPRING} onClick={() => window.parent.postMessage({ type: 'augnovo:closed' }, '*')} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M5 12h14" /></svg>
            </motion.button>
            <motion.button whileHover={{ scale: 1.15, rotate: 90 }} whileTap={{ scale: 0.85 }} transition={SPRING} onClick={() => { setMessages([]); try { sessionStorage.removeItem('augnovo:messages'); sessionStorage.removeItem('augnovo:sessionId'); } catch {} window.parent.postMessage({ type: 'augnovo:closed' }, '*'); }} className="opacity-70 hover:opacity-100 p-1 transition-opacity">
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M18 6L6 18M6 6l12 12" /></svg>
            </motion.button>
          </div>
        </motion.div>

        {/* Messages — welcome message prepended as a real bot bubble so
            it stays visible after the visitor starts chatting. Not sent to
            the AI service; UI-only. */}
        <motion.div variants={rise} className="flex-1 overflow-y-auto p-4 space-y-3">
          <LayoutGroup>
          {(() => {
            const welcome = (theme.welcomeMessage || '').trim();
            const displayMessages = welcome
              ? [{ role: 'assistant' as const, content: welcome }, ...messages]
              : messages;
            // Messages present when the panel opened cascade in (45ms apart);
            // anything sent afterwards animates on its own, no delay.
            if (openCount !== lastOpenSeen.current) { lastOpenSeen.current = openCount; staggerUntil.current = displayMessages.length; }
            const realCount = messages.length;
            return displayMessages.map((msg, i) => {
            const isUser = msg.role === 'user';
            // "isLastBot" for streaming/typing purposes tracks the REAL last
            // bot message (not the injected welcome).
            const isLastBot = !isUser && i === displayMessages.length - 1 && realCount > 0;
            const showFeedback = !isUser && msg.content && !(streaming && isLastBot) && !(welcome && i === 0);
            const avatar = !isUser && (
              theme.avatarUrl
                ? <img src={theme.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                : <div
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: theme.primaryColor, color: theme.textColor }}
                  >
                    {theme.botName?.[0]?.toUpperCase()}
                  </div>
            );
            const delay = i < staggerUntil.current ? Math.min(i, 8) * 0.045 : 0;
            return (
              <motion.div
                key={`${openCount}-${i}`}
                layout="position"
                initial={{ opacity: 0, y: 14, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ ...SPRING, delay }}
                style={{ transformOrigin: isUser ? 'bottom right' : 'bottom left' }}
                className={`flex items-end gap-2 ${isUser ? 'justify-end' : ''}`}
              >
                {avatar}
                <div className={`max-w-[80%]`}>
                <motion.div
                  layout
                  transition={{ layout: { ...SOFT } }}
                  whileHover={{ scale: 1.01 }}
                  className={`rounded-xl px-3 py-2.5 text-sm leading-relaxed ${isUser ? 'rounded-br-sm' : 'rounded-bl-sm'}`}
                  style={{ backgroundColor: isUser ? theme.userBubbleColor : theme.botBubbleColor, color: theme.textColor, transformOrigin: isUser ? 'bottom right' : 'bottom left' }}
                >
                  {msg.content ? (
                    isUser ? <span className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{msg.content}</span> : <BotMessage content={msg.content} />
                  ) : streaming && isLastBot ? (
                    // Bouncing dots only — no status text. The AI service
                    // used to emit "Looking through your knowledge…" style
                    // labels; removed because this widget is customer-facing.
                    <motion.span className="flex gap-1 py-0.5" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING}>
                      {[0, 1, 2].map((d) => (
                        <motion.span key={d} className="w-1.5 h-1.5 rounded-full bg-current"
                          animate={{ y: [0, -5, 0], opacity: [0.4, 1, 0.4], scale: [1, 1.25, 1] }}
                          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay: d * 0.15 }} />
                      ))}
                    </motion.span>
                  ) : null}
                </motion.div>
                {!isUser && msg.sources && msg.sources.length > 0 && !(streaming && isLastBot) && (
                  <motion.div layout className="flex flex-wrap gap-1 mt-1.5 ml-1" aria-label="Sources" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}>
                    {msg.sources.map((src, k) => {
                      const inner = (
                        <>
                          <span aria-hidden>{src.type === 'sheet' ? '▦' : src.type === 'website' ? '⌂' : '▤'}</span>
                          <span className="truncate">{src.name}</span>
                        </>
                      );
                      const title = src.detail ? `${src.name} — ${src.detail}` : src.name;
                      const cls = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] max-w-[220px] truncate';
                      const style = { borderColor: `${theme.primaryColor}55`, color: theme.textColor, opacity: 0.8 };
                      const chip = { hidden: { opacity: 0, scale: 0.8, y: 4 }, show: { opacity: 1, scale: 1, y: 0, transition: SPRING } };
                      return src.url ? (
                        <motion.a variants={chip} whileHover={{ scale: 1.05, y: -1 }} key={k} href={src.url} target="_blank" rel="noopener noreferrer" title={title} className={`${cls} hover:underline`} style={style}>{inner}</motion.a>
                      ) : (
                        <motion.span variants={chip} key={k} title={title} className={cls} style={style}>{inner}</motion.span>
                      );
                    })}
                  </motion.div>
                )}
                {showFeedback && (
                  <motion.div layout className="flex gap-1 mt-1 ml-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }}>
                    <motion.button whileHover={{ scale: 1.2, y: -1 }} whileTap={{ scale: 0.8 }} transition={SPRING}
                      onClick={() => submitFeedback(welcome ? i - 1 : i, 'thumbs_up')}
                      className={`p-1 rounded transition-opacity ${msg.feedback === 'thumbs_up' ? 'opacity-100' : 'opacity-30 hover:opacity-70'}`}
                      title="Helpful"
                    >
                      <svg width={12} height={12} viewBox="0 0 24 24" fill={msg.feedback === 'thumbs_up' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2}>
                        <path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14zM7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
                      </svg>
                    </motion.button>
                    <motion.button whileHover={{ scale: 1.2, y: 1 }} whileTap={{ scale: 0.8 }} transition={SPRING}
                      onClick={() => submitFeedback(welcome ? i - 1 : i, 'thumbs_down')}
                      className={`p-1 rounded transition-opacity ${msg.feedback === 'thumbs_down' ? 'opacity-100' : 'opacity-30 hover:opacity-70'}`}
                      title="Not helpful"
                    >
                      <svg width={12} height={12} viewBox="0 0 24 24" fill={msg.feedback === 'thumbs_down' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2}>
                        <path d="M10 15v4a3 3 0 003 3l4-9V2H5.72a2 2 0 00-2 1.7l-1.38 9a2 2 0 002 2.3H10zM17 2h2.67A2.31 2.31 0 0122 4v7a2.31 2.31 0 01-2.33 2H17" />
                      </svg>
                    </motion.button>
                  </motion.div>
                )}
                </div>
              </motion.div>
            );
          });
          })()}
          <AnimatePresence initial={false}>
          {showLeadForm && (
            <motion.div
              key="lead-form"
              initial={{ opacity: 0, height: 0, scale: 0.96 }}
              animate={{ opacity: 1, height: 'auto', scale: 1 }}
              exit={{ opacity: 0, height: 0, scale: 0.96 }}
              transition={SOFT}
              style={{ overflow: 'hidden', transformOrigin: 'top left' }}
            >
            <div className="rounded-xl p-3 space-y-2" style={{ backgroundColor: theme.botBubbleColor }}>
              <p className="text-xs opacity-70">{config?.leadCapture?.title || 'Want us to follow up? Leave your details (optional)'}</p>
              {leadFields.map((field) => {
                const cls = "w-full bg-white/10 rounded-lg px-3 py-1.5 text-xs outline-none placeholder:opacity-40";
                switch (field.type) {
                  case 'textarea':
                    return <textarea maxLength={500} key={field.key} placeholder={field.placeholder || field.label} value={leadForm[field.key] || ''} onChange={(e) => setLeadForm((f) => ({ ...f, [field.key]: e.target.value }))} rows={2} className={cls + ' resize-none'} style={{ color: theme.textColor }} />;
                  case 'select':
                    return (
                      <select key={field.key} value={leadForm[field.key] || ''} onChange={(e) => setLeadForm((f) => ({ ...f, [field.key]: e.target.value }))} className={cls} style={{ color: theme.textColor }}>
                        <option value="">{field.placeholder || field.label}</option>
                        {(field.options || []).map((opt: string) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    );
                  case 'checkbox':
                    return (
                      <label key={field.key} className="flex items-center gap-2 text-xs" style={{ color: theme.textColor }}>
                        <input type="checkbox" checked={leadForm[field.key] === 'true'} onChange={(e) => setLeadForm((f) => ({ ...f, [field.key]: e.target.checked ? 'true' : 'false' }))} />
                        {field.label}
                      </label>
                    );
                  default:
                    return <input maxLength={500} key={field.key} type={field.type || 'text'} inputMode={inputModeFor(field.type)} placeholder={field.placeholder || field.label} value={leadForm[field.key] || ''} onChange={(e) => setLeadForm((f) => ({ ...f, [field.key]: cleanLeadValue(field.type, e.target.value) }))} className={cls} style={{ color: theme.textColor }} />;
                }
              })}
              {leadError && <p className="text-[11px] text-red-300">{leadError}</p>}
              <div className="flex gap-2">
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} transition={SPRING} onClick={submitLead} className="flex-1 rounded-lg py-1.5 text-xs font-medium" style={{ backgroundColor: theme.primaryColor, color: theme.textColor }}>Submit</motion.button>
                <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} transition={SPRING} onClick={() => { setShowLeadForm(false); setLeadSkipped(true); }} className="rounded-lg py-1.5 px-3 text-xs opacity-50 hover:opacity-80">Skip</motion.button>
              </div>
            </div>
            </motion.div>
          )}
          </AnimatePresence>
          <div ref={bottomRef} />
          </LayoutGroup>
        </motion.div>

        {/* Input */}
        <motion.div variants={rise} className="px-3 py-3 shrink-0 border-t border-white/[0.08]">
          <motion.form
            layout
            animate={{ scale: composerFocused ? 1.015 : 1, y: composerFocused ? -2 : 0 }}
            transition={SPRING}
            onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
            className={`aw-composer relative flex items-end gap-2 rounded-2xl px-4 py-2 bg-white/[0.06] ${composerFocused && theme.launcherGlow !== false ? 'aw-glow' : ''}`}
            style={{ ...glowVars(theme.primaryColor), boxShadow: composerFocused ? 'inset 0 0 0 1px rgba(255,255,255,0.22), 0 8px 24px rgba(0,0,0,0.25)' : 'inset 0 0 0 1px rgba(255,255,255,0.06)', transformOrigin: 'bottom center' } as React.CSSProperties}
          >
            <span className="aw-aurora" aria-hidden="true"><span className="aw-aurora__wash"><i /></span><span className="aw-aurora__rim"><i /></span></span>
            <div className="relative flex-1 min-w-0">
              <textarea
                ref={composerRef}
                maxLength={4000}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => setComposerFocused(true)}
                onBlur={() => setComposerFocused(false)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                placeholder={composerFocused || input ? 'Type your message...' : ''}
                className="w-full bg-transparent text-sm placeholder:opacity-40 outline-none resize-none py-1.5 leading-snug break-words [overflow-wrap:anywhere]"
                style={{ color: theme.textColor }}
                disabled={streaming}
              />
              {/* Ghost prompt: types the launcher prompts while the box is empty and unfocused */}
              {!input && !composerFocused && (
                <span className="pointer-events-none absolute left-0 top-1.5 text-sm opacity-60 whitespace-nowrap overflow-hidden max-w-full [mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]" aria-hidden="true">
                  {ghost}<span className="aw-caret" />
                </span>
              )}
            </div>
            <motion.button
              type="submit" disabled={streaming || !input.trim()}
              animate={input.trim() && !streaming ? { scale: [0.9, 1.14, 1], opacity: 1 } : { scale: 0.92, opacity: 0.45 }}
              whileHover={input.trim() && !streaming ? { scale: 1.1 } : undefined}
              whileTap={input.trim() && !streaming ? { scale: 0.88 } : undefined}
              transition={SPRING}
              className="relative w-7 h-7 mb-1 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.primaryColor }}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.5}><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" /></svg>
            </motion.button>
          </motion.form>
          {config!.supportEmail && (
            <div className="text-center mt-1">
              <a href={`mailto:${config!.supportEmail}`} className="text-[10px] opacity-40 hover:opacity-70 transition-opacity">Need help? Email {config!.supportEmail}</a>
            </div>
          )}
          {config!.branding && (
            <div className="text-center mt-1">
              <a href="https://augnovo.com" target="_blank" rel="noopener noreferrer" className="text-[10px] opacity-30 hover:opacity-60 transition-opacity">
                Powered by Augnovo
              </a>
            </div>
          )}
        </motion.div>
    </motion.div>
    </MotionConfig>
  );
}
