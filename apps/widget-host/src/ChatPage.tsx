import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { getSlug } from './getSlug';
import { getInstallPrompt, clearInstallPrompt } from './main';

const API_URL = import.meta.env.VITE_API_URL || 'https://api.augnovo.com/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface BotConfig {
  botId: string;
  apiKey: string;
  name?: string;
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
  chatAuth?: { enabled: boolean };
  pwa?: { iconUrl: string | null };
}

// slug "my-bot" → "My Bot"
function formatSlug(slug: string): string {
  return slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function resolveDisplayName(slug: string | null, config: BotConfig): string {
  if (slug) return formatSlug(slug);
  return config.name || config.theme.botName || 'Chat';
}

function injectFavicon(href: string) {
  let el = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'icon';
    document.head.appendChild(el);
  }
  el.href = href;
}

function svgFavicon(letter: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="6" fill="${color}"/>
    <text x="16" y="22" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="700" fill="white">${letter}</text>
  </svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function applyPWABranding(config: BotConfig, appName: string) {
  const iconUrl = config.pwa?.iconUrl || config.theme.avatarUrl || null;
  const primaryColor = config.theme.primaryColor || '#7C3AED';

  document.title = appName;
  document.body.style.backgroundColor = config.theme.backgroundColor || '#1A1A2E';

  const themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (themeMeta) themeMeta.content = primaryColor;

  const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]') as HTMLMetaElement | null;
  if (appleTitleMeta) appleTitleMeta.content = appName;

  // Inject favicon: use real icon if available, otherwise SVG initial letter.
  // Data URIs must be resized to ≤32px via canvas — browsers ignore large ones.
  if (iconUrl) {
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon) appleIcon.href = iconUrl;

    if (iconUrl.startsWith('data:')) {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 32; canvas.height = 32;
          canvas.getContext('2d')?.drawImage(img, 0, 0, 32, 32);
          injectFavicon(canvas.toDataURL('image/png'));
        } catch {
          injectFavicon(svgFavicon(appName[0]?.toUpperCase() || 'A', primaryColor));
        }
      };
      img.onerror = () => injectFavicon(svgFavicon(appName[0]?.toUpperCase() || 'A', primaryColor));
      img.src = iconUrl;
    } else {
      injectFavicon(iconUrl);
    }
  } else {
    injectFavicon(svgFavicon(appName[0]?.toUpperCase() || 'A', primaryColor));
  }

  const manifest = {
    name: appName,
    short_name: appName.length > 12 ? appName.slice(0, 12) : appName,
    description: `${appName} AI Chat`,
    theme_color: primaryColor,
    background_color: config.theme.backgroundColor || '#1A1A2E',
    display: 'standalone',
    orientation: 'portrait',
    scope: '/',
    start_url: '/',
    icons: iconUrl
      ? [
          { src: iconUrl, sizes: '192x192', type: 'image/png' },
          { src: iconUrl, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ]
      : [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
  };

  // Persist to CacheStorage via SW — the primary manifest is now served
  // server-side from the API (set in index.html inline script), so this
  // is a belt-and-suspenders cache for offline / repeat visits.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(reg => {
      reg.active?.postMessage({ type: 'SET_MANIFEST', manifest });
    });
  }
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

