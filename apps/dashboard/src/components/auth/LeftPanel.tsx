import { useState } from 'react';
import { Zap, BookOpen, BarChart3, FileText, Code, MessageSquare, Shield } from 'lucide-react';
import Logo from '@/components/ui/Logo';

const TABS = [
  { id: 'integration', label: 'Integration', icon: Zap },
  { id: 'knowledge', label: 'Knowledge Store', icon: BookOpen },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

const TAB_CONTENT: Record<string, { icon: any; title: string; description: string }[]> = {
  integration: [
    { icon: Code, title: 'One-Line Embed', description: 'Paste one script tag — works on any website, framework, or CMS' },
    { icon: MessageSquare, title: 'Encrypted Auth Keys', description: 'Each bot gets a unique encrypted key — no credentials exposed' },
    { icon: Zap, title: 'All Frameworks Supported', description: 'React, Vue, Angular, Next.js, WordPress, Shopify and more' },
    { icon: Shield, title: 'Secure by Default', description: 'HTTPS only, API key protected, no data leaks between bots' },
  ],
  knowledge: [
    { icon: FileText, title: 'PDF & Document Upload', description: 'Upload PDFs, text files, and markdown — auto-indexed by AI' },
    { icon: BookOpen, title: 'Tree-Structured Retrieval', description: 'PageIndex builds a navigable tree from your documents for precise answers' },
    { icon: Zap, title: 'Real-Time Indexing', description: 'Upload a document, bot learns it instantly — no retraining needed' },
    { icon: Shield, title: 'Knowledge Isolation', description: 'Each bot has its own knowledge base — no data leaks between bots' },
  ],
  analytics: [
    { icon: BarChart3, title: 'Token Usage Tracking', description: 'See exactly how many tokens each bot and project consumes' },
    { icon: MessageSquare, title: 'Conversation History', description: 'Review every chat session with full message history' },
    { icon: BookOpen, title: 'Source Citations', description: 'Every answer links to the document, sheet or page it came from' },
    { icon: Zap, title: 'Usage Limits & Billing', description: 'Token-based billing with clear usage dashboards' },
  ],
};

const STATS = [
  { value: '5 min', label: 'Setup Time' },
  { value: 'No', label: 'Code Required' },
  { value: 'Free', label: 'To Start' },
];

export default function LeftPanel() {
  const [activeTab, setActiveTab] = useState('integration');

  return (
    <div className="flex flex-col h-full px-10 py-10 overflow-y-auto">
      <div className="mb-12">
        <Logo size="md" />
      </div>

      {/* Hero */}
      <div className="mb-8 text-center">
        <h1 className="text-[42px] font-bold leading-[1.1] mb-4">
          <span className="text-white">Build Intelligent</span>
          <br />
          <span className="text-accent-text">Chatbots </span>
          <span className="text-white">That Scale</span>
        </h1>
        <p className="text-muted text-[15px] leading-relaxed max-w-lg mx-auto">
          Create, customize, and deploy AI-powered chat experiences across your websites, products, and customer support channels.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-center gap-3 mb-8 flex-wrap">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium transition-all ${
                active ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white' : 'bg-white text-gray-800'
              }`}>
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Quick Links */}
      <div className="rounded-2xl p-5 mb-6 bg-gradient-to-br from-[#151835] to-[#0e1028] border border-[#252952]">
        <div className="space-y-2">
          {(TAB_CONTENT[activeTab] || []).map((item) => (
            <div key={item.title}
              className="flex items-center gap-3 bg-[#1a1e3a] border border-[#2a2f55] rounded-xl px-4 py-3">
              <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                <item.icon size={14} className="text-accent" />
              </div>
              <div>
                <p className="text-white text-sm font-medium">{item.title}</p>
                <p className="text-muted text-xs">{item.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        {STATS.map(stat => (
          <div key={stat.label} className="bg-[#151835] border border-[#252952] rounded-xl p-4 text-center">
            <p className="text-accent text-2xl font-bold mb-1">{stat.value}</p>
            <p className="text-muted text-xs">{stat.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
