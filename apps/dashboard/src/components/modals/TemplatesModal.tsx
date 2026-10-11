import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Headphones, TrendingUp, GraduationCap, Monitor,
  Users, ShoppingCart, BookOpen, Scale, Bot, Code2, Smartphone,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useTemplates, useCreateFromTemplate, useCreateBot } from '@/hooks/queries';
import { useEntitlements } from '@/hooks/useEntitlements';
import { useToast } from '@/components/ui/Toast';
import type { BotTemplate } from '@/types/bot';

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
  projectId?: string;
}

type Step = 'mode' | 'templates' | 'name-embed' | 'name-pwa';

function toSlug(val: string): string {
  return val
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function toDisplayName(slug: string): string {
  return slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function SlugInput({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <div className="space-y-1.5">
      <input maxLength={200}
        value={value}
        onChange={e => onChange(toSlug(e.target.value))}
        onKeyDown={e => { if (e.key === ' ') { e.preventDefault(); onChange(value + '-'); } }}
        placeholder={placeholder}
        required
        autoFocus={autoFocus}
        className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-accent font-mono"
        spellCheck={false}
      />
      <p className="text-dim text-xs">Only lowercase letters, numbers and hyphens. Spaces auto-convert to <code className="text-muted">-</code></p>
      {value && (
        <p className="text-accent text-xs font-mono">{value}.chat.augnovo.com</p>
      )}
    </div>
  );
}

const iconMap: Record<string, React.ElementType> = {
  headphones: Headphones,
  'trending-up': TrendingUp,
  'graduation-cap': GraduationCap,
  monitor: Monitor,
  users: Users,
  'shopping-cart': ShoppingCart,
  'book-open': BookOpen,
  scale: Scale,
};

function TemplateIcon({ icon }: { icon?: string }) {
  const Icon = (icon && iconMap[icon]) || Bot;
  return <Icon size={22} />;
}

const categoryLabels: Record<string, string> = {
  support: 'Support',
  sales: 'Sales',
  education: 'Education',
  healthcare: 'Healthcare',
  legal: 'Legal',
  ecommerce: 'E-commerce',
  general: 'General',
};

export default function TemplatesModal({ open, onClose, projectId }: TemplatesModalProps) {
  const { data: templates = [], isLoading } = useTemplates();
  const createFromTemplate = useCreateFromTemplate();
  const createBot = useCreateBot();
  const navigate = useNavigate();
  const { can, promptUpgrade } = useEntitlements();
  const { toast } = useToast();
  const canUsePwa = can('customBranding');

  const [step, setStep] = useState<Step>('mode');
  const [selected, setSelected] = useState<BotTemplate | null>(null);
  const [name, setName] = useState('');

  const reset = () => {
    setStep('mode');
    setSelected(null);
    setName('');
  };

  const handleClose = () => {
    onClose();
    setTimeout(reset, 300);
  };

  // ── Step: choose deployment mode ──────────────────────────────────────────
  if (step === 'mode') {
    return (
      <Modal open={open} onClose={handleClose} title="What kind of bot are you building?" subtitle="This determines how your users will access the bot" size="lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
          <button
            type="button"
            onClick={() => setStep('templates')}
            className="text-left p-5 rounded-xl border border-border bg-input-bg hover:border-accent/50 hover:bg-white/5 transition-all group"
          >
            <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center mb-4">
              <Code2 size={20} className="text-accent" />
            </div>
            <h3 className="text-white text-sm font-bold mb-1.5 group-hover:text-accent transition-colors">Embeddable Widget</h3>
            <p className="text-muted text-xs leading-relaxed">Embed the chatbot on your website with a script tag. Visitors chat directly on your site — no login required.</p>
            <ul className="mt-3 space-y-1 text-dim text-xs">
              <li className="flex items-center gap-1.5"><span className="text-green-400">✓</span> Copy-paste embed script</li>
              <li className="flex items-center gap-1.5"><span className="text-green-400">✓</span> No login needed for visitors</li>
              <li className="flex items-center gap-1.5"><span className="text-green-400">✓</span> Lead capture & analytics</li>
            </ul>
          </button>

          <button
            type="button"
            onClick={() => canUsePwa ? setStep('name-pwa') : promptUpgrade({ feature: 'customBranding', label: 'Installable apps' })}
            className={`text-left p-5 rounded-xl border transition-all group relative ${canUsePwa ? 'border-border bg-input-bg hover:border-accent/50 hover:bg-white/5' : 'border-border bg-input-bg opacity-60 cursor-pointer'}`}
          >
            {!canUsePwa && (
              <span className="absolute top-3 right-3 bg-accent/10 text-accent text-[10px] font-semibold px-2 py-0.5 rounded-full border border-accent/20">Pro</span>
            )}
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center mb-4">
              <Smartphone size={20} className="text-purple-400" />
            </div>
            <h3 className="text-white text-sm font-bold mb-1.5 group-hover:text-accent transition-colors">Installable App (PWA)</h3>
            <p className="text-muted text-xs leading-relaxed">Give your team a dedicated chat app they can install on their phone or desktop. Access restricted by email domain.</p>
            <ul className="mt-3 space-y-1 text-dim text-xs">
              <li className="flex items-center gap-1.5"><span className="text-purple-400">✓</span> Install on home screen</li>
              <li className="flex items-center gap-1.5"><span className="text-purple-400">✓</span> Email magic link login</li>
              <li className="flex items-center gap-1.5"><span className="text-purple-400">✓</span> One active session per user</li>
            </ul>
          </button>
        </div>
      </Modal>
    );
  }

  // ── Step: name PWA bot ─────────────────────────────────────────────────────
  if (step === 'name-pwa') {
    const handleCreatePwa = async (e: React.FormEvent) => {
      e.preventDefault();
      const slug = toSlug(name);
      if (!slug) return;
      try {
        const bot = await createBot.mutateAsync({
          name: toDisplayName(slug),
          slug,
          projectId,
          deploymentMode: 'pwa',
          chatAuth: { enabled: true, allowedDomains: [] },
        });
        handleClose();
        navigate(`/bots/${bot._id}?tab=embed`);
      } catch (e: any) {
        toast(e?.response?.data?.message || 'Could not create the app. Please try again.', 'error');
      }
    };

    return (
      <Modal open={open} onClose={handleClose} title="Name your app" subtitle="Installable PWA — access via email login">
        <form onSubmit={handleCreatePwa} className="flex flex-col gap-5 mt-4">
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">App slug *</label>
            <SlugInput value={name} onChange={setName} placeholder="e.g. hr-assistant" autoFocus />
          </div>
          <p className="text-dim text-xs leading-relaxed">
            Add your team's email domain in Access Control after creating — then share the app link.
          </p>
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={() => setStep('mode')}>Back</Button>
            <Button type="submit" loading={createBot.isPending} disabled={!name.trim()}>Create App</Button>
          </div>
        </form>
      </Modal>
    );
  }

  // ── Step: template grid ────────────────────────────────────────────────────
  if (step === 'templates') {
    const handleSelect = (template: BotTemplate) => {
      setSelected(template);
      setName(toSlug(template.name)); // prefill must already be a valid slug
      setStep('name-embed');
    };

    return (
      <Modal open={open} onClose={handleClose} title="Start from a template" subtitle="Choose a template to get started quickly" size="lg">
        <div className="flex items-center mb-4 mt-1">
          <button onClick={() => setStep('mode')} className="text-muted hover:text-white text-xs flex items-center gap-1 transition-colors">
            ← Back
          </button>
        </div>
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-28 bg-input-bg rounded-xl animate-pulse" />
            ))}
          </div>
        ) : templates.length === 0 ? (
          <p className="text-muted text-sm text-center py-8">No templates available.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {templates.map((t: BotTemplate) => (
              <button
                key={t._id}
                type="button"
                onClick={() => handleSelect(t)}
                className="text-left p-4 rounded-xl border border-border bg-input-bg hover:border-accent/40 hover:bg-white/5 transition-all group"
              >
                <div className="flex items-center gap-3 mb-2">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-white"
                    style={{ backgroundColor: (t.theme as any)?.primaryColor || '#7C3AED' }}
                  >
                    <TemplateIcon icon={t.icon} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-white text-sm font-semibold truncate group-hover:text-accent transition-colors">{t.name}</h3>
                    <span className="text-dim text-xs">{categoryLabels[t.category] || t.category}</span>
                  </div>
                </div>
                <p className="text-muted text-xs leading-relaxed line-clamp-2">{t.description}</p>
              </button>
            ))}
          </div>
        )}
      </Modal>
    );
  }

  // ── Step: name embed bot ───────────────────────────────────────────────────
  if (step === 'name-embed' && selected) {
    const handleCreate = async (e: React.FormEvent) => {
      e.preventDefault();
      const slug = toSlug(name);
      if (!slug) return;
      try {
        const bot = await createFromTemplate.mutateAsync({
          templateId: selected._id,
          data: { name: toDisplayName(slug), slug, projectId },
        });
        handleClose();
        navigate(`/bots/${bot._id}?tab=knowledge`);
      } catch (e: any) {
        toast(e?.response?.data?.message || 'Could not create the bot. Please try again.', 'error');
      }
    };

    return (
      <Modal open={open} onClose={handleClose} title="Name your bot" subtitle={`Based on "${selected.name}" template`}>
        <form onSubmit={handleCreate} className="flex flex-col gap-5 mt-4">
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Bot slug *</label>
            <SlugInput value={name} onChange={setName} placeholder="e.g. support-bot" autoFocus />
          </div>
          <p className="text-dim text-xs">{selected.description}</p>
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={() => { setSelected(null); setName(''); setStep('templates'); }}>Back</Button>
            <Button type="submit" loading={createFromTemplate.isPending} disabled={!name.trim()}>Create Bot</Button>
          </div>
        </form>
      </Modal>
    );
  }

  return null;
}
