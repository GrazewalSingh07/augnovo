import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, RefreshCw, Check } from 'lucide-react';
import api from '@/services/client';
import Button from '@/components/ui/Button';
import type { Bot, BotTheme, BotType } from '@/types/bot';
import { BOT_TYPE_OPTIONS } from '@/types/bot';

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="text-muted text-sm font-medium mb-2 block">{label}</label>
      <div className="flex items-center gap-3">
        <input type="color" value={value} onChange={e => onChange(e.target.value)} className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border border-border" />
        <input value={value} onChange={e => onChange(e.target.value)} className="flex-1 bg-input-bg border border-input-border rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-accent/60 font-mono" />
      </div>
    </div>
  );
}

interface FormState { name: string; slug: string; description: string; type: BotType; customInstructions: string; supportEmail: string; theme: BotTheme; }

export default function BotSettings() {
  const { id }  = useParams<{ id: string }>();
  const qc      = useQueryClient();
  const [copied, setCopied]   = useState(false);
  const [saving, setSaving]   = useState(false);
  const [saved, setSaved]     = useState(false);

  const { data: bot, isLoading } = useQuery<Bot>({ queryKey: ['bot', id], queryFn: () => api.get(`/bots/${id}`).then(r => r.data) });

  const [form, setForm] = useState<FormState>({
    name: '', slug: '', description: '', type: 'general', customInstructions: '', supportEmail: '',
    theme: { primaryColor: '#7B6FFF', secondaryColor: '#1A1A2E', textColor: '#FFFFFF', botName: 'Assistant', welcomeMessage: 'Hi! How can I help you today?', position: 'bottom-right' },
  });

  useEffect(() => {
    if (bot) setForm({ name: bot.name, slug: bot.slug || '', description: bot.description || '', type: bot.type, customInstructions: bot.customInstructions, supportEmail: bot.supportEmail || '', theme: { ...bot.theme } });
  }, [bot]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/bots/${id}`, form);
      qc.invalidateQueries({ queryKey: ['bot', id] });
      qc.invalidateQueries({ queryKey: ['bots'] });
      setSaved(true); setTimeout(() => setSaved(false), 2000);
    } finally { setSaving(false); }
  };

  const setTheme = (key: keyof BotTheme, val: string) => setForm(f => ({ ...f, theme: { ...f.theme, [key]: val } }));

  if (isLoading) return <div className="p-8 text-muted">Loading…</div>;

  return (
    <div className="p-8 max-w-xl">
      <Link to="/" className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-6 transition-colors"><ArrowLeft size={14} /> All Bots</Link>
      <h1 className="text-white text-xl font-semibold mb-1">Bot Settings</h1>
      <p className="text-muted text-sm mb-8">Configure appearance and behaviour</p>

      <form onSubmit={save} className="flex flex-col gap-6">
        <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-4">
          <h2 className="text-white font-medium">General</h2>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Name</label>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors" />
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Slug</label>
            <input value={form.slug} onChange={e => setForm(f => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors font-mono" placeholder="e.g. support-bot" />
            <p className="text-dim text-xs mt-1">Chat URL: {form.slug ? `chat.augnovo.com/${form.slug}` : '—'}</p>
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Description</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors resize-none" />
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Support Email</label>
            <input type="email" value={form.supportEmail} onChange={e => setForm(f => ({ ...f, supportEmail: e.target.value }))} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors" placeholder="support@yourcompany.com" />
            <p className="text-dim text-xs mt-1">Shown to users so they can contact you directly</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-4">
          <h2 className="text-white font-medium">AI Behaviour</h2>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Bot Type</label>
            <select
              value={form.type}
              onChange={e => setForm(f => ({ ...f, type: e.target.value as BotType }))}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors"
            >
              {BOT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <p className="text-dim text-xs mt-1">Determines how the bot responds — tone, style, and domain-specific rules</p>
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Custom Instructions</label>
            <textarea
              value={form.customInstructions}
              onChange={e => setForm(f => ({ ...f, customInstructions: e.target.value }))}
              rows={4}
              maxLength={2000}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors resize-none"
              placeholder="e.g. Always greet users by name. Focus on troubleshooting network issues. Respond in Spanish when asked."
            />
            <p className="text-dim text-xs mt-1">{form.customInstructions.length}/2000 — Additional rules the bot should follow on top of its type behaviour</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-4">
          <h2 className="text-white font-medium">Theme</h2>
          <ColorField label="Primary Color" value={form.theme.primaryColor} onChange={v => setTheme('primaryColor', v)} />
          <ColorField label="Background Color" value={form.theme.secondaryColor} onChange={v => setTheme('secondaryColor', v)} />
          <ColorField label="Text Color" value={form.theme.textColor} onChange={v => setTheme('textColor', v)} />
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Widget Bot Name</label>
            <input value={form.theme.botName} onChange={e => setTheme('botName', e.target.value)} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors" />
          </div>
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Welcome Message</label>
            <textarea value={form.theme.welcomeMessage} onChange={e => setTheme('welcomeMessage', e.target.value)} rows={2} className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors resize-none" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-3">
          <h2 className="text-white font-medium">Integration</h2>
          <p className="text-muted text-xs">Use this API key to embed the widget.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-muted text-xs font-mono truncate">{bot?.apiKey}</code>
            <button type="button" onClick={() => { navigator.clipboard.writeText(bot?.apiKey || ''); setCopied(true); setTimeout(() => setCopied(false), 2000); }} className="p-2 text-muted hover:text-white border border-border rounded-lg hover:bg-white/5 transition-colors">
              {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
            </button>
            <button type="button" onClick={async () => { if (!confirm('Regenerate API key?')) return; await api.post(`/bots/${id}/regenerate-key`); qc.invalidateQueries({ queryKey: ['bot', id] }); }} className="p-2 text-muted hover:text-white border border-border rounded-lg hover:bg-white/5 transition-colors">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <Button type="submit" loading={saving} size="lg" className="w-full">
          {saved ? '✓ Saved' : 'Save Changes'}
        </Button>
      </form>
    </div>
  );
}
