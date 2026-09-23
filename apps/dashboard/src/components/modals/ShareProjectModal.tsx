import { useState } from 'react';
import { X, Share2, Copy, Check, AlertTriangle } from 'lucide-react';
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
  const [fallbackLink, setFallbackLink] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    try {
      const res = await api.post('/client-auth/invite', { projectId, email: email.trim(), name: name.trim() });
      if (res.data?.emailSent === false && res.data?.joinUrl) {
        // Invite exists but the email didn't go out — let the owner deliver the link
        setFallbackLink(res.data.joinUrl);
        toast('Email delivery failed — copy the invite link and share it directly', 'error');
      } else {
        toast(`Invite sent to ${email.trim()}`, 'success');
        onClose();
      }
    } catch (err: any) {
      toast(err.response?.data?.message || 'Failed to send invite', 'error');
    } finally {
      setLoading(false);
    }
  };

  const copyFallback = () => {
    if (!fallbackLink) return;
    navigator.clipboard.writeText(fallbackLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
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
          {fallbackLink && (
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-3">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle size={13} className="text-yellow-400 shrink-0" />
                <p className="text-yellow-400 text-xs font-medium">Invite created, but the email could not be sent</p>
              </div>
              <p className="text-muted text-xs mb-2">Share this link with your client directly — it expires in 7 days:</p>
              <div className="flex items-center gap-2">
                <code className="text-white text-[11px] bg-input-bg border border-input-border rounded-lg px-2.5 py-2 flex-1 truncate">{fallbackLink}</code>
                <button type="button" onClick={copyFallback} className="text-muted hover:text-white transition-colors shrink-0" title="Copy link">
                  {linkCopied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-3 mt-1">
            <Button variant="outline" type="button" onClick={onClose}>{fallbackLink ? 'Done' : 'Cancel'}</Button>
            {!fallbackLink && (
              <Button type="submit" loading={loading} disabled={!email.trim()}>
                Send Invite
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
