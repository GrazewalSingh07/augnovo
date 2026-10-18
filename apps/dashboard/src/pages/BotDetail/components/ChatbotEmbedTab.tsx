import { useState, useRef, useEffect } from 'react';
import { Copy, Check, Plus, Trash2, Bell, Smartphone, MessageSquare, ArrowUp } from 'lucide-react';
import { Highlight, themes } from 'prism-react-renderer';
import { sanitizeText } from '@/utils/sanitize';
import { useEntitlements } from '@/hooks/useEntitlements';
import type { Bot } from '@/types/bot';
import Button from '@/components/ui/Button';
import ConfirmModal from '@/components/ui/ConfirmModal';
import WidgetPreview from '@/components/WidgetPreview';
import { useUpdateBot } from '@/hooks/queries';
import { useChat } from '@/hooks/useChat';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';
import type { ChatbotEmbedTabProps } from '../types';


/**
 * Editable hex color field — color picker + free-text hex input side by side.
 * The text side accepts pastes like "#FFAA00", "FFAA00", or "faa" (short form)
 * and only commits a valid hex to the outer state so the color picker doesn't
 * flicker mid-typing.
 */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the draft in sync when the parent value changes externally (e.g. reset button).
  const lastExternalValue = useRef(value);
  if (lastExternalValue.current !== value) {
    lastExternalValue.current = value;
    if (draft.toLowerCase() !== value.toLowerCase()) setDraft(value);
  }

  const normalize = (raw: string): string | null => {
    let s = raw.trim().replace(/^#/, '').toLowerCase();
    if (/^[0-9a-f]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
    if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
    return null;
  };

  const commit = (raw: string) => {
    const hex = normalize(raw);
    if (hex && hex !== value) onChange(hex);
    if (hex) setDraft(hex);
    else setDraft(value);
  };

  const handleColorPicker = (v: string) => {
    setDraft(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onChange(v), 80);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-muted text-xs">{label}</label>
      <div className="flex items-center gap-2 bg-input-bg border border-input-border rounded-lg px-2.5 py-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => handleColorPicker(e.target.value)}
          className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent shrink-0"
        />
        <input maxLength={200}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { commit((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); } }}
          spellCheck={false}
          className="flex-1 min-w-0 bg-transparent text-white text-xs font-mono outline-none"
        />
      </div>
    </div>
  );
}

