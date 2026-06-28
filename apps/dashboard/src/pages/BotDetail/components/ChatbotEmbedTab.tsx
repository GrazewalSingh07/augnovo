import { useState, useRef } from 'react';
import { Copy, Check, Plus, Trash2, Globe, BookOpen, Code, Layout } from 'lucide-react';
import type { Bot } from '@/types/bot';
import Button from '@/components/ui/Button';
import Widget from 'widget';
import { useUpdateBot } from '@/hooks/queries';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';

function CustomDomainSection({ bot }: { bot: Bot }) {
  const [domainInput, setDomainInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const qc = useQueryClient();
  const { toast } = useToast();
  const projectId = bot.project;
  const customDomain = (bot as any).customDomain;

  const handleAdd = async () => {
    if (!domainInput.trim() || !projectId) return;
    setSaving(true);
    try {
      await api.post(`/projects/${projectId}/domain`, { domain: domainInput.trim() });
      qc.invalidateQueries({ queryKey: ['bots'] });
      toast('Domain added. Configure CNAME in your DNS.', 'success');
      setDomainInput('');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to add domain', 'error');
    } finally { setSaving(false); }
  };

  const handleRemove = async () => {
    if (!projectId || !confirm('Remove custom domain?')) return;
    try {
      await api.delete(`/projects/${projectId}/domain`);
      qc.invalidateQueries({ queryKey: ['bots'] });
      toast('Domain removed', 'success');
    } catch { toast('Failed', 'error'); }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6">
      <div className="flex gap-8">
        <div className="w-64 shrink-0 pt-2">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-5 h-5 rounded-full bg-purple-500/20 flex items-center justify-center text-[10px] text-purple-400 font-bold">6</div>
            <h3 className="text-white text-sm font-semibold">Custom Chat Domain</h3>
          </div>
          <p className="text-muted text-xs leading-relaxed">Use your own domain for the chat page instead of chat.augnovo.com.</p>
        </div>
        <div className="flex-1">
          {customDomain?.domain ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3 bg-surface border border-border rounded-lg px-4 py-3">
                <code className="text-accent text-sm font-mono flex-1">{customDomain.domain}/{bot.slug || '<slug>'}</code>
                <button onClick={handleRemove} className="text-muted hover:text-red-400 transition-colors"><Trash2 size={14} /></button>
              </div>
              <div className="bg-surface border border-border rounded-lg p-4">
                <p className="text-muted text-xs mb-2">Add this CNAME record in your DNS provider:</p>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div><span className="text-dim block mb-1">Type</span><span className="text-white font-mono">CNAME</span></div>
                  <div><span className="text-dim block mb-1">Name</span><span className="text-white font-mono">@</span></div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <span className="text-dim block mb-1">Value</span>
                      <span className="text-white font-mono text-[11px] break-all">{customDomain.cname || 'cname.vercel-dns.com'}</span>
                    </div>
                    <button onClick={() => { navigator.clipboard.writeText(customDomain.cname || 'cname.vercel-dns.com'); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="text-muted hover:text-white transition-colors shrink-0">
                      {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="support.yourcompany.com"
                className="flex-1 bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors"
              />
              <Button onClick={handleAdd} loading={saving} disabled={!domainInput.trim()}>Add Domain</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ChatbotEmbedTabProps {
  bot: Bot;
}

const INSTALLATION_GUIDES = [
  { icon: Globe, title: 'WordPress', description: 'Step by step guide to install on WordPress.', color: 'text-blue-400' },
  { icon: BookOpen, title: 'MERN Stack', description: 'Guide to install on MERN stack apps.', color: 'text-green-400' },
  { icon: Code, title: 'HTML Website', description: 'Add chatbot to your static HTML site.', color: 'text-orange-400' },
  { icon: Layout, title: 'React', description: 'Install chatbot on your React app.', color: 'text-purple-400' },
];

const SAMPLE_MESSAGES = [
  { role: 'bot', text: 'Hi! How can I help you today?', time: '10:30 AM' },
  { role: 'user', text: 'What can you help me with?', time: '10:31 AM' },
  { role: 'bot', text: 'I can answer questions based on the documents and knowledge base that has been uploaded to this bot.', time: '10:31 AM' },
];

export default function ChatbotEmbedTab({ bot }: ChatbotEmbedTabProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const [slug, setSlug] = useState(bot.slug || '');
  const [chatbotName, setChatbotName] = useState(bot.theme?.botName || bot.name);
  const [primaryColor, setPrimaryColor] = useState(bot.theme?.primaryColor || '#7C3AED');
  const [secondaryColor, setSecondaryColor] = useState(bot.theme?.secondaryColor || '#2B2B2C');
  const [backgroundColor, setBackgroundColor] = useState(bot.theme?.backgroundColor || '#1A1A2E');
  const [userBubbleColor, setUserBubbleColor] = useState(bot.theme?.userBubbleColor || '#7C3AED');
  const [botBubbleColor, setBotBubbleColor] = useState(bot.theme?.botBubbleColor || '#2D2D44');
  const [textColor, setTextColor] = useState(bot.theme?.textColor || '#FFFFFF');
  const [welcomeMessage, setWelcomeMessage] = useState(bot.theme?.welcomeMessage || '');
  const [avatarUrl, setAvatarUrl] = useState(bot.theme?.avatarUrl || '');
  const avatarRef = useRef<HTMLInputElement>(null);
  const updateBot = useUpdateBot();
  const { toast } = useToast();

  const saveAppearance = async () => {
    await updateBot.mutateAsync({
      id: bot._id,
      data: {
        name: chatbotName,
        theme: {
          botName: chatbotName,
          primaryColor,
          secondaryColor,
          backgroundColor,
          userBubbleColor,
          botBubbleColor,
          textColor,
          welcomeMessage,
          avatarUrl,
          position: bot.theme?.position || 'bottom-right',
        },
      },
    });
    toast('Appearance saved', 'success');
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setAvatarUrl(reader.result as string);
    reader.readAsDataURL(file);
  };

  const widgetUrl = 'https://app.augnovo.com/widget.js';
  const apiBaseUrl = 'https://au-1960823ef7934b98bfca871a8e3235e4.ecs.us-east-1.on.aws';
  const embedCode = `<script src="${widgetUrl}" data-bot-id="${bot._id}" data-api-key="${bot.apiKey}" data-api-url="${apiBaseUrl}"></script>`;

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-white text-xl font-bold">Chatbot & Embed</h2>
          <p className="text-muted text-sm mt-1">Customize your chatbot, preview changes in real time, and embed it on your website.</p>
        </div>
        <Button variant="outline" loading={updateBot.isPending} onClick={async () => {
          const defaults = {
            botName: bot.name, primaryColor: '#7C3AED', secondaryColor: '#2B2B2C',
            backgroundColor: '#1A1A2E', userBubbleColor: '#7C3AED', botBubbleColor: '#2D2D44',
            textColor: '#FFFFFF', welcomeMessage: 'Hi! How can I help you today?',
            avatarUrl: '', position: 'bottom-right' as const,
          };
          await updateBot.mutateAsync({ id: bot._id, data: { name: bot.name, theme: defaults } });
          setChatbotName(bot.name);
          setPrimaryColor(defaults.primaryColor);
          setSecondaryColor(defaults.secondaryColor);
          setBackgroundColor(defaults.backgroundColor);
          setUserBubbleColor(defaults.userBubbleColor);
          setBotBubbleColor(defaults.botBubbleColor);
          setTextColor(defaults.textColor);
          setWelcomeMessage(defaults.welcomeMessage);
          setAvatarUrl('');
          toast('Reset to defaults', 'success');
        }}>Reset to Default</Button>
      </div>

      {/* Live Preview — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          {/* Left — description */}
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center text-[10px] text-green-400 font-bold">1</div>
              <h3 className="text-white text-sm font-semibold">Live Preview</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Customize your chatbot and preview changes in real time.</p>
          </div>

          {/* Right — website mockup with chat widget */}
          <div className="flex-1 relative">
            <div className="bg-[#0a0a14] rounded-xl overflow-hidden min-h-[480px] relative">
              {/* Fake browser bar */}
              <div className="flex items-center gap-3 px-4 py-3 bg-[#151520] border-b border-[#252535]">
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#333]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-[#333]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-[#333]" />
                </div>
                <div className="flex-1 flex gap-3">
                  <div className="w-16 h-2.5 rounded bg-[#252535]" />
                  <div className="w-12 h-2.5 rounded bg-[#252535]" />
                  <div className="w-20 h-2.5 rounded bg-[#252535]" />
                </div>
                <div className="w-20 h-2.5 rounded bg-[#252535]" />
              </div>

              {/* Website content mockup */}
              <div className="p-8">
                <p className="text-[#333] text-4xl font-bold leading-tight">Your website<br />preview area</p>
                <div className="mt-6 space-y-2">
                  <div className="w-3/5 h-3 rounded bg-[#1a1a2a]" />
                  <div className="w-2/5 h-3 rounded bg-[#1a1a2a]" />
                </div>
              </div>

              {/* Chat widget preview — always open, non-interactive */}
              <div className="absolute bottom-4 right-4">
                <Widget
                  theme={{ primaryColor, secondaryColor, backgroundColor, userBubbleColor, botBubbleColor, textColor, botName: chatbotName, avatarUrl, welcomeMessage }}
                  previewMessages={SAMPLE_MESSAGES.map(m => ({ role: m.role as 'user' | 'bot', content: m.text, time: m.time }))}
                  preview
                  alwaysOpen
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Appearance — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          {/* Left — description */}
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center text-[10px] text-accent font-bold">2</div>
              <h3 className="text-white text-sm font-semibold">Appearance</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Customize how your chatbot looks and feels.</p>
          </div>

          {/* Right — form */}
          <div className="flex-1 bg-surface border border-border rounded-xl p-6">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 mb-6">
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Chatbot Name</label>
                <input value={chatbotName} onChange={(e) => setChatbotName(e.target.value)} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent" />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Welcome Message</label>
                <textarea value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} rows={2} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent resize-none" />
              </div>
            </div>

            <p className="text-muted text-xs font-medium uppercase tracking-wider mb-3">Colors</p>
            <div className="grid grid-cols-3 gap-4 mb-6">
              {[
                { label: 'Header Color', value: primaryColor, set: setPrimaryColor },
                { label: 'Header Text', value: secondaryColor, set: setSecondaryColor },
                { label: 'Chat Background', value: backgroundColor, set: setBackgroundColor },
                { label: 'User Bubble', value: userBubbleColor, set: setUserBubbleColor },
                { label: 'Bot Bubble', value: botBubbleColor, set: setBotBubbleColor },
                { label: 'Text Color', value: textColor, set: setTextColor },
              ].map((c) => (
                <div key={c.label} className="flex flex-col gap-1.5">
                  <label className="text-muted text-xs">{c.label}</label>
                  <div className="flex items-center gap-2 bg-input-bg border border-input-border rounded-lg px-3 py-2">
                    <input type="color" value={c.value} onChange={(e) => c.set(e.target.value)} className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent" />
                    <span className="text-white text-xs font-mono">{c.value.toUpperCase()}</span>
                  </div>
                </div>
              ))}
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
        </div>
        <div className="flex justify-end mt-4"><Button onClick={saveAppearance} loading={updateBot.isPending}>Save Changes</Button></div>
      </div>

      {/* Embed Code — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-green-500/20 flex items-center justify-center text-[10px] text-green-400 font-bold">3</div>
              <h3 className="text-white text-sm font-semibold">Embed on Your Website</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Copy and paste the code below into your website.</p>
          </div>
          <div className="flex-1">
            <div className="bg-[#0a0a14] border border-[#252535] rounded-xl p-6 font-mono text-xs leading-relaxed mb-4">
              <span className="text-gray-500">&lt;</span><span className="text-[#4EC9B0]">script</span>{'\n'}
              {'  '}<span className="text-[#9CDCFE]">src</span><span className="text-gray-500">=</span><span className="text-[#CE9178]">"{widgetUrl}"</span>{'\n'}
              {'  '}<span className="text-[#9CDCFE]">data-bot-id</span><span className="text-gray-500">=</span><span className="text-[#CE9178]">"{bot._id}"</span>{'\n'}
              {'  '}<span className="text-[#9CDCFE]">data-api-key</span><span className="text-gray-500">=</span><span className="text-[#CE9178]">"{bot.apiKey}"</span>{'\n'}
              {'  '}<span className="text-[#9CDCFE]">data-api-url</span><span className="text-gray-500">=</span><span className="text-[#CE9178]">"{apiBaseUrl}"</span>{'\n'}
              <span className="text-gray-500">&gt;&lt;/</span><span className="text-[#4EC9B0]">script</span><span className="text-gray-500">&gt;</span>
            </div>
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => copyText(embedCode, 'embed')}>
                {copied === 'embed' ? <Check size={14} /> : <Copy size={14} />} Copy Code
              </Button>
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-4"><Button>Save Changes</Button></div>
      </div>

      {/* Chat URL (Slug) */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-cyan-500/20 flex items-center justify-center text-[10px] text-cyan-400 font-bold">4</div>
              <h3 className="text-white text-sm font-semibold">Chat Page URL</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Set a unique slug to give your bot its own dedicated chat page.</p>
          </div>
          <div className="flex-1">
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-muted text-xs font-medium mb-1.5 block">Slug</label>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent font-mono"
                  placeholder="e.g. support-bot"
                />
              </div>
              {slug && (
                <div className="flex items-center gap-2 bg-surface border border-border rounded-lg px-4 py-3">
                  <span className="text-muted text-xs">Your bot will be live at:</span>
                  <code className="text-accent text-xs font-mono">chat.augnovo.com/{slug}</code>
                  <button type="button" onClick={() => copyText(`https://chat.augnovo.com/${slug}`, 'slug')} className="ml-auto text-muted hover:text-white transition-colors">
                    {copied === 'slug' ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-4">
          <Button loading={updateBot.isPending} onClick={async () => {
            await updateBot.mutateAsync({ id: bot._id, data: { slug: slug || undefined } });
            toast('Chat URL saved', 'success');
          }}>Save Slug</Button>
        </div>
      </div>

      {/* Authorized Domains — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-yellow-500/20 flex items-center justify-center text-[10px] text-yellow-400 font-bold">5</div>
              <h3 className="text-white text-sm font-semibold">Authorized Domains</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Only these domains can use this chatbot.</p>
          </div>
          <div className="flex-1">
            <div className="flex justify-end mb-3">
              <Button variant="outline" size="sm"><Plus size={14} /> Add Domain</Button>
            </div>
            <div className="border border-border rounded-xl overflow-hidden">
              <div className="grid grid-cols-3 gap-4 px-5 py-3 border-b border-border text-xs text-muted font-medium uppercase tracking-wider">
                <span>Domain</span><span>Added On</span><span>Action</span>
              </div>
              {(bot.allowedDomains || []).length === 0 ? (
                <div className="px-5 py-6 text-center text-muted text-sm">No domains configured.</div>
              ) : (
                bot.allowedDomains.map((d) => (
                  <div key={d._id} className="grid grid-cols-3 gap-4 px-5 py-3.5 border-b border-border last:border-0 items-center">
                    <span className="text-white text-sm">{d.domain}</span>
                    <span className="text-muted text-sm">{new Date(d.addedAt).toLocaleDateString()}</span>
                    <button className="text-muted hover:text-red-400 transition-colors w-fit"><Trash2 size={14} /></button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-4"><Button>Save Changes</Button></div>
      </div>

      {/* Custom Chat Domain — flex layout */}
      <CustomDomainSection bot={bot} />

      {/* Installation Guides — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-blue-500/20 flex items-center justify-center text-[10px] text-blue-400 font-bold">6</div>
              <h3 className="text-white text-sm font-semibold">Installation Guides</h3>
            </div>
            <p className="text-muted text-xs leading-relaxed">Learn how to install the chatbot on different platforms.</p>
          </div>
          <div className="flex-1 grid grid-cols-4 gap-4">
            {INSTALLATION_GUIDES.map((guide) => (
              <div key={guide.title} className="bg-surface border border-border rounded-xl p-4">
                <guide.icon size={22} className={`${guide.color} mb-3`} />
                <p className="text-white text-sm font-semibold mb-1">{guide.title}</p>
                <p className="text-muted text-xs mb-3">{guide.description}</p>
                <button className="text-accent text-xs font-medium hover:underline flex items-center gap-1">View Instructions →</button>
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-end mt-4"><Button>Publish Bot</Button></div>
      </div>
    </div>
  );
}
