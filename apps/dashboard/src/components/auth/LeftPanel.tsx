import { useState } from 'react';
import { Zap, Send, ExternalLink, Key } from 'lucide-react';
import { FEATURE_TABS, FEATURE_CARDS, HERO, CHAT_PREVIEW } from '@/constants/auth';

export default function LeftPanel() {
  const [activeTab, setActiveTab] = useState('integration');
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <div className="flex flex-col h-full px-10 py-10 overflow-y-auto">
      {/* Logo — staggered letters */}
      <div className="mb-12">
        <span className="text-white font-bold tracking-[0.15em] text-lg uppercase">
          <span className="inline-block translate-y-[1px]">A</span>
          <span className="inline-block -translate-y-[2px]">U</span>
          <span className="inline-block translate-y-[2px]">G</span>
          <span className="inline-block -translate-y-[3px] text-accent">N</span>
          <span className="inline-block translate-y-[1px]">O</span>
          <span className="inline-block -translate-y-[1px]">V</span>
          <span className="inline-block translate-y-[2px]">O</span>
        </span>
      </div>

      {/* Hero — centered, larger text */}
      <div className="mb-8 text-center">
        <h1 className="text-[42px] font-bold leading-[1.1] mb-4">
          <span className="text-white">{HERO.line1}</span>
          <br />
          <span className="text-accent-text">{HERO.line2Accent}</span>
          <span className="text-white">{HERO.line2Rest}</span>
        </h1>
        <p className="text-muted text-[15px] leading-relaxed max-w-lg mx-auto">{HERO.subtitle}</p>
      </div>

      {/* Feature Tabs — gradient active, white inactive */}
      <div className="flex items-center justify-center gap-3 mb-8 flex-wrap">
        {FEATURE_TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'flex items-center gap-2 px-6 py-3 rounded-full text-sm font-medium transition-all',
                active
                  ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] text-white'
                  : 'bg-white text-gray-800',
              ].join(' ')}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Chat Preview — dark gradient bg */}
      <div className="rounded-2xl p-5 mb-6 bg-gradient-to-br from-[#151835] to-[#0e1028] border border-[#252952]">
        {/* Ask bar — interactive input */}
        <div className="flex items-center gap-2.5 mb-4">
          <Zap size={16} className="text-accent shrink-0" />
          <input
            type="text"
            placeholder={CHAT_PREVIEW.placeholder}
            className="bg-transparent text-sm text-white placeholder:text-muted outline-none w-full"
          />
        </div>

        {/* Question textarea — interactive with send button */}
        <div className="relative bg-[#1a1e3a] border border-[#2a2f55] rounded-xl px-4 pt-4 pb-12 mb-4">
          <textarea
            placeholder={CHAT_PREVIEW.sampleQuestion}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent text-sm text-white placeholder:text-muted/80 outline-none w-full resize-none min-h-[60px]"
          />
          <button className="absolute bottom-3 right-3 w-9 h-9 rounded-lg bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] flex items-center justify-center hover:opacity-90 transition-opacity">
            <Send size={15} className="text-white" />
          </button>
        </div>

        {/* API card */}
        <div className="bg-[#1a1e3a] border border-[#2a2f55] rounded-xl px-4 py-3.5 mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-accent/20 flex items-center justify-center shrink-0">
              <Key size={14} className="text-accent" />
            </div>
            <div>
              <p className="text-white text-sm font-semibold">{CHAT_PREVIEW.apiCardTitle}</p>
              <p className="text-muted text-xs">{CHAT_PREVIEW.apiCardSub}</p>
            </div>
          </div>
          <button className="flex items-center gap-1.5 text-white text-xs font-medium border border-[#3a3f65] rounded-full px-4 py-2 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0">
            {CHAT_PREVIEW.apiDocsLabel}
            <ExternalLink size={11} />
          </button>
        </div>

        <p className="text-muted text-xs text-center">{CHAT_PREVIEW.footerText}</p>
      </div>

      {/* Feature Cards */}
      <div className="grid grid-cols-3 gap-4">
        {FEATURE_CARDS.map(card => {
          const Icon = card.icon;
          return (
            <div key={card.id} className="bg-[#151835] border border-[#252952] rounded-xl p-4">
              <div className="w-9 h-9 rounded-lg bg-accent/15 flex items-center justify-center mb-3">
                <Icon size={18} className="text-accent" />
              </div>
              <p className="text-white text-sm font-semibold mb-1.5 leading-tight">{card.title}</p>
              <p className="text-muted text-xs leading-relaxed">{card.description}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