function AuthorizedDomains({ bot }: { bot: Bot }) {
  const existing = bot.allowedDomains?.[0]?.domain || '';
  const existingId = bot.allowedDomains?.[0]?._id;
  const [domain, setDomain] = useState(existing);
  const [allowLocalhost, setAllowLocalhost] = useState(bot.allowLocalhost ?? false);
  const [saving, setSaving] = useState(false);
  const [pendingLocalhost, setPendingLocalhost] = useState<boolean | null>(null);
  const updateBot = useUpdateBot();
  const { toast } = useToast();

  const saveDomain = async () => {
    const d = domain.trim().toLowerCase();
    if (d === existing) return;
    if (d && (d.startsWith('file://') || d.startsWith('http') || d.includes('/') || d.includes(' '))) {
      toast('Enter just the domain name, e.g. yoursite.com — no http:// or file://', 'error');
      setDomain(existing);
      return;
    }
    setSaving(true);
    try {
      if (existingId) await api.delete(`/bots/${bot._id}/domains/${existingId}`);
      if (d) await api.post(`/bots/${bot._id}/domains`, { domain: d });
      toast(d ? `Production domain set to ${d}` : 'Domain cleared', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed', 'error');
      setDomain(existing);
    } finally { setSaving(false); }
  };

  const confirmLocalhost = async () => {
    if (pendingLocalhost === null) return;
    const val = pendingLocalhost;
    setPendingLocalhost(null);
    setAllowLocalhost(val);
    try {
      await updateBot.mutateAsync({ id: bot._id, data: { allowLocalhost: val } });
      toast(val ? 'Localhost testing enabled' : 'Localhost access disabled', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed', 'error');
      setAllowLocalhost(!val);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex flex-col md:flex-row gap-5 md:gap-8">
        <div className="md:w-64 md:shrink-0 md:pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-yellow-500/20 flex items-center justify-center text-[10px] text-yellow-400 font-bold">4</div>
            <h3 className="text-white text-sm font-semibold">Authorized Domain</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">Set your production website domain and optionally allow localhost for testing.</p>
        </div>
        <div className="flex-1 space-y-4">
          {/* Production domain */}
          <div>
            <label className="text-muted text-xs font-medium block mb-1.5">Production website</label>
            <div className="flex items-center gap-2">
              <input maxLength={200}
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                onBlur={saveDomain}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                placeholder="yourdomain.com"
                className="flex-1 bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60"
              />
              <Button size="sm" onClick={saveDomain} loading={saving} disabled={domain.trim().toLowerCase() === existing}>Save</Button>
            </div>
            {!domain && (
              <p className="text-yellow-400/70 text-xs mt-1.5">No domain set — the widget won't load on any website.</p>
            )}
          </div>

          {/* Localhost toggle */}
          <div className="flex items-center justify-between bg-surface border border-border rounded-xl px-4 py-3">
            <div>
              <p className="text-white text-sm font-medium">Allow localhost testing</p>
              <p className="text-dim text-xs mt-0.5">Lets the widget load on localhost:* during development. Disable in production.</p>
            </div>
            <div
              onClick={() => setPendingLocalhost(!allowLocalhost)}
              className={`w-10 h-5 rounded-full relative transition-colors cursor-pointer shrink-0 ml-4 ${allowLocalhost ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'bg-border'}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${allowLocalhost ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </div>
          </div>

          <ConfirmModal
            open={pendingLocalhost !== null}
            onClose={() => setPendingLocalhost(null)}
            onConfirm={confirmLocalhost}
            title={pendingLocalhost ? 'Enable localhost testing?' : 'Disable localhost testing?'}
            message={pendingLocalhost
              ? 'This lets the widget load on any localhost:* port. Only use this during development — disable it before going live.'
              : 'The widget will no longer load on localhost. Make sure your production domain is set before disabling.'}
            confirmLabel={pendingLocalhost ? 'Enable' : 'Disable'}
            loading={updateBot.isPending}
          />
        </div>
      </div>
    </div>
  );
}

function NotificationsSection({ bot }: { bot: Bot }) {
  const [email, setEmail] = useState(bot.supportEmail || '');
  const [saving, setSaving] = useState(false);
  const updateBot = useUpdateBot();
  const { toast } = useToast();

  // Sync when bot prop updates (e.g. after save or tab switch causing refetch)
  useEffect(() => { setEmail(bot.supportEmail || ''); }, [bot.supportEmail]);

  const isDirty = email.trim() !== (bot.supportEmail || '');

  const save = async () => {
    const trimmed = email.trim();
    if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast('Enter a valid email address', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateBot.mutateAsync({
        id: bot._id,
        data: { supportEmail: trimmed || undefined },
      });
      toast('Notification settings saved', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex flex-col md:flex-row gap-5 md:gap-8">
        <div className="md:w-64 md:shrink-0 md:pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-purple-500/20 flex items-center justify-center text-[10px] text-purple-400 font-bold">5</div>
            <h3 className="text-white text-sm font-semibold">Lead notifications</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">You'll get an email whenever a visitor shares their contact details with your bot. Ordinary conversations don't trigger emails.</p>
        </div>
        <div className="flex-1 space-y-4">
          <div>
            <label className="text-muted text-xs font-medium block mb-1.5">Notification email</label>
            <input maxLength={200}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-accent"
            />
            <p className="text-dim text-xs mt-1.5">Leave blank to use your account email.</p>
          </div>

          {isDirty && (
            <div className="flex justify-end">
              <Button size="sm" onClick={save} loading={saving}>Save</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AppBrandingSection({ bot }: { bot: Bot }) {
  const [pwaIconUrl, setPwaIconUrl] = useState(bot.theme?.pwaIconUrl || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const iconRef = useRef<HTMLInputElement>(null);
  const updateBot = useUpdateBot();
  const { toast } = useToast();
  const { can } = useEntitlements();
  const isPaid = can('customBranding');

  const save = async () => {
    setSaving(true);
    try {
      await updateBot.mutateAsync({
        id: bot._id,
        data: { theme: { ...bot.theme, pwaIconUrl: pwaIconUrl || null } },
      });
      toast('App branding saved', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save', 'error');
    } finally { setSaving(false); }
  };

  const handleIcon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('icon', file);
      const { data } = await api.post(`/bots/${bot._id}/icon`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      // Auto-save immediately — the endpoint already wrote pwaIconUrl to the DB,
      // but also update the full theme so the bot query cache stays consistent.
      setPwaIconUrl(data.url);
      await updateBot.mutateAsync({
        id: bot._id,
        data: { theme: { ...bot.theme, pwaIconUrl: data.url } },
      });
      toast('Icon saved', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (iconRef.current) iconRef.current.value = '';
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex flex-col md:flex-row gap-5 md:gap-8">
        <div className="md:w-64 md:shrink-0 md:pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-pink-500/20 flex items-center justify-center text-[10px] text-pink-400 font-bold">
              <Smartphone size={10} />
            </div>
            <h3 className="text-white text-sm font-semibold">App Branding</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">
            Upload a custom icon for when visitors install this chat as an app. The app name is taken from your subdomain slug.
          </p>
          {!isPaid && (
            <p className="text-accent text-xs mt-2 font-medium">Pro plan required</p>
          )}
        </div>
        <div className={`flex-1 space-y-4 ${!isPaid ? 'opacity-40 pointer-events-none' : ''}`}>
          {/* App icon */}
          <div>
            <label className="text-muted text-xs font-medium block mb-2">App icon (512×512 PNG recommended)</label>
            <input ref={iconRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleIcon} />
            <div className="flex items-center gap-3">
              {pwaIconUrl ? (
                <img src={pwaIconUrl} alt="PWA icon" className="w-14 h-14 rounded-2xl object-cover border border-border" />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-accent/20 border border-border flex items-center justify-center">
                  <Smartphone size={20} className="text-accent" />
                </div>
              )}
              <Button variant="outline" size="sm" onClick={() => iconRef.current?.click()} loading={uploading}>Upload icon</Button>
              {pwaIconUrl && (
                <button
                  onClick={async () => {
                    setPwaIconUrl('');
                    await updateBot.mutateAsync({ id: bot._id, data: { theme: { ...bot.theme, pwaIconUrl: null } } });
                    toast('Icon removed', 'success');
                  }}
                  className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted hover:text-red-400 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const SESSION_DAY_OPTIONS = [
  { value: 1,  label: '1 day' },
  { value: 7,  label: '7 days' },
  { value: 14, label: '14 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
];

function AccessControlSection({ bot }: { bot: Bot }) {
  const [enabled, setEnabled] = useState(bot.chatAuth?.enabled ?? false);
  const [domainsText, setDomainsText] = useState((bot.chatAuth?.allowedDomains ?? []).join(', '));
  const [sessionDays, setSessionDays] = useState<number>((bot.chatAuth as any)?.sessionDays ?? 7);
  const [saving, setSaving] = useState(false);
  const updateBot = useUpdateBot();
  const { toast } = useToast();

  const parseDomains = (text: string) =>
    text.split(/[\s,]+/).map(d => d.trim().toLowerCase()).filter(d => d.length > 0);

  const save = async () => {
    const allowedDomains = parseDomains(domainsText);
    if (enabled && allowedDomains.length === 0) {
      toast('Add at least one allowed email domain', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateBot.mutateAsync({
        id: bot._id,
        data: { chatAuth: { enabled, allowedDomains, sessionDays } },
      });
      toast('Access control saved', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex flex-col md:flex-row gap-5 md:gap-8">
        <div className="md:w-64 md:shrink-0 md:pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-blue-500/20 flex items-center justify-center text-[10px] text-blue-400 font-bold">6</div>
            <h3 className="text-white text-sm font-semibold">Access Control</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">Require visitors to verify their work email before chatting on the direct browser URL. The embedded widget on your website is unaffected.</p>
        </div>
        <div className="flex-1 space-y-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <div
              onClick={() => setEnabled(v => !v)}
              className={`w-10 h-5 mt-0.5 shrink-0 rounded-full relative transition-colors ${enabled ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'bg-border'}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </div>
            <span className="text-white text-sm">Require email login on direct chat URL</span>
          </label>

          {enabled && (
            <>
              <div>
                <label className="text-muted text-xs font-medium block mb-1.5">Allowed email domains</label>
                <input maxLength={200}
                  type="text"
                  value={domainsText}
                  onChange={e => setDomainsText(e.target.value)}
                  placeholder="company.com, partner.org"
                  className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-accent/60"
                />
                <p className="text-dim text-xs mt-1.5">Comma-separated. Only visitors with a matching email domain can access the chat.</p>
              </div>
              <div>
                <label className="text-muted text-xs font-medium block mb-1.5">Session duration</label>
                <select
                  value={sessionDays}
                  onChange={e => setSessionDays(Number(e.target.value))}
                  className="w-full md:w-auto bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-accent/60"
                >
                  {SESSION_DAY_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <p className="text-dim text-xs mt-1.5">How long before users need to re-authenticate via magic link.</p>
              </div>
            </>
          )}

          <div className="flex justify-end">
            <Button size="sm" onClick={save} loading={saving}>Save</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

type EmbedTab = 'html' | 'wordpress' | 'shopify' | 'react' | 'nextjs' | 'vue' | 'angular' | 'php' | 'other';

const EMBED_TABS: { id: EmbedTab; label: string; lang: string }[] = [
  { id: 'html',      label: 'HTML',      lang: 'html'       },
  { id: 'wordpress', label: 'WordPress', lang: 'php'        },
  { id: 'shopify',   label: 'Shopify',   lang: 'liquid'     },
  { id: 'react',     label: 'React',     lang: 'html'       },
  { id: 'nextjs',    label: 'Next.js',   lang: 'jsx'        },
  { id: 'vue',       label: 'Vue',       lang: 'html'       },
  { id: 'angular',   label: 'Angular',   lang: 'html'       },
  { id: 'php',       label: 'PHP',       lang: 'php'        },
  { id: 'other',     label: 'Other',     lang: 'javascript' },
];

function getEmbedSnippet(tab: EmbedTab, loaderUrl: string, apiKey: string): string {
  switch (tab) {
    case 'html':
      return `<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;

    case 'wordpress':
      return `// Paste into your child theme's functions.php

add_action( 'wp_footer', function () {
    echo '<script>
(function(){
  if(document.getElementById("augnovo-loader"))return;
  var s=document.createElement("script");
  s.id="augnovo-loader";
  s.src="${loaderUrl}";
  s.setAttribute("data-key","${apiKey}");
  (document.body||document.head).appendChild(s);
})();
</script>';
}, 999 );`;

    case 'shopify':
      return `{%- comment -%} Paste just before </body> in Layout/theme.liquid {%- endcomment -%}
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;

    case 'react':
      return `<!-- Paste into public/index.html just before </body> -->
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;

    case 'nextjs':
      return `// In app/layout.jsx (App Router) or pages/_app.jsx (Pages Router)
// 1. Add this import at the top:
import Script from 'next/script';

// 2. Add this inside your layout, anywhere inside <body>:
<Script
  id="augnovo-loader"
  src="${loaderUrl}"
  data-key="${apiKey}"
  strategy="afterInteractive"
/>`;

    case 'vue':
      return `<!-- Paste into index.html just before </body> -->
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;

    case 'angular':
      return `<!-- Paste into src/index.html just before </body> -->
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;

    case 'php':
      return `<?php
// Paste into functions.php or a custom plugin

add_action( 'wp_footer', function () { ?>
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>
<?php }, 999 );`;

    case 'other':
      return `<!-- Universal snippet — paste just before </body> on any platform -->
<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${apiKey}');
  (document.body||document.head).appendChild(s);
})();
</script>`;
  }
}

function EmbedCodeSection({ loaderUrl, apiKey, copied, copyText, embedCode }: {
  loaderUrl: string; apiKey: string; copied: string | null;
  copyText: (text: string, key: string) => void; embedCode: string;
}) {
  const [activeTab, setActiveTab] = useState<EmbedTab>('html');
  const [keyRevealed, setKeyRevealed] = useState(false);
  const activeTabMeta = EMBED_TABS.find(t => t.id === activeTab)!;
  const snippet = getEmbedSnippet(activeTab, loaderUrl, 'YOUR_API_KEY');
  const maskedKey = apiKey.slice(0, 8) + '•'.repeat(32) + apiKey.slice(-8);

  return (
    <div className="bg-card border border-border rounded-xl p-4 md:p-6">
      <div className="flex flex-col md:flex-row gap-4 md:gap-8">
        <div className="md:w-64 md:shrink-0 pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center text-[10px] text-green-400 font-bold">2</div>
            <h3 className="text-white text-sm font-semibold">Embed on Your Website</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">Select your platform and paste the snippet into your site.</p>
        </div>
        <div className="flex-1 min-w-0">
          {/* Secret Key box */}
          <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-xl px-4 py-3 mb-4 flex items-center gap-3">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#EAB308" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
            <div className="flex-1 min-w-0">
              <p className="text-yellow-400 text-[11px] font-semibold mb-0.5">Secret API Key — keep this private</p>
              <p className="font-mono text-xs text-gray-300 truncate select-all">{keyRevealed ? apiKey : maskedKey}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setKeyRevealed(v => !v)}
                className="text-xs text-muted hover:text-white transition-colors"
              >
                {keyRevealed ? 'Hide' : 'Reveal'}
              </button>
              <button
                onClick={() => copyText(apiKey, 'apikey')}
                className="flex items-center gap-1 text-xs text-muted hover:text-white transition-colors"
              >
                {copied === 'apikey' ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
                {copied === 'apikey' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Framework tabs */}
          <div className="flex flex-wrap gap-1 mb-3">
            {EMBED_TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activeTab === t.id
                    ? 'bg-accent/20 text-accent border border-accent/40'
                    : 'text-muted hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Syntax-highlighted code block */}
          <div className="rounded-xl overflow-hidden border border-[#252535] mb-3">
            <Highlight theme={themes.vsDark} code={snippet} language={activeTabMeta.lang as any}>
              {({ className, style, tokens, getLineProps, getTokenProps }) => (
                <pre
                  className={className}
                  style={{ ...style, background: '#0a0a14', margin: 0, padding: '1rem', fontSize: '0.75rem', lineHeight: '1.6', overflowX: 'auto' }}
                >
                  {tokens.map((line, i) => (
                    <div key={i} {...getLineProps({ line })}>
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </div>
                  ))}
                </pre>
              )}
            </Highlight>
          </div>

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => copyText(snippet, 'embed')}>
              {copied === 'embed' ? <Check size={14} /> : <Copy size={14} />} Copy Code
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Brand colour → three glow hues as "r g b" CSS variables (same maths as
// public/loader.js in widget-host, so the preview matches the real thing).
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

function useTypewriter(phrases: string[], active: boolean): string {
  const [text, setText] = useState('');
  const key = phrases.join('\u0001');
  useEffect(() => {
    if (!active) return;
    const list = key ? key.split('\u0001') : [];
    let phrase = 0, pos = 0, deleting = false, timer: ReturnType<typeof setTimeout> | null = null;
    const tick = () => {
      const full = list[phrase % list.length] || '';
      if (!deleting) {
        pos++; setText(full.slice(0, pos));
        if (pos >= full.length) { if (list.length === 1) return; deleting = true; timer = setTimeout(tick, 1700); return; }
        timer = setTimeout(tick, 34 + Math.random() * 28);
      } else {
        pos--; setText(full.slice(0, pos));
        if (pos <= 0) { deleting = false; phrase++; timer = setTimeout(tick, 380); return; }
        timer = setTimeout(tick, 16);
      }
    };
    setText('');
    timer = setTimeout(tick, 400);
    return () => { if (timer) clearTimeout(timer); };
  }, [key, active]);
  return text;
}

function hexToRgba(hex: string, a: number) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  const [r, g, b] = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [20, 21, 27];
  return `rgba(${r},${g},${b},${a})`;
}

// What the closed widget looks like on the customer's site, live.
function LauncherPreview({ launcher, glow, primaryColor, backgroundColor, textColor, avatarUrl, botName, prompts, welcomeMessage }: {
  launcher: 'bubble' | 'bar'; glow: boolean; primaryColor: string; backgroundColor: string; textColor: string; avatarUrl?: string; botName: string; prompts: string[]; welcomeMessage: string;
}) {
  const lines = prompts.length ? prompts : [welcomeMessage || 'Hi! How can I help you today?'];
  const ghost = useTypewriter(lines, launcher === 'bar');
  const vars = glowVars(primaryColor) as React.CSSProperties;
  const aurora = <span className="aw-aurora" aria-hidden="true"><span className="aw-aurora__wash"><i /></span><span className="aw-aurora__rim"><i /></span></span>;
  return (
    <div className="rounded-xl border border-border bg-[#0f1017] h-28 relative overflow-hidden" style={{ backgroundImage: 'radial-gradient(circle at 30% 20%, rgba(124,58,237,.12), transparent 50%)' }}>
      <p className="absolute left-3 top-2 text-[10px] uppercase tracking-wider text-dim">Live preview</p>
      {launcher === 'bar' ? (
        <div className={`absolute left-1/2 bottom-4 -translate-x-1/2 flex items-center gap-2.5 h-[52px] w-[300px] max-w-[calc(100%-24px)] rounded-full pl-2 pr-1.5 cursor-text transition-transform hover:-translate-y-0.5 ${glow ? 'aw-glow' : ''}`}
          style={{ ...vars, background: hexToRgba(backgroundColor, 0.84), color: textColor, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.14), 0 12px 32px rgba(0,0,0,.35)', backdropFilter: 'blur(16px)' }}>
          {aurora}
          <span className="relative w-10 h-10 rounded-full overflow-hidden flex items-center justify-center shrink-0" style={{ background: avatarUrl ? 'transparent' : primaryColor }}>
            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <MessageSquare size={18} className="text-white" />}
          </span>
          <span className="relative flex-1 min-w-0 text-[15px] whitespace-nowrap overflow-hidden opacity-90 [mask-image:linear-gradient(90deg,#000_calc(100%-28px),transparent)]">{ghost}<span className="aw-caret" /></span>
          <span className="relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-white" style={{ background: primaryColor }}><ArrowUp size={16} /></span>
        </div>
      ) : (
        <div className={`absolute right-5 bottom-4 w-14 h-14 rounded-full flex items-center justify-center shadow-xl ${glow ? 'aw-glow' : ''}`} style={{ ...vars, background: primaryColor }} title={botName}>
          {aurora}
          <MessageSquare size={22} className="relative text-white" />
        </div>
      )}
    </div>
  );
}

export default function ChatbotEmbedTab({ bot }: ChatbotEmbedTabProps) {
  const isPwa = bot.deploymentMode === 'pwa';
  const [copied, setCopied] = useState<string | null>(null);
  const [slug, setSlug] = useState(bot.slug || '');
  const [chatbotName, setChatbotName] = useState(bot.name || bot.theme?.botName || '');
  const [primaryColor, setPrimaryColor] = useState(bot.theme?.primaryColor || '#7C3AED');
  const [secondaryColor, setSecondaryColor] = useState(bot.theme?.secondaryColor || '#2B2B2C');
  const [backgroundColor, setBackgroundColor] = useState(bot.theme?.backgroundColor || '#1A1A2E');
  const [userBubbleColor, setUserBubbleColor] = useState(bot.theme?.userBubbleColor || '#7C3AED');
  const [botBubbleColor, setBotBubbleColor] = useState(bot.theme?.botBubbleColor || '#2D2D44');
  const [textColor, setTextColor] = useState(bot.theme?.textColor || '#FFFFFF');
  const [welcomeMessage, setWelcomeMessage] = useState(bot.theme?.welcomeMessage || '');
  const [avatarUrl, setAvatarUrl] = useState(bot.theme?.avatarUrl || '');
  const [position, setPosition] = useState<'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'bottom-center'>(bot.theme?.position || 'bottom-right');
  const [launcher, setLauncher] = useState<'bubble' | 'bar'>(bot.theme?.launcher || 'bubble');
  const [launcherPrompts, setLauncherPrompts] = useState((bot.theme?.launcherPrompts || []).join('\n'));
  const [launcherGlow, setLauncherGlow] = useState(bot.theme?.launcherGlow !== false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);
  const updateBot = useUpdateBot();
  const { toast } = useToast();
  const { can, promptUpgrade } = useEntitlements();
  // Interactive preview — real messages via useChat so testing the bot from
  // the dashboard sends real requests to the backend and shows the same
  // conversation UI (plus lead form, once triggered) that visitors would see.
  const { messages, streaming, status, sendMessage } = useChat(bot._id);

  const saveAppearance = async () => {
    if (!chatbotName.trim()) {
      toast('Bot name cannot be empty', 'error');
      return;
    }
    try {
      await updateBot.mutateAsync({
        id: bot._id,
        data: {
          name: chatbotName.trim(),
          theme: {
            botName: chatbotName.trim(),
            primaryColor,
            secondaryColor,
            backgroundColor,
            userBubbleColor,
            botBubbleColor,
            textColor,
            welcomeMessage,
            avatarUrl,
            position,
            launcher,
            launcherPrompts: launcherPrompts.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6),
            launcherGlow,
          },
        },
      });
      toast('Appearance saved', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save — please try again', 'error');
    }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setAvatarUrl(reader.result as string);
    reader.readAsDataURL(file);
  };

  const safeSlug = bot.slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const loaderUrl = safeSlug
    ? `https://${safeSlug}.chat.augnovo.com/loader.js`
    : 'https://chat.augnovo.com/loader.js';
  const extraAttrs = [
    position !== 'bottom-right' ? `script.setAttribute('data-position','${position}');` : null,
    primaryColor !== '#7C3AED' ? `script.setAttribute('data-color','${primaryColor}');` : null,
  ].filter(Boolean).join(' ');
  const embedCode = `<script>
(function(){
  if(document.getElementById('augnovo-loader'))return;
  var s=document.createElement('script');
  s.id='augnovo-loader';
  s.src='${loaderUrl}';
  s.setAttribute('data-key','${bot.apiKey}');${extraAttrs ? '\n  ' + extraAttrs : ''}
  (document.body||document.head).appendChild(s);
})();
</script>`;

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-white text-xl font-bold">{isPwa ? 'App Settings' : 'Chatbot & Embed'}</h2>
          <p className="text-muted text-sm mt-1">{isPwa ? 'Customize your installable app, manage access control, and share the app link.' : 'Customize your chatbot, preview changes in real time, and embed it on your website.'}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${isPwa ? 'text-purple-400 border-purple-500/30 bg-purple-500/10' : 'text-accent border-accent/30 bg-accent/10'}`}>
            {isPwa ? 'Installable App (PWA)' : 'Embeddable Widget'}
          </span>
          <Button variant="outline" onClick={() => setResetConfirmOpen(true)}>Reset to Default</Button>
        </div>

        <ConfirmModal
          open={resetConfirmOpen}
          onClose={() => setResetConfirmOpen(false)}
          onConfirm={async () => {
            const defaults = {
              botName: bot.name, primaryColor: '#7C3AED', secondaryColor: '#2B2B2C',
              backgroundColor: '#1A1A2E', userBubbleColor: '#7C3AED', botBubbleColor: '#2D2D44',
              textColor: '#FFFFFF', welcomeMessage: 'Hi! I\'m {name}. How can I help you today?',
              avatarUrl: '', position: 'bottom-right' as const,
            };
            setResetConfirmOpen(false);
            await updateBot.mutateAsync({ id: bot._id, data: { name: bot.name, theme: defaults } });
            setChatbotName(bot.name);
            setPrimaryColor(defaults.primaryColor);
            setSecondaryColor(defaults.secondaryColor);
            setBackgroundColor(defaults.backgroundColor);
            setUserBubbleColor(defaults.userBubbleColor);
            setBotBubbleColor(defaults.botBubbleColor);
            setTextColor(defaults.textColor);
            setWelcomeMessage(defaults.welcomeMessage);
            setPosition('bottom-right');
            setAvatarUrl('');
            toast('Reset to defaults', 'success');
          }}
          title="Reset to default?"
          message="This will overwrite your current appearance settings — colors, welcome message, and avatar — with the defaults. This cannot be undone."
          confirmLabel="Reset"
          variant="danger"
          loading={updateBot.isPending}
        />
      </div>

      {/* Appearance + Live Preview — side by side so every change is visible instantly.
          Preview stays sticky within its column on desktop so it never scrolls
          away while the user tweaks colors below the fold. */}
      <div className="bg-card border border-border rounded-xl p-4 md:p-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center text-[10px] text-accent font-bold">1</div>
          <h3 className="text-white text-sm font-semibold">Appearance</h3>
        </div>
        <p className="text-muted text-xs leading-relaxed mb-5">Every change here reflects in the preview instantly. Save when you're happy.</p>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr,380px] gap-6">
          {/* Form column */}
          <div className="bg-surface border border-border rounded-xl p-4 md:p-6 order-2 lg:order-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5 mb-6">
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Chatbot Name</label>
                <input value={chatbotName} maxLength={15} onChange={(e) => setChatbotName(sanitizeText(e.target.value).slice(0, 15))} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent" />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Welcome Message</label>
                <textarea value={welcomeMessage} maxLength={300} onChange={(e) => setWelcomeMessage(sanitizeText(e.target.value).slice(0, 300))} rows={2} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent resize-none" />
                <p className="text-dim text-xs">Use <code className="text-accent">&#123;name&#125;</code> to insert the bot's display name (from your subdomain slug).</p>
              </div>
            </div>

            <p className="text-muted text-xs font-medium uppercase tracking-wider mb-3">Colors</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4 mb-6">
              {[
                { label: 'Header Color', value: primaryColor, set: setPrimaryColor },
                { label: 'Header Text', value: secondaryColor, set: setSecondaryColor },
                { label: 'Chat Background', value: backgroundColor, set: setBackgroundColor },
                { label: 'User Bubble', value: userBubbleColor, set: setUserBubbleColor },
                { label: 'Bot Bubble', value: botBubbleColor, set: setBotBubbleColor },
                { label: 'Text Color', value: textColor, set: setTextColor },
              ].map((c) => (
                <ColorField key={c.label} label={c.label} value={c.value} onChange={c.set} />
              ))}
            </div>

            {/* Launcher style — what visitors see before they open the chat */}
            <div className="mb-6">
              <label className="text-white text-sm font-medium mb-1 block">Launcher</label>
              <p className="text-muted text-xs mb-3">How the closed widget looks on your site. The input bar types your prompts one after another and expands into the chat when a visitor clicks it.</p>
              <div className="grid grid-cols-2 gap-2 mb-3">
                {([['bubble', 'Round bubble'], ['bar', 'Input bar']] as const).map(([val, label]) => (
                  <button key={val} type="button" onClick={() => { setLauncher(val); if (val === 'bar' && position.startsWith('top')) setPosition('bottom-center'); }}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${launcher === val ? 'bg-accent/20 border-accent text-accent' : 'bg-input-bg border-input-border text-muted hover:text-white'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <LauncherPreview launcher={launcher} glow={launcherGlow} primaryColor={primaryColor} backgroundColor={backgroundColor} textColor={textColor} avatarUrl={avatarUrl} botName={chatbotName} prompts={launcherPrompts.split('\n').map((l) => l.trim()).filter(Boolean)} welcomeMessage={welcomeMessage} />
              {launcher === 'bar' && (
                <div className="mt-3">
                  <label className="text-muted text-xs font-medium block mb-1.5">Prompts the bar types (one per line, up to 6)</label>
                  <textarea value={launcherPrompts} onChange={(e) => setLauncherPrompts(e.target.value)} rows={3} maxLength={500}
                    placeholder={'Hi! How can I help you today?\nAsk me about pricing\nNeed help choosing a plan?'}
                    className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-dim outline-none focus:border-accent resize-none" />
                  <p className="text-dim text-xs mt-1">Empty uses the welcome message. The same lines appear as the ghost text inside the chat box.</p>
                </div>
              )}
              <label className="flex items-center gap-2 mt-3 text-xs text-muted cursor-pointer select-none">
                <input type="checkbox" checked={launcherGlow} onChange={(e) => setLauncherGlow(e.target.checked)} className="accent-accent" />
                Animated colour glow around the launcher and the chat box when focused
              </label>
            </div>

            {/* Widget Position */}
            <div className="mb-6">
              <label className="text-white text-sm font-medium mb-3 block">Widget Position</label>
              <div className="grid grid-cols-2 gap-2">
                {(launcher === 'bar'
                  ? (['bottom-center', 'bottom-right', 'bottom-left'] as const)
                  : (['bottom-right', 'bottom-left', 'bottom-center', 'top-right', 'top-left'] as const)
                ).map(pos => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setPosition(pos)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                      position === pos
                        ? 'bg-accent/20 border-accent text-accent'
                        : 'bg-input-bg border-input-border text-muted hover:text-white'
                    }`}
                  >
                    {pos.replace('-', ' ').replace(/\b\w/g, c => c.toUpperCase())}
                  </button>
                ))}
              </div>
            </div>

            {/* Bot Avatar */}
            <div>
              <label className="text-white text-sm font-medium mb-3 block">Bot Avatar</label>
              <input ref={avatarRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
              <div className="flex items-center gap-3">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="avatar" className="w-12 h-12 rounded-full object-cover" />
                ) : (
                  <div className="w-12 h-12 rounded-full flex items-center justify-center text-white text-lg font-bold" style={{ backgroundColor: primaryColor }}>{chatbotName[0]?.toUpperCase()}</div>
                )}
                <Button variant="outline" size="sm" onClick={() => avatarRef.current?.click()}>Change</Button>
                {avatarUrl && (
                  <button onClick={() => setAvatarUrl('')} className="w-9 h-9 rounded-lg border border-border flex items-center justify-center text-muted hover:text-red-400 transition-colors">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Live preview column — sticky on desktop so it stays visible while
              scrolling through the form. Draft theme (local state) is passed
              directly so every keystroke and color pick updates immediately. */}
          <div className="order-1 lg:order-2">
            <div className="lg:sticky lg:top-16">
              <p className="text-muted text-xs font-medium uppercase tracking-wider mb-2">Live Preview</p>
              <div className="bg-[#0a0a14] rounded-xl overflow-hidden">
                <div className="flex items-center gap-2 px-3 py-2 bg-[#151520] border-b border-[#252535]">
                  <div className="flex gap-1"><div className="w-2 h-2 rounded-full bg-[#333]" /><div className="w-2 h-2 rounded-full bg-[#333]" /><div className="w-2 h-2 rounded-full bg-[#333]" /></div>
                  <div className="flex-1 h-2 rounded bg-[#252535] mx-2" />
                </div>
                <div className="p-4 min-h-[440px] flex items-end justify-end">
                  <WidgetPreview
                    theme={{ primaryColor, secondaryColor, backgroundColor, userBubbleColor, botBubbleColor, textColor, botName: chatbotName, avatarUrl, welcomeMessage }}
                    leadCapture={bot.leadCapture}
                    messages={messages}
                    streaming={streaming}
                    status={status}
                    onSend={sendMessage}
                    alwaysOpen
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end mt-4"><Button onClick={saveAppearance} loading={updateBot.isPending}>Save Changes</Button></div>
      </div>

      {isPwa ? (
        <div className="bg-card border border-border rounded-xl p-4 md:p-6">
          <div className="flex flex-col md:flex-row gap-4 md:gap-8">
            <div className="md:w-64 md:shrink-0 pt-2">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center text-[10px] text-green-400 font-bold">2</div>
                <h3 className="text-white text-sm font-semibold">App Link</h3>
              </div>
              <p className="text-muted text-xs leading-relaxed">Share this link with your team. They can install it as an app from their device browser.</p>
            </div>
            <div className="flex-1 space-y-3">
              {bot.slug ? (
                <>
                  <div className="flex items-center gap-2 bg-surface border border-border rounded-xl px-4 py-3">
                    <code className="text-accent text-sm font-mono flex-1 truncate">https://{bot.slug}.chat.augnovo.com</code>
                    <button onClick={() => copyText(`https://${bot.slug}.chat.augnovo.com`, 'applink')} className="text-muted hover:text-white transition-colors shrink-0">
                      {copied === 'applink' ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                    </button>
                  </div>
                  <p className="text-dim text-xs">Users open this URL in their mobile browser and tap "Add to Home Screen" to install the app.</p>
                </>
              ) : (
                <p className="text-yellow-400/80 text-xs">Set a subdomain slug below to generate your app link.</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <EmbedCodeSection loaderUrl={loaderUrl} apiKey={bot.apiKey} copied={copied} copyText={copyText} embedCode={embedCode} />
      )}

      {/* Chat Page URL — only relevant for PWA bots */}
      {isPwa && <div className="bg-card border border-border rounded-xl p-4 md:p-6">
        <div className="flex flex-col md:flex-row gap-4 md:gap-8">
          <div className="md:w-64 md:shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] text-cyan-400 font-bold">3</div>
              <h3 className="text-white text-sm font-semibold">Chat Page URL</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Give your bot a dedicated chat page using our subdomain or your own custom domain.</p>
          </div>
          <div className="flex-1 space-y-5">
            {/* Our subdomain */}
            <div>
              <label className="text-muted text-xs font-medium mb-1.5 block">Subdomain Slug</label>
              <input maxLength={200}
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 50))}
                className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent font-mono"
                placeholder="e.g. support-bot"
              />
              {slug && (
                <div className="flex items-center gap-2 bg-surface border border-border rounded-lg px-4 py-3 mt-2">
                  <span className="text-muted text-xs">Your bot will be live at:</span>
                  <code className="text-accent text-xs font-mono">{slug}.chat.augnovo.com</code>
                  <button type="button" onClick={() => copyText(`https://${slug}.chat.augnovo.com`, 'slug')} className="ml-auto text-muted hover:text-white transition-colors">
                    {copied === 'slug' ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                  </button>
                </div>
              )}
            </div>

            {/* PHASE 2: Custom domain — disabled for phase 1 launch */}
            {false && isPwa && can('customDomain') && (<>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-border" />
              <span className="text-dim text-xs">or use your own domain</span>
              <div className="flex-1 h-px bg-border" />
            </div>
            {true ? (
              <div>
                <label className="text-muted text-xs font-medium mb-1.5 block">Custom Domain</label>
                <p className="text-dim text-xs mb-3">Point your domain to our servers so your bot is accessible at your own URL.</p>
                <div className="bg-surface border border-border rounded-xl p-4 space-y-3">
                  <div>
                    <p className="text-muted text-xs mb-1.5">1. Add a CNAME record in your DNS provider:</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-input-bg border border-input-border rounded-lg px-4 py-3">
                      <div><span className="text-dim block mb-0.5">Type</span><span className="text-white font-mono">CNAME</span></div>
                      <div><span className="text-dim block mb-0.5">Name</span><span className="text-white font-mono">bot</span> <span className="text-dim">(or your subdomain)</span></div>
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <span className="text-dim block mb-0.5">Value</span>
                          <span className="text-white font-mono text-[11px]">chat.augnovo.com</span>
                        </div>
                        <button onClick={() => copyText('chat.augnovo.com', 'cname')} className="text-muted hover:text-white transition-colors shrink-0 pb-0.5">
                          {copied === 'cname' ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="text-dim text-xs">2. After DNS propagation (usually a few minutes), your bot will be accessible at <code className="text-muted">bot.yourdomain.com</code></p>
                  <p className="text-dim text-xs">3. SSL certificate will be provisioned automatically.</p>
                </div>
              </div>
            ) : (
              <div className="bg-surface border border-border rounded-xl p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-white text-xs font-medium">Custom Domain</p>
                  <p className="text-dim text-xs mt-0.5">Use your own domain for the chat page. Available on Business plan.</p>
                </div>
                <button
                  onClick={() => promptUpgrade({ feature: 'customDomain' })}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-accent/10 text-accent text-xs font-medium hover:bg-accent/20 transition-colors"
                >
                  Upgrade
                </button>
              </div>
            )}
            </>)}
          </div>
        </div>
        <div className="flex justify-end mt-4">
          <Button loading={updateBot.isPending} onClick={async () => {
            try {
              await updateBot.mutateAsync({ id: bot._id, data: { slug: slug || undefined } });
              toast('Chat URL saved', 'success');
            } catch (e: any) {
              toast(e.response?.data?.message || 'Failed to save URL', 'error');
            }
          }}>Save</Button>
        </div>
      </div>}

      {/* Embed-only sections */}
      {/* Embed-only sections */}
      {!isPwa && <AuthorizedDomains bot={bot} />}
      {!isPwa && <NotificationsSection bot={bot} />}

      {/* PWA-only sections */}
      {isPwa && <AppBrandingSection bot={bot} />}
      {isPwa && <AccessControlSection bot={bot} />}
    </div>
  );
}
