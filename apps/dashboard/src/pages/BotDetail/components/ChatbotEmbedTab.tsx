import { useState } from 'react';
import { Copy, Check, Plus, Trash2, Globe, BookOpen, Code, Layout, Minus, X, Send, Smile, Paperclip, MessageSquare } from 'lucide-react';
import type { Bot } from '@/types/bot';
import Button from '@/components/ui/Button';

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
  { role: 'bot', text: 'Hi! I\'m here to answer questions about Ascendion. How can I help you today?', time: '10:30 AM' },
  { role: 'user', text: 'What services does Ascendion offer?', time: '10:31 AM' },
  { role: 'bot', text: 'Ascendion offers digital engineering, product development, data & AI, cloud, and quality engineering services.', time: '10:31 AM' },
];

export default function ChatbotEmbedTab({ bot }: ChatbotEmbedTabProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
  const [chatbotName, setChatbotName] = useState(bot.theme?.botName || bot.name);
  const [primaryColor, setPrimaryColor] = useState(bot.theme?.primaryColor || '#7C3AED');
  const [secondaryColor, setSecondaryColor] = useState(bot.theme?.secondaryColor || '#1E1B2E');
  const [welcomeMessage, setWelcomeMessage] = useState(bot.theme?.welcomeMessage || '');

  const embedCode = `<script src="https://yourdomain.com/widget.js"></script>\n<script>\n  initChat({\n    botId: "${bot._id}"\n  });\n</script>`;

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
        <Button variant="outline">Reset to Default</Button>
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

              {/* Chat widget — both always rendered, animated via CSS */}
              <div
                className={`absolute bottom-4 right-4 w-80 bg-[#1a1a2e] border border-[#2a2a45] rounded-2xl shadow-2xl overflow-hidden flex flex-col origin-bottom-right transition-all duration-300 ease-in-out ${
                  chatOpen
                    ? 'scale-100 opacity-100 translate-y-0'
                    : 'scale-0 opacity-0 translate-y-4 pointer-events-none'
                }`}
                style={{ maxHeight: 420 }}
              >
                {/* Chat header */}
                <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-sm font-bold">{chatbotName[0]?.toUpperCase()}</div>
                    <span className="text-white text-sm font-semibold">{chatbotName || 'Assistant'}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setChatOpen(false)} className="text-white/70 hover:text-white p-1 transition-colors"><Minus size={14} /></button>
                    <button onClick={() => setChatOpen(false)} className="text-white/70 hover:text-white p-1 transition-colors"><X size={14} /></button>
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {SAMPLE_MESSAGES.map((msg, i) => (
                    <div key={i}>
                      <div className={`max-w-[85%] ${msg.role === 'user' ? 'ml-auto' : ''}`}>
                        <div className={`rounded-xl px-3 py-2.5 text-sm ${
                          msg.role === 'user'
                            ? 'bg-gradient-to-r from-[#635EF2] to-[#4540A5] text-white'
                            : 'bg-[#252540] text-white/90'
                        }`}>
                          {msg.text}
                        </div>
                      </div>
                      <div className={`flex items-center gap-1.5 mt-1 ${msg.role === 'user' ? 'justify-end' : ''}`}>
                        {msg.role === 'bot' && <div className="w-4 h-4 rounded-full bg-accent flex items-center justify-center text-[8px] text-white font-bold">{chatbotName[0]?.toUpperCase()}</div>}
                        <span className="text-[10px] text-dim">{msg.time}</span>
                        {msg.role === 'user' && <span className="text-[10px] text-dim">✓✓</span>}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Input */}
                <div className="px-3 py-3 border-t border-[#252540]">
                  <div className="flex items-center gap-2 bg-[#12122a] rounded-full px-4 py-2.5">
                    <input type="text" placeholder="Type your message..." className="flex-1 bg-transparent text-sm text-white placeholder:text-dim outline-none" />
                    <Smile size={16} className="text-dim hover:text-muted cursor-pointer" />
                    <Paperclip size={16} className="text-dim hover:text-muted cursor-pointer" />
                    <button className="w-7 h-7 rounded-full bg-accent flex items-center justify-center"><Send size={12} className="text-white" /></button>
                  </div>
                </div>
              </div>

              {/* Floating button — animated */}
              <button
                onClick={() => setChatOpen(true)}
                className={`absolute bottom-4 right-4 w-14 h-14 rounded-full bg-gradient-to-r from-[#635EF2] to-[#221574] shadow-xl flex items-center justify-center transition-all duration-300 ease-in-out ${
                  chatOpen
                    ? 'scale-0 opacity-0 rotate-90 pointer-events-none'
                    : 'scale-100 opacity-100 rotate-0'
                }`}
              >
                <MessageSquare size={22} className="text-white" />
              </button>
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-4"><Button>Save Changes</Button></div>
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
                <label className="text-white text-sm font-medium">Primary Color</label>
                <div className="flex items-center gap-3 bg-input-bg border border-input-border rounded-xl px-4 py-2.5">
                  <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent" />
                  <span className="text-white text-sm">{primaryColor.toUpperCase()}</span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Welcome Message</label>
                <textarea value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} rows={3} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent resize-none" />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-white text-sm font-medium">Secondary Color</label>
                <div className="flex items-center gap-3 bg-input-bg border border-input-border rounded-xl px-4 py-2.5">
                  <input type="color" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent" />
                  <span className="text-white text-sm">{secondaryColor.toUpperCase()}</span>
                </div>
              </div>
            </div>

            {/* Bot Avatar */}
            <div>
              <label className="text-white text-sm font-medium mb-3 block">Bot Avatar</label>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full flex items-center justify-center text-white text-lg font-bold" style={{ backgroundColor: primaryColor }}>{chatbotName[0]?.toUpperCase()}</div>
                <Button variant="outline" size="sm">Change</Button>
                <button className="w-9 h-9 rounded-lg border border-border flex items-center justify-center text-muted hover:text-red-400 transition-colors">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="flex justify-end mt-4"><Button>Save Changes</Button></div>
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
            <div className="bg-[#0a0a14] border border-[#252535] rounded-xl p-6 font-mono text-xs leading-relaxed min-h-[300px] mb-4">
              <span className="text-gray-500">&lt;</span><span className="text-[#4EC9B0]">script</span> <span className="text-[#9CDCFE]">src</span><span className="text-gray-500">=</span><span className="text-[#CE9178]">"https://yourdomain.com/widget.js"</span><span className="text-gray-500">&gt;&lt;/</span><span className="text-[#4EC9B0]">script</span><span className="text-gray-500">&gt;</span>{'\n'}
              <span className="text-gray-500">&lt;</span><span className="text-[#4EC9B0]">script</span><span className="text-gray-500">&gt;</span>{'\n'}
              {'  '}<span className="text-[#DCDCAA]">initChat</span><span className="text-gray-400">(&#123;</span>{'\n'}
              {'    '}<span className="text-[#9CDCFE]">botId</span><span className="text-gray-400">:</span> <span className="text-[#CE9178]">"{bot._id}"</span>{'\n'}
              {'  '}<span className="text-gray-400">&#125;);</span>{'\n'}
              <span className="text-gray-500">&lt;/</span><span className="text-[#4EC9B0]">script</span><span className="text-gray-500">&gt;</span>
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

      {/* Authorized Domains — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-yellow-500/20 flex items-center justify-center text-[10px] text-yellow-400 font-bold">4</div>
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

      {/* Installation Guides — flex layout */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex gap-8">
          <div className="w-64 shrink-0 pt-2">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-5 h-5 rounded-full bg-blue-500/20 flex items-center justify-center text-[10px] text-blue-400 font-bold">5</div>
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
