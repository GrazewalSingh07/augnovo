import { useState, useRef, useEffect } from 'react';
import BotMessage from './BotMessage';
import { getSlug } from './getSlug';
import { getInstallPrompt, clearInstallPrompt, waitForInstallPrompt } from './main';

const API_URL = import.meta.env.VITE_API_URL || 'https://api.augnovo.com/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** What the answer drew on — the server sends these for PWA apps only */
  sources?: { type: 'document' | 'website' | 'sheet'; id: string; name: string; detail?: string; url?: string }[];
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
  // theme.botName is what the client sets in the dashboard "Chatbot Name" field — always prefer it
  return config.theme.botName || config.name || (slug ? formatSlug(slug) : 'Chat');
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


function applyPWABranding(config: BotConfig, appName: string) {
  const iconUrl = config.pwa?.iconUrl || config.theme.avatarUrl || null;
  const primaryColor = config.theme.primaryColor || '#7C3AED';

  document.title = appName;
  document.body.style.backgroundColor = config.theme.backgroundColor || '#1A1A2E';

  const themeMeta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  if (themeMeta) themeMeta.content = primaryColor;

  const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]') as HTMLMetaElement | null;
  if (appleTitleMeta) appleTitleMeta.content = appName;

  const DEFAULT_ICON = '/logo.png';

  // Inject favicon: use bot's custom icon if available, otherwise Augnovo logo.
  // Data URIs must be resized via canvas — browsers ignore large ones as favicons.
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
          injectFavicon(DEFAULT_ICON);
        }
      };
      img.onerror = () => injectFavicon(DEFAULT_ICON);
      img.src = iconUrl;
    } else {
      injectFavicon(iconUrl);
    }
  } else {
    injectFavicon(DEFAULT_ICON);
  }

}


