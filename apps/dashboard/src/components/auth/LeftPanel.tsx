import React, { useState } from 'react';
import { Zap, ExternalLink } from 'lucide-react';
import { FEATURE_TABS, FEATURE_CARDS, HERO, CHAT_PREVIEW } from '@/constants/auth';

export default function LeftPanel() {
  const [activeTab, setActiveTab] = useState('integration');

  return (
    <div className="flex flex-col h-full px-8 py-8 overflow-y-auto">
      {/* Logo */}
      <div className="flex items-center gap-2 mb-10">
        <div className="w-7 h-7 rounded-lg bg-accent/20 flex items-center justify-center">
          <Zap size={14} className="text-accent" fill="currentColor" />
        </div>
        <span className="text-white font-bold tracking-widest text-xs uppercase">Augnovo</span>
      </div>

      {/* Hero */}
      <div className="mb-6">
        <h1 className="text-[28px] font-bold leading-tight mb-3">
          <span className="text-white">{HERO.line1}</span>
          <br />
          <span className="text-accent-text">{HERO.line2Accent}</span>
          <span className="text-white">{HERO.line2Rest}</span>
        </h1>
        <p className="text-muted text-[13px] leading-relaxed max-w-xs">{HERO.subtitle}</p>
      </div>

      {/* Feature Tabs */}
      <div className="flex items-center gap-2 mb-5 flex-wrap">
        {FEATURE_TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium transition-all',
                active
                  ? 'bg-accent text-white'
                  : 'bg-card border border-border text-muted hover:text-white',
              ].join(' ')}
            >
              <Icon size={11} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Chat Preview */}
      <div className="border border-dashed border-accent/25 rounded-2xl p-4 mb-5 bg-card/30">
        {/* Ask bar */}
        <div className="flex items-center gap-2 bg-input-bg border border-input-border rounded-xl px-3 py-2.5 mb-4">
          <Zap size={12} className="text-accent shrink-0" />
          <span className="text-dim text-xs">{CHAT_PREVIEW.placeholder}</span>
        </div>

        {/* Chat bubble */}
        <div className="bg-auth-right rounded-xl px-3 py-2.5 mb-3">
          <p className="text-muted text-xs leading-relaxed">{CHAT_PREVIEW.sampleQuestion}</p>
        </div>

        {/* API card */}
        <div className="bg-input-bg border border-input-border rounded-xl px-3 py-3 mb-3 flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <div className="w-4 h-4 rounded bg-accent/20 flex items-center justify-center">
                <Zap size={9} className="text-accent" />
              </div>
              <p className="text-white text-[11px] font-semibold">{CHAT_PREVIEW.apiCardTitle}</p>
            </div>
            <p className="text-dim text-[10px] leading-relaxed">{CHAT_PREVIEW.apiCardSub}</p>
          </div>
          <button className="flex items-center gap-1 text-accent text-[10px] font-medium whitespace-nowrap hover:underline shrink-0">
            {CHAT_PREVIEW.apiDocsLabel}
            <ExternalLink size={9} />
          </button>
        </div>

        <p className="text-dim text-[10px] text-center">{CHAT_PREVIEW.footerText}</p>
      </div>

      {/* Feature Cards */}
      <div className="grid grid-cols-3 gap-3">
        {FEATURE_CARDS.map(card => {
          const Icon = card.icon;
          return (
            <div key={card.id} className="bg-card border border-border rounded-xl p-3">
              <div className="w-6 h-6 rounded-lg bg-accent/15 flex items-center justify-center mb-2">
                <Icon size={12} className="text-accent" />
              </div>
              <p className="text-white text-[11px] font-semibold mb-1 leading-tight">{card.title}</p>
              <p className="text-dim text-[10px] leading-relaxed">{card.description}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
