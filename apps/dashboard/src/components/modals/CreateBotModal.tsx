import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useCreateBot } from '@/hooks/queries';
import { BOT_TYPE_OPTIONS, type BotType } from '@/types/bot';
import { sanitizeText } from '@/utils/sanitize';

interface CreateBotModalProps {
  open: boolean;
  onClose: () => void;
  projectId?: string;
}

export default function CreateBotModal({ open, onClose, projectId }: CreateBotModalProps) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<BotType>('general');

  const autoSlug = (val: string) => val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const navigate = useNavigate();
  const createBot = useCreateBot();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const bot = await createBot.mutateAsync({
      name: name.trim(),
      slug: slug.trim() || undefined,
      description: description.trim() || undefined,
      projectId,
      type,
    });
    onClose();
    setName('');
    setDescription('');
    setType('general');
    navigate(`/bots/${bot._id}?tab=knowledge`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Create a new bot" subtitle="Give your bot a name, then upload documents.">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-4">
        <div>
          <label className="text-muted text-sm font-medium mb-1.5 block">Bot Name *</label>
          <Input
            value={name}
            onChange={(e) => { const v = sanitizeText(e.target.value).slice(0, 15); setName(v); setSlug(autoSlug(v)); }}
            placeholder="e.g. Support Bot"
            required
          />
        </div>
        <div>
          <label className="text-muted text-sm font-medium mb-1.5 block">Slug</label>
          <Input
            value={slug}
            onChange={(e) => setSlug(autoSlug(e.target.value).slice(0, 50))}
            placeholder="e.g. support-bot"
          />
          <p className="text-dim text-xs mt-1">Chat URL: {slug ? `chat.augnovo.com/${slug}` : '—'}</p>
        </div>
        <div>
          <label className="text-muted text-sm font-medium mb-1.5 block">Bot Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as BotType)}
            className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors"
          >
            {BOT_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <p className="text-dim text-xs mt-1">Determines how the bot responds — tone, style, and domain-specific behavior</p>
        </div>
        <div>
          <label className="text-muted text-sm font-medium mb-1.5 block">Description</label>
          <textarea maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent/60 transition-colors resize-none placeholder:text-dim"
            placeholder="What does this bot help with?"
          />
        </div>
        <div className="flex justify-end gap-3 mt-2">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={createBot.isPending} disabled={!name.trim()}>
            Create Bot
          </Button>
        </div>
      </form>
    </Modal>
  );
}
