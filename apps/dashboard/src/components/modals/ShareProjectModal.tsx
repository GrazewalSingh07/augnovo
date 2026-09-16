import { useState } from 'react';
import { X, Share2 } from 'lucide-react';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import api from '@/services/client';

interface Props {
  projectId: string;
  projectName: string;
  onClose: () => void;
}

export default function ShareProjectModal({ projectId, projectName, onClose }: Props) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    try {
      await api.post('/client-auth/invite', { projectId, email: email.trim(), name: name.trim() });
      toast(`Invite sent to ${email.trim()}`, 'success');
      onClose();
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to send invite', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-[420px] p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
              <Share2 size={15} className="text-accent" />
            </div>
            <div>
              <h3 className="text-white text-base font-semibold">Share with Client</h3>
              <p className="text-muted text-xs">{projectName}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Client Email *"
            type="email"
            placeholder="client@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
            required
          />
          <Input
            label="Client Name (optional)"
            placeholder="Jane Smith"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="text-dim text-xs -mt-1">
            They'll receive a link to set up their password and view the client portal.
          </p>
          <div className="flex justify-end gap-3 mt-1">
            <Button variant="outline" type="button" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={loading} disabled={!email.trim()}>
              Send Invite
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