// Shown when the email+bot already has an active session on another device
function DeviceConflictScreen({
  theme,
  displayName,
  iconUrl,
  deviceLabel,
  onForceLogin,
  onCancel,
  loading,
}: {
  theme: BotConfig['theme'];
  displayName: string;
  iconUrl?: string | null;
  deviceLabel: string;
  onForceLogin: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  return (
    <div className="flex flex-col" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        <img src={iconUrl || '/logo.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
        <h1 className="text-base font-semibold">{displayName}</h1>
      </div>
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="w-full max-w-sm space-y-5 text-center">
          <div className="w-14 h-14 rounded-full bg-white/10 flex items-center justify-center mx-auto">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>
            </svg>
          </div>
          <div>
            <p className="font-semibold text-base mb-1">Already signed in</p>
            <p className="text-sm opacity-60">You're currently logged in on <span className="opacity-90 font-medium">{deviceLabel}</span>. Only one device can be active at a time.</p>
          </div>
          <div className="space-y-3 pt-1">
            <button
              onClick={onForceLogin}
              disabled={loading}
              className="w-full py-3 rounded-xl text-sm font-semibold disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
              style={{ backgroundColor: theme.primaryColor, color: '#fff' }}
            >
              {loading ? (
                <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin inline-block" /> Signing in…</>
              ) : 'Log out from there, sign in here'}
            </button>
            <button
              onClick={onCancel}
              disabled={loading}
              className="w-full py-2.5 rounded-xl text-sm opacity-50 hover:opacity-80 transition-opacity"
            >
              Stay logged in on {deviceLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Shown while the magic link token in the URL is being exchanged for a session
function VerifyingScreen({ theme, displayName, iconUrl }: { theme: BotConfig['theme']; displayName: string; iconUrl?: string | null }) {
  return (
    <div className="flex flex-col" style={{ height: 'var(--app-height, 100dvh)', backgroundColor: theme.backgroundColor, color: theme.textColor }}>
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        <img src={iconUrl || '/logo.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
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
  onShowIosPrompt,
}: {
  config: BotConfig;
  slug: string;
  onAuthenticated: (token: string) => void;
  installPrompt?: any;
  onInstall?: () => void;
  onShowIosPrompt?: () => void;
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
        {(config.theme.avatarUrl || config.pwa?.iconUrl)
          ? <img src={config.theme.avatarUrl || config.pwa?.iconUrl || ''} alt="" className="w-9 h-9 rounded-full object-cover" />
          : <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">{displayName[0]?.toUpperCase()}</div>
        }
        <div className="flex-1">
          <h1 className="text-base font-semibold">{displayName}</h1>
          <p className="text-xs opacity-60">Sign in to continue</p>
        </div>
        {(installPrompt || onShowIosPrompt || onInstall) && (
          <button
            onClick={onInstall ?? onShowIosPrompt}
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
          ) : error && error.toLowerCase().includes('not authorized') ? (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-red-500/15 flex items-center justify-center mx-auto">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-400">
                  <circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/>
                </svg>
              </div>
              <div>
                <p className="text-white font-semibold text-base mb-1">Not authorized</p>
                <p className="text-sm opacity-60">
                  <strong className="opacity-90">{email}</strong> is not allowed to access this chat.<br />
                  Please use your work email or contact the administrator.
                </p>
              </div>
              <button
                onClick={() => { setError(''); setEmail(''); }}
                className="text-xs opacity-50 hover:opacity-80 transition-opacity"
              >
                Try a different email
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <p className="text-sm opacity-60 mb-4">
                  Enter your work email and we'll send you a sign-in link.
                </p>
                <input maxLength={200}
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
  const [pendingMagicToken, setPendingMagicToken] = useState<string | null>(null);
  const [conflictDevice, setConflictDevice] = useState<string | null>(null);
  const [forceLoginLoading, setForceLoginLoading] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(() => !!localStorage.getItem('pwa_installed'));
  const [installing, setInstalling] = useState(false);
  const [showIosPrompt, setShowIosPrompt] = useState(false);
  const [installHint, setInstallHint] = useState(false);

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalonePwa = window.matchMedia('(display-mode: standalone)').matches;
  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const isDesktop = !isIOS && !/Android/i.test(navigator.userAgent);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const isIframe = window.self !== window.top;

  // beforeinstallprompt is captured at module load in main.tsx (fires before React
  // mounts). Poll once on mount and also listen for late fires (e.g. first visit).
  useEffect(() => {
    const already = getInstallPrompt();
    if (already) setInstallPrompt(already);

    const handler = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => {
      localStorage.setItem('pwa_installed', '1');
      setInstalled(true);
      setInstalling(false);
      setInstallPrompt(null);
    });
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    // Get existing prompt or wait up to 1.5s for Chrome to fire it
    // (Chrome 124+ fires beforeinstallprompt after first user interaction —
    // the button click itself is that interaction, event fires within ms)
    const prompt = installPrompt || await waitForInstallPrompt(1500);

    if (prompt) {
      const p = prompt as any;
      try {
        const result = await p.prompt();
        const outcome = result?.userChoice ?? (await p.userChoice)?.outcome;
        if (outcome === 'accepted') {
          setInstalling(true);
        }
      } catch { /* prompt already used */ }
      setInstallPrompt(null);
      clearInstallPrompt();
    } else if (isIOS) {
      setShowIosPrompt(true);
    } else {
      // Chrome cooldown on this profile — guide to menu
      setInstallHint(true);
      setTimeout(() => setInstallHint(false), 8000);
    }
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
            if (result.conflict) {
              // Already logged in on another device — show conflict screen
              setPendingMagicToken(magicToken);
              setConflictDevice(result.deviceLabel || 'another device');
              setVerifying(false);
              return;
            }
            localStorage.setItem(`augnovo_chat_token_${slug}`, result.token);
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
            if (!isStandalone && !isIframe) {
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
          if (stored) {
            // Decode JWT exp claim without a library — reject if already expired
            try {
              const payload = JSON.parse(atob(stored.split('.')[1]));
              if (payload.exp && payload.exp * 1000 > Date.now()) {
                setChatToken(stored);
              } else {
                localStorage.removeItem(`augnovo_chat_token_${slug}`);
              }
            } catch {
              setChatToken(stored); // malformed JWT — let the server reject it
            }
          }
        } catch {
          // localStorage blocked (private mode, storage quota) — just show auth form
        }
      })
      .catch(() => setConfigError('Bot not found.'));
  }, [slug, isIframe]);

  // Periodically check if the chat token has expired and auto-logout if so.
  // Runs every 60 seconds so the user isn't mid-session when the token silently dies.
  useEffect(() => {
    if (!chatToken || !slug) return;
    const check = () => {
      try {
        const payload = JSON.parse(atob(chatToken.split('.')[1]));
        if (payload.exp && payload.exp * 1000 <= Date.now()) {
          localStorage.removeItem(`augnovo_chat_token_${slug}`);
          setChatToken(null);
        }
      } catch { /* malformed token, let server handle */ }
    };
    const interval = setInterval(check, 60_000);
    return () => clearInterval(interval);
  }, [chatToken, slug]);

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
    let rafId: ReturnType<typeof requestAnimationFrame> | null = null;

    const apply = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      const kbHeight = Math.max(0, window.innerHeight - h);
      document.documentElement.style.setProperty('--app-height', `${h}px`);
      document.documentElement.style.setProperty('--keyboard-height', `${kbHeight}px`);
    };

    // rAF batches updates to one per frame (~16ms) — fast enough to track
    // keyboard animation without causing React re-renders on every event.
    const rafApply = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(apply);
    };

    apply();
    window.visualViewport?.addEventListener('resize', rafApply);
    window.visualViewport?.addEventListener('scroll', rafApply);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.visualViewport?.removeEventListener('resize', rafApply);
      window.visualViewport?.removeEventListener('scroll', rafApply);
    };
  }, []);

  const sendMessage = async () => {
    const q = input.trim();
    if (!q || !config || streaming) return;

    setInput('');
    setStreaming(true);
    setMessages(m => [...m, { role: 'user', content: q }, { role: 'assistant', content: '' }]);

    try {
      const body: Record<string, unknown> = {
        question: q,
        apiKey: config.apiKey,
        sessionId,
        // Exclude empty/partial assistant messages from history
        history: messages.filter(m => m.content.trim()).slice(-8),
      };
      if (chatToken) body.chatToken = chatToken;

      const res = await fetch(`${API_URL}/widget/${config.botId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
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
                const last = updated[updated.length - 1];
                updated[updated.length - 1] = { ...last, role: 'assistant', content: fullText };
                return updated;
              });
            } else if (Array.isArray(parsed.sources)) {
              // Sent just before [DONE]: what the answer actually drew on
              setMessages(m => {
                const updated = [...m];
                const last = updated[updated.length - 1];
                if (last && last.role === 'assistant') updated[updated.length - 1] = { ...last, sources: parsed.sources };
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
      setStreaming(false);
      setTimeout(() => inputRef.current?.focus(), 0);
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

  const handleForceLogin = async () => {
    if (!pendingMagicToken || !slug) return;
    setForceLoginLoading(true);
    try {
      const res = await fetch(`${API_URL}/widget/chat-auth/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pendingMagicToken, forceLogin: true }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || 'Sign-in failed. Please request a new link.');
      localStorage.setItem(`augnovo_chat_token_${slug}`, result.token);
      setConflictDevice(null);
      setPendingMagicToken(null);
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
      if (!isStandalone && !isIframe) {
        setVerifiedInBrowser(true);
      } else {
        setChatToken(result.token);
      }
    } catch (err: any) {
      setConflictDevice(null);
      setPendingMagicToken(null);
      setVerifyError(err.message || 'Sign-in failed. Please request a new link.');
    } finally {
      setForceLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    const token = chatToken;
    localStorage.removeItem(`augnovo_chat_token_${slug}`);
    setChatToken(null);
    if (token) {
      fetch(`${API_URL}/widget/chat-auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatToken: token }),
      }).catch(() => {});
    }
  };

  const displayName = resolveDisplayName(slug, config);
  const brandIconUrl = config.pwa?.iconUrl || null;
  const avatarUrl = config.theme.avatarUrl || brandIconUrl || null;
  const appUrl = `${window.location.protocol}//${window.location.host}`;

  if (installing) return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-4" style={{ backgroundColor: config.theme.backgroundColor || '#1A1A2E' }}>
      <img src={avatarUrl || '/logo.png'} alt="" className="w-16 h-16 rounded-2xl object-cover shadow-lg" />
      <p className="text-white font-semibold text-base">{displayName}</p>
      <div className="w-48 h-1.5 rounded-full overflow-hidden bg-white/20">
        <div className="h-full rounded-full bg-white" style={{ width: '40%', animation: 'pwa-progress 1.8s ease-in-out infinite' }} />
      </div>
      <p className="text-xs text-white opacity-50">Installing app…</p>
      <style>{`@keyframes pwa-progress{0%{transform:translateX(-200%) scaleX(1)}50%{transform:translateX(100%) scaleX(1.5)}100%{transform:translateX(300%) scaleX(1)}}`}</style>
    </div>
  );

  if (verifying) return <VerifyingScreen theme={config.theme} displayName={displayName} iconUrl={avatarUrl} />;
  if (conflictDevice) return (
    <DeviceConflictScreen
      theme={config.theme} displayName={displayName} iconUrl={avatarUrl}
      deviceLabel={conflictDevice}
      onForceLogin={handleForceLogin}
      onCancel={() => { setConflictDevice(null); setPendingMagicToken(null); }}
      loading={forceLoginLoading}
    />
  );
  if (verifiedInBrowser) return <ReturnToAppScreen theme={config.theme} displayName={displayName} iconUrl={avatarUrl} appUrl={appUrl} />;

  // Magic link already used / expired
  if (verifyError) {
    return (
      <LoginScreen
        config={config}
        slug={slug!}
        onAuthenticated={token => setChatToken(token)}
        installPrompt={installPrompt}
        onInstall={handleInstall}
        onShowIosPrompt={isIOS && isSafari && !isStandalonePwa ? () => setShowIosPrompt(true) : undefined}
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
          installPrompt={installPrompt}
          onInstall={handleInstall}
          onShowIosPrompt={isIOS && isSafari && !isStandalonePwa ? () => setShowIosPrompt(true) : undefined}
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
      {installHint && (
        <div className="text-white text-xs text-center px-4 py-2 shrink-0 flex items-center justify-center gap-2" style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}>
          <span>To install: Chrome menu</span>
          <span className="font-bold">⋮</span>
          <span>→ <strong>Install app</strong></span>
          <button onClick={() => setInstallHint(false)} className="ml-2 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}
      <div className="flex items-center gap-3 px-5 py-4 shrink-0" style={{ backgroundColor: theme.primaryColor }}>
        {avatarUrl
          ? <img src={avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
          : <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">{displayName[0]?.toUpperCase()}</div>
        }
        <div className="flex-1">
          <h1 className="text-base font-semibold">{displayName}</h1>
          <p className="text-xs opacity-70">Online</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* Already installed — show Open App */}
          {!isStandalonePwa && installed && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium"
              title="Open app"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/>
              </svg>
              Open App
            </a>
          )}
          {/* Android + Desktop — trigger native prompt if available, else show address-bar instructions */}
          {!isIOS && !isStandalonePwa && !installed && (
            <button
              onClick={handleInstall}
              className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium"
              title="Install app"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>
              </svg>
              Install App
            </button>
          )}
          {/* iOS Safari — manual instructions */}
          {isIOS && isSafari && !isStandalonePwa && !installed && (
            <button
              onClick={() => setShowIosPrompt(true)}
              className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium"
              title="Install app"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>
              </svg>
              Install App
            </button>
          )}
          {chatToken && config.chatAuth?.enabled && (
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-3 py-1.5 text-white text-xs font-medium"
              title="Sign out"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>
              </svg>
              Sign out
            </button>
          )}
        </div>
      </div>

      <div ref={messagesRef} className="chat-messages flex-1 overflow-y-auto p-5 space-y-4" style={{ paddingBottom: 'calc(5rem + var(--keyboard-height, 0px))' }}>
        {messages.length === 0 && (
          <div className="flex items-end gap-2">
            {avatarUrl
              ? <img src={avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
              : <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" style={{ backgroundColor: theme.primaryColor, color: theme.textColor }}>{displayName[0]?.toUpperCase()}</div>
            }
            <div className="max-w-[75%]">
              <div
                className="rounded-2xl rounded-bl-sm px-4 py-3 text-sm leading-relaxed"
                style={{ backgroundColor: theme.botBubbleColor, color: theme.textColor }}
              >
                {(theme.welcomeMessage || 'Hi! How can I help you today?').replace('{name}', displayName)}
              </div>
            </div>
          </div>
        )}
        {messages.map((msg, i) => {
          const isUser = msg.role === 'user';
          const botAvatar = !isUser && (
            avatarUrl
              ? <img src={avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
              : <div className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0" style={{ backgroundColor: theme.primaryColor, color: theme.textColor }}>{displayName[0]?.toUpperCase()}</div>
          );
          return (
            <div key={i} className={`flex items-end gap-2 aw-fade-in ${isUser ? 'justify-end' : ''}`}>
              {botAvatar}
              <div className={`${msg.content ? 'max-w-[75%]' : 'w-fit'}`}>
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
                {!isUser && msg.sources && msg.sources.length > 0 && !(streaming && i === messages.length - 1) && (
                  <div className="flex flex-wrap gap-1 mt-1.5 ml-1" aria-label="Sources">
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
                      return src.url ? (
                        <a key={k} href={src.url} target="_blank" rel="noopener noreferrer" title={title} className={`${cls} hover:underline`} style={style}>{inner}</a>
                      ) : (
                        <span key={k} title={title} className={cls} style={style}>{inner}</span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="px-4 py-3 border-t border-white/10" style={{ position: 'fixed', bottom: 'var(--keyboard-height, 0px)', left: 0, right: 0, zIndex: 10, backgroundColor: theme.backgroundColor }}>
        <form
          onSubmit={e => { e.preventDefault(); sendMessage(); }}
          className="flex items-end gap-3 rounded-2xl px-5 py-2.5 bg-white/[0.06]"
        >
          <textarea maxLength={4000}
            ref={inputRef}
            rows={1}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
            onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; }}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder={streaming ? 'Waiting for response…' : 'Type your message...'}
            disabled={streaming}
            className="resize-none break-words [overflow-wrap:anywhere] flex-1 bg-transparent text-sm placeholder:opacity-40 outline-none disabled:opacity-50"
            style={{ color: theme.textColor }}
            autoFocus
          />
          <button
            type="submit"
            disabled={!input.trim() || streaming}
            className="w-9 h-9 rounded-full flex items-center justify-center disabled:opacity-30 transition-opacity"
            style={{ backgroundColor: theme.primaryColor }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" />
            </svg>
          </button>
        </form>
      </div>

      {/* iOS install instructions overlay */}
      {showIosPrompt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }} onClick={() => setShowIosPrompt(false)}>
          <div className="w-full max-w-sm mx-4 mb-10 rounded-2xl p-6 text-center space-y-4" style={{ backgroundColor: theme.botBubbleColor, color: theme.textColor }} onClick={e => e.stopPropagation()}>
            <img src="/logo.png" alt="" className="w-12 h-12 rounded-xl object-cover mx-auto" />
            <div>
              <p className="text-white font-semibold text-base mb-1">Install {displayName}</p>
              <p className="text-sm opacity-60">Add to your home screen for quick access.</p>
            </div>
            <div className="space-y-2 text-left">
              {(isDesktop ? [
                { step: '1', title: 'Click the install icon', sub: 'Look for ⊕ or a computer icon in your browser\'s address bar', icon: <span className="text-lg">⊕</span> },
                { step: '2', title: 'Click "Install"', sub: 'A dialog will appear to confirm installation', icon: <span className="text-lg">✓</span> },
                { step: '3', title: 'Open from your taskbar', sub: 'The app appears as a standalone window', icon: <span className="text-lg">🖥</span> },
              ] : [
                { step: '1', title: 'Tap the Share button', sub: 'Box with arrow at the bottom of Safari', icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13"/></svg> },
                { step: '2', title: 'Tap "Add to Home Screen"', sub: 'Scroll down in the share sheet', icon: <span className="text-lg">⊕</span> },
                { step: '3', title: 'Tap "Add"', sub: 'App appears on your home screen', icon: <span className="text-lg">✓</span> },
              ]).map(({ step, title, sub, icon }) => (
                <div key={step} className="flex items-center gap-3 bg-white/10 rounded-xl px-4 py-3">
                  <span className="text-white font-bold text-sm w-5 shrink-0">{step}</span>
                  <div className="flex-1">
                    <p className="text-white text-sm font-medium">{title}</p>
                    <p className="text-xs opacity-50">{sub}</p>
                  </div>
                  <span className="text-white/60 shrink-0">{icon}</span>
                </div>
              ))}
            </div>
            <button onClick={() => setShowIosPrompt(false)} className="w-full py-3 rounded-xl text-sm font-semibold opacity-50 hover:opacity-80 transition-opacity">
              Got it
            </button>
          </div>
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" className="animate-bounce opacity-60">
              <path d="M12 5v14M5 12l7 7 7-7"/>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
