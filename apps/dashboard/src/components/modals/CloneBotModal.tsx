import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useCloneBot } from '@/hooks/queries';

interface CloneBotModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
  botName: string;
}

export default function CloneBotModal({ open, onClose, botId, botName }: CloneBotModalProps) {
  const [name, setName] = useState(`${botName} (Copy)`);
  const navigate = useNavigate();
  const cloneBot = useCloneBot();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const bot = await cloneBot.mutateAsync({ id: botId, data: { name: name.trim() } });
    onClose();
    setName('');
    navigate(`/bots/${bot._id}`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Clone Bot" subtitle={`Create a copy of "${botName}"`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-4">
        <div>
          <label className="text-muted text-sm font-medium mb-1.5 block">New Bot Name *</label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Support Bot (Copy)"
            required
          />
        </div>
        <div className="flex justify-end gap-3 mt-2">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={cloneBot.isPending} disabled={!name.trim()}>
            Clone Bot
          </Button>
        </div>
      </form>
    </Modal>
  );
}
