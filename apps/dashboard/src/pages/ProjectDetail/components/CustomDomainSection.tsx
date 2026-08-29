import { useState } from 'react';
import { Globe, Check, Clock, X, Copy } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { useSetProjectDomain, useRemoveProjectDomain } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import type { Project } from '@/types/project';

interface CustomDomainSectionProps {
  project: Project;
}

const cleanDomain = (raw: string) =>
  raw.trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
    .replace(/^www\./, '');

const isValidDomain = (d: string) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d);

export default function CustomDomainSection({ project }: CustomDomainSectionProps) {
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);
  const setDomain = useSetProjectDomain();
  const removeDomain = useRemoveProjectDomain();
  const { toast, confirm } = useToast();

  const current = project.customDomain;

  const handleAdd = async () => {
    const cleaned = cleanDomain(input);
    if (!cleaned) return;
    if (!isValidDomain(cleaned)) {
      toast('That doesn\'t look like a valid domain (e.g. chat.example.com)', 'error');
      return;
    }
    try {
      await setDomain.mutateAsync({ id: project._id, domain: cleaned });
      setInput('');
      toast('Domain added. Point your DNS as shown below to verify.', 'success');
    } catch (e: any) {
      // 402 is caught globally by the axios interceptor → UpgradeModal opens
      if (e.response?.status !== 402) {
        toast(e.response?.data?.message || 'Failed to add domain', 'error');
      }
    }
  };

  const handleRemove = async () => {
    if (!(await confirm(`Remove ${current?.domain}? The chat page will stop serving from this domain.`))) return;
    try {
      await removeDomain.mutateAsync(project._id);
      toast('Domain removed.', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to remove', 'error');
    }
  };

  const copyCname = () => {
    if (!current?.cname) return;
    navigator.clipboard.writeText(current.cname);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <h2 className="text-white text-lg font-bold">Custom Domain</h2>
        <div className="w-8 h-0.5 bg-accent rounded-full" />
      </div>

      <div className="bg-card border border-border rounded-2xl p-5">
        {!current ? (
          <>
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0">
                <Globe size={18} className="text-accent" />
              </div>
              <div>
                <p className="text-white text-sm font-medium">Host the chat page on your own domain</p>
                <p className="text-muted text-xs mt-1">
                  Add a subdomain like <code className="text-accent">chat.yourdomain.com</code> and point a CNAME to us.
                  Visitors will see your bot under your brand instead of <code>chat.augnovo.com</code>.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <div className="flex-1">
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="chat.yourdomain.com"
                  onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                />
              </div>
              <Button onClick={handleAdd} loading={setDomain.isPending} disabled={!input.trim()}>
                Add domain
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center">
                  <Globe size={18} className="text-accent" />
                </div>
                <div>
                  <p className="text-white text-sm font-medium">{current.domain}</p>
                  {current.verified ? (
                    <span className="inline-flex items-center gap-1 text-green-400 text-xs mt-1">
                      <Check size={12} /> Verified — serving traffic
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-yellow-400 text-xs mt-1">
                      <Clock size={12} /> Waiting on DNS
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={handleRemove}
                disabled={removeDomain.isPending}
                className="text-muted hover:text-red-400 transition-colors text-xs flex items-center gap-1"
              >
                <X size={14} /> Remove
              </button>
            </div>

            {!current.verified && (
              <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-xl p-4 mt-2">
                <p className="text-white text-xs font-medium mb-2">Point DNS to complete setup</p>
                <p className="text-muted text-xs mb-3">
                  Add this CNAME record on <span className="text-white">{current.domain?.split('.').slice(1).join('.') || 'your DNS provider'}</span>:
                </p>
                <div className="flex items-center gap-3 mb-3">
                  <div className="flex-1 text-xs text-muted">
                    <div className="flex gap-4">
                      <div>
                        <p className="text-dim uppercase tracking-wide text-[10px] font-semibold">Type</p>
                        <p className="text-white font-mono mt-0.5">CNAME</p>
                      </div>
                      <div>
                        <p className="text-dim uppercase tracking-wide text-[10px] font-semibold">Name</p>
                        <p className="text-white font-mono mt-0.5">{current.domain?.split('.')[0] || 'subdomain'}</p>
                      </div>
                      <div className="flex-1">
                        <p className="text-dim uppercase tracking-wide text-[10px] font-semibold">Value</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <code className="text-white font-mono truncate">{current.cname}</code>
                          <button onClick={copyCname} className="text-accent hover:text-white transition-colors">
                            {copied ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <p className="text-muted text-[11px]">
                  DNS can take a few minutes to propagate. Refresh this page after adding the record.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