// Shown while the magic link token in the URL is being exchanged for a session
function VerifyingScreen({ theme, displayName, iconUrl }: { theme: BotConfig['theme']; displayName: string; iconUrl?: string | null }) {
  return (
    <div className="flex flex-col" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        {iconUrl ? (
          <img src={iconUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
            {displayName[0]?.toUpperCase()}
          </div>
        )}
        <h1 className="text-base font-semibold">{displayName}</h1>
      </div>
      <div className="flex-1 flex items-center justify-center gap-3">
        <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
        <p className="text-sm opacity-60">Signing you in…</p>
      </div>
    </div>
  );
}

// Shown when magic link was verified in a browser tab (not the installed PWA).
// Session is already stored in localStorage so opening the PWA logs them straight in.
function ReturnToAppScreen({ theme, displayName, iconUrl, appUrl }: {
  theme: BotConfig['theme']; displayName: string; iconUrl?: string | null; appUrl: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 px-8" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ backgroundColor: theme.primaryColor + '33' }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={theme.primaryColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
      <div className="text-center">
        <h1 className="text-lg font-semibold mb-2">You're signed in!</h1>
        <p className="text-sm opacity-60">Open the {displayName} app to start chatting. Your session is ready.</p>
      </div>
      <a
        href={appUrl}
        className="px-6 py-3 rounded-full text-sm font-semibold text-white"
        style={{ backgroundColor: theme.primaryColor }}
      >
        Open {displayName}
      </a>
      <p className="text-xs opacity-40 text-center">Or close this tab and switch back to the app on your home screen.</p>
    </div>
  );
}

function LoginScreen({
  config,
  slug,
  onAuthenticated,
  installPrompt,
  onInstall,
}: {
  config: BotConfig;
  slug: string;
  onAuthenticated: (token: string) => void;
  installPrompt?: any;
  onInstall?: () => void;
}) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const { theme } = config;
  const displayName = resolveDisplayName(slug ?? null, config);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/widget/chat-auth/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), slug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Something went wrong');
      setSent(true);
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        {config.pwa?.iconUrl ? (
          <img src={config.pwa.iconUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
            {displayName[0]?.toUpperCase()}
          </div>
        )}
        <div className="flex-1">
          <h1 className="text-base font-semibold">{displayName}</h1>
          <p className="text-xs opacity-60">Sign in to continue</p>
        </div>
        {installPrompt && onInstall && (
          <button
            onClick={onInstall}
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium shrink-0"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>
            </svg>
            Install App
          </button>
        )}
      </div>

      <div className="flex-1 flex items-center justify-center px-6">
        <div className="w-full max-w-sm">
          {sent ? (
            <div className="text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center mx-auto">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-green-400">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </div>
              <p className="text-white font-medium">Check your inbox</p>
              <p className="text-sm opacity-60">
                We sent a sign-in link to <strong className="opacity-90">{email}</strong>.<br />
                Click it to open this chat.
              </p>
              <button
                onClick={() => { setSent(false); setEmail(''); }}
                className="text-xs opacity-40 hover:opacity-70 transition-opacity mt-2"
              >
                Use a different email
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <p className="text-sm opacity-60 mb-4">
                  Enter your work email and we'll send you a sign-in link.
                </p>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@yourcompany.com"
                  required
                  autoFocus
                  className="w-full rounded-xl px-4 py-3 text-sm outline-none bg-white/[0.08] placeholder:opacity-40"
                  style={{ color: theme.textColor, border: '1px solid rgba(255,255,255,0.15)' }}
                />
              </div>
              {error && <p className="text-red-400 text-xs">{error}</p>}
              <button
                type="submit"
                disabled={loading || !email.trim()}
                className="w-full py-3 rounded-xl text-sm font-semibold disabled:opacity-40 transition-opacity"
                style={{ backgroundColor: theme.primaryColor, color: '#fff' }}
              >
                {loading ? 'Sending…' : 'Send sign-in link'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const slug = getSlug();
  const [config, setConfig] = useState<BotConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [sessionId] = useState(() => `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const [chatToken, setChatToken] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifiedInBrowser, setVerifiedInBrowser] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isIframe = window.self !== window.top;

  // beforeinstallprompt is captured at module load in main.tsx (fires before React
  // mounts). Poll once on mount and also listen for late fires (e.g. first visit).
  useEffect(() => {
    const already = getInstallPrompt();
    if (already) setInstallPrompt(already);

    const handler = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => { setInstalled(true); setInstallPrompt(null); });
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    // prompt() is synchronous in older Chrome (use userChoice), async in Chrome 119+
    // (returns { userChoice: 'accepted' | 'dismissed' } directly).
    const p = installPrompt as any;
    const result = await p.prompt();
    const outcome = result?.userChoice ?? (await p.userChoice)?.outcome;
    if (outcome === 'accepted') setInstalled(true);
    setInstallPrompt(null);
    clearInstallPrompt();
  };

  // On load: try to restore a stored session token, and handle ?magic= param
  useEffect(() => {
    if (!slug) { setConfigError('Bot not found.'); return; }

    // Check for a magic link token in the URL
    const params = new URLSearchParams(window.location.search);
    const magicToken = params.get('magic');

    fetch(`${API_URL}/widget/slug/${slug}/config`)
      .then(r => {
        if (!r.ok) throw new Error('Bot not found');
        return r.json();
      })
      .then(async (data) => {
        setConfig(data);
        applyPWABranding(data, resolveDisplayName(slug, data));

        if (!data.chatAuth?.enabled || isIframe) return;

        // Magic link in URL takes priority — exchange it for a session token
        if (magicToken) {
          // Remove the token from the URL bar immediately so it can't be copied/shared
          const clean = new URL(window.location.href);
          clean.searchParams.delete('magic');
          window.history.replaceState({}, '', clean.toString());

          setVerifying(true);
          try {
            const res = await fetch(`${API_URL}/widget/chat-auth/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: magicToken }),
            });
            const result = await res.json();
            if (!res.ok) throw new Error(result.message || 'Link expired or already used');
            localStorage.setItem(`augnovo_chat_token_${slug}`, result.token);
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
            if (!isStandalone && !isIframe) {
              // Verified in browser tab — session is saved, prompt user to return to PWA
              setVerifiedInBrowser(true);
            } else {
              setChatToken(result.token);
            }
          } catch (err: any) {
            setVerifyError(err.message || 'Sign-in failed. Please request a new link.');
          } finally {
            setVerifying(false);
          }
          return;
        }

        // No magic token — check for an existing session
        try {
          const stored = localStorage.getItem(`augnovo_chat_token_${slug}`);
          if (stored) setChatToken(stored);
        } catch {
          // localStorage blocked (private mode, storage quota) — just show auth form
        }
      })
      .catch(() => setConfigError('Bot not found.'));
  }, [slug, isIframe]);

  // Scroll to bottom when messages update — wrapped in rAF so DOM is settled
  // after React render before we issue the scroll command.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (bottomRef.current) {
        // block:'nearest' only scrolls the minimum needed — won't over-scroll
        // if the bottom is already in view (e.g. streaming chunks that are visible)
        bottomRef.current.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'nearest' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [messages]);

  // Keep --app-height in sync with the visual viewport (shrinks when keyboard opens).
  // Debounced to 50ms — keyboard animation fires 60+ resize events/sec which would
  // cause React to re-render on every frame and create competing scroll commands.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const apply = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      const kbHeight = Math.max(0, window.innerHeight - h);
      document.documentElement.style.setProperty('--app-height', `${h}px`);
      document.documentElement.style.setProperty('--keyboard-height', `${kbHeight}px`);
    };

    const debounced = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(apply, 50);
    };

    apply();
    window.visualViewport?.addEventListener('resize', debounced);
    window.visualViewport?.addEventListener('scroll', apply);
    return () => {
      if (timer) clearTimeout(timer);
      window.visualViewport?.removeEventListener('resize', debounced);
      window.visualViewport?.removeEventListener('scroll', apply);
    };
  }, []);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || !config) return;

    // Cancel any in-flight stream before starting a new one
    abortRef.current?.abort();

    setInput('');
    setStreaming(true);
    setMessages(m => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);

    // Re-focus input so user can type the next message immediately
    setTimeout(() => inputRef.current?.focus(), 0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const body: Record<string, unknown> = {
        question: q,
        apiKey: config.apiKey,
        sessionId,
        history: messages.slice(-8),
      };
      if (chatToken) body.chatToken = chatToken;

      const res = await fetch(`${API_URL}/widget/${config.botId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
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
              setMessages(m => {
                const updated = [...m];
                updated[updated.length - 1] = { role: 'assistant', content: fullText };
                return updated;
              });
            } else if (parsed.error && !fullText) {
              setMessages(m => {
                const updated = [...m];
                updated[updated.length - 1] = { role: 'assistant', content: 'Something went wrong. Please try again.' };
                return updated;
              });
            }
          } catch {}
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      // Token expired — clear it and force re-login
      if (err?.status === 401 || err?.message?.includes('401')) {
        if (slug) localStorage.removeItem(`augnovo_chat_token_${slug}`);
        setChatToken(null);
        return;
      }
      setMessages(m => {
        const updated = [...m];
        updated[updated.length - 1] = { role: 'assistant', content: 'Something went wrong. Please try again.' };
        return updated;
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setStreaming(false);
      }
    }
  };

  if (configError) {
    return (
      <div className="flex items-center justify-center bg-gray-950 text-white" style={{ height: 'var(--app-height, 100dvh)' }}>
        <p className="text-lg opacity-60">{configError}</p>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="flex items-center justify-center bg-gray-950" style={{ height: 'var(--app-height, 100dvh)' }}>
        <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
      </div>
    );
  }

  // Exchanging magic token
  const displayName = resolveDisplayName(slug, config);
  const brandIconUrl = config.pwa?.iconUrl || null;
  const appUrl = `${window.location.protocol}//${window.location.host}`;
  if (verifying) return <VerifyingScreen theme={config.theme} displayName={displayName} iconUrl={brandIconUrl} />;
  if (verifiedInBrowser) return <ReturnToAppScreen theme={config.theme} displayName={displayName} iconUrl={brandIconUrl} appUrl={appUrl} />;

  // Magic link already used / expired
  if (verifyError) {
    return (
      <LoginScreen
        config={config}
        slug={slug!}
        onAuthenticated={token => setChatToken(token)}
        installPrompt={installPrompt}
        onInstall={handleInstall}
      />
    );
  }

  // Direct browser access (not embedded via script)
  if (!isIframe) {
    // chatAuth ON → show login gate
    if (config.chatAuth?.enabled && !chatToken) {
      return (
        <LoginScreen
          config={config}
          slug={slug!}
          onAuthenticated={token => setChatToken(token)}
        />
      );
    }
    // chatAuth OFF → block entirely, only accessible via embed script
    if (!config.chatAuth?.enabled) {
      return (
        <div className="flex items-center justify-center bg-gray-950" style={{ height: 'var(--app-height, 100dvh)' }}>
          <div className="text-center max-w-md px-6">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 flex items-center justify-center mx-auto mb-5">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
            </div>
            <h1 className="text-white text-xl font-bold mb-2">Access Restricted</h1>
            <p className="text-gray-400 text-sm leading-relaxed mb-6">This chatbot is only available on verified websites. It cannot be accessed directly through a browser.</p>
            <a href="https://augnovo.com" target="_blank" rel="noopener noreferrer" className="text-indigo-400 text-sm hover:underline">
              Learn more about Augnovo
            </a>
          </div>
        </div>
      );
    }
  }

  const { theme } = config;

  return (
    <div className="flex flex-col" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        {brandIconUrl ? (
          <img src={brandIconUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
        ) : (
          <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
            {displayName[0]?.toUpperCase()}
          </div>
        )}
        <div className="flex-1">
          <h1 className="text-base font-semibold">{displayName}</h1>
          <p className="text-xs opacity-70">Online</p>
        </div>
        {installPrompt && !installed && (
          <button
            onClick={handleInstall}
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium shrink-0"
            title="Install app"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>
            </svg>
            Install App
          </button>
        )}
      </div>

      <div ref={messagesRef} className="chat-messages flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <p className="text-center opacity-50 text-sm">{theme.welcomeMessage}</p>
          </div>
        )}
        {messages.map((msg, i) => {
          const isUser = msg.role === 'user';
          return (
            <div key={i} className={`aw-fade-in ${msg.content ? 'max-w-[75%]' : 'w-fit'} ${isUser ? 'ml-auto' : ''}`}>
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
                  !isUser && i === messages.length - 1 ? (
                    <span className="flex gap-1.5 items-center py-0.5">
                      <span className="w-2 h-2 rounded-full bg-current aw-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-2 h-2 rounded-full bg-current aw-bounce" style={{ animationDelay: '160ms' }} />
                      <span className="w-2 h-2 rounded-full bg-current aw-bounce" style={{ animationDelay: '320ms' }} />
                    </span>
                  ) : null
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="px-4 py-4 shrink-0 border-t border-white/10">
        <form
          onSubmit={e => { e.preventDefault(); sendMessage(); }}
          className="flex items-center gap-3 rounded-full px-5 py-3 bg-white/[0.06]"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Type your message..."
            className="flex-1 bg-transparent text-sm placeholder:opacity-40 outline-none"
            style={{ color: theme.textColor }}
            autoFocus
          />
          {streaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="w-9 h-9 rounded-full flex items-center justify-center transition-opacity hover:opacity-80"
              style={{ backgroundColor: theme.primaryColor }}
              title="Stop"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="white">
                <rect x="4" y="4" width="16" height="16" rx="2" />
              </svg>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-30 transition-opacity"
              style={{ backgroundColor: theme.primaryColor }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" />
              </svg>
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
