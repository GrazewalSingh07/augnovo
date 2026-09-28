import { useState } from 'react';
import { AlignLeft } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useUploadDocument } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';

interface AddTextContentModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
}

export default function AddTextContentModal({ open, onClose, botId }: AddTextContentModalProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const uploadDoc = useUploadDocument();
  const { toast } = useToast();

  const handleSave = async () => {
    if (!title.trim()) { toast('Title is required', 'error'); return; }
    if (!body.trim()) { toast('Content body cannot be empty', 'error'); return; }

    const content = `${title.trim()}\n\n${body}`;
    const blob = new Blob([content], { type: 'text/plain' });
    const file = new File([blob], `${title.trim().replace(/\s+/g, '_')}.txt`, { type: 'text/plain' });

    try {
      await uploadDoc.mutateAsync({ botId, file });
      toast('Text content added', 'success');
      setTitle('');
      setBody('');
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save content — please try again', 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      {/* Custom header matching Figma */}
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-6">
          <AlignLeft size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Add Text Content</h2>
        </div>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Content Title</label>
            <input maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Company Overview"
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Content Body</label>
            <textarea maxLength={100000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Paste your text content here..."
              rows={8}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors resize-none"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} loading={uploadDoc.isPending} disabled={!title.trim() || !body.trim()}>
            Save Content
          </Button>
        </div>
      </div>
    </Modal>
  );
}
