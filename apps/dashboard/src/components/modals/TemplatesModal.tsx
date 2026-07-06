import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Headphones, TrendingUp, GraduationCap, Monitor,
  Users, ShoppingCart, BookOpen, Scale, Bot,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useTemplates, useCreateFromTemplate } from '@/hooks/queries';
import type { BotTemplate } from '@/types/bot';

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
  projectId?: string;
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
  const navigate = useNavigate();

  const [selected, setSelected] = useState<BotTemplate | null>(null);
  const [name, setName] = useState('');

  const handleSelect = (template: BotTemplate) => {
    setSelected(template);
    setName(template.name);
  };

  const handleBack = () => {
    setSelected(null);
    setName('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !name.trim()) return;
    const bot = await createFromTemplate.mutateAsync({
      templateId: selected._id,
      data: { name: name.trim(), projectId },
    });
    onClose();
    setSelected(null);
    setName('');
    navigate(`/bots/${bot._id}?tab=knowledge`);
  };

  // Name-prompt step
  if (selected) {
    return (
      <Modal open={open} onClose={onClose} title="Name your bot" subtitle={`Based on "${selected.name}" template`}>
        <form onSubmit={handleCreate} className="flex flex-col gap-5 mt-4">
          <div>
            <label className="text-muted text-sm font-medium mb-1.5 block">Bot Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Support Bot"
              required
              autoFocus
            />
          </div>
          <p className="text-dim text-xs">
            {selected.description}
          </p>
          <div className="flex justify-end gap-3 mt-2">
            <Button variant="outline" type="button" onClick={handleBack}>
              Back
            </Button>
            <Button type="submit" loading={createFromTemplate.isPending} disabled={!name.trim()}>
              Create Bot
            </Button>
          </div>
        </form>
      </Modal>
    );
  }

  // Template grid
  return (
    <Modal open={open} onClose={onClose} title="Start from a template" subtitle="Choose a template to get started quickly" size="lg">
      {isLoading ? (
        <div className="grid grid-cols-2 gap-3 mt-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 bg-input-bg rounded-xl animate-pulse" />
          ))}
        </div>
      ) : templates.length === 0 ? (
        <p className="text-muted text-sm text-center py-8">No templates available.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 mt-4">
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
                  <h3 className="text-white text-sm font-semibold truncate group-hover:text-accent transition-colors">
                    {t.name}
                  </h3>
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
