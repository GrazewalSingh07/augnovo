import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Link2, Search, Loader2, Check } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useMicrosoftFiles } from '@/hooks/queries/useMicrosoft';
import { resolveMicrosoftLink, fileRef } from '@/services/microsoftApi';
import type { MicrosoftFile } from '@/services/microsoftApi';
import { useToast } from '@/components/ui/Toast';

// Choosing a OneDrive file without Microsoft's picker dialog: the account's
// recent files of the right kind, filterable, plus a pasted sharing link
// for anything not in the list (a file someone shared, a SharePoint library).

interface Props {
  botId: string;
  connectionId: string | null;
  kind: 'excel' | 'word';
  value: MicrosoftFile | null;
  onPick: (file: MicrosoftFile) => void;
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const d = Math.floor(diff / 86_400_000);
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function MicrosoftFilePicker({ botId, connectionId, kind, value, onPick }: Props) {
  const [filter, setFilter] = useState('');
  const [link, setLink] = useState('');
  const [resolving, setResolving] = useState(false);
  const { data, isLoading, error } = useMicrosoftFiles(botId, kind, connectionId);
  const { toast } = useToast();
  const Icon = kind === 'excel' ? FileSpreadsheet : FileText;

  const files = useMemo(() => {
    const list = data?.files ?? [];
    const q = filter.trim().toLowerCase();
    return q ? list.filter((f) => f.name.toLowerCase().includes(q)) : list;
  }, [data, filter]);

  const useLink = async () => {
    const raw = link.trim();
    if (!raw) return;
    setResolving(true);
    try {
      const f = await resolveMicrosoftLink(botId, raw, connectionId);
      if (f.kind !== kind) { toast(`That link is a ${f.kind === 'excel' ? 'workbook' : f.kind === 'word' ? 'Word document' : 'file of another type'}, not a ${kind === 'excel' ? 'workbook' : 'Word document'}`, 'error'); return; }
      onPick(f);
      setLink('');
    } catch (e: any) {
      toast(e?.response?.data?.message || 'Could not open that link', 'error');
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filter your recent ${kind === 'excel' ? 'workbooks' : 'documents'}…`} className="w-full bg-input-bg border border-input-border rounded-xl pl-9 pr-4 py-2.5 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors" />
      </div>
      <div className="rounded-xl border border-border bg-input-bg max-h-56 overflow-y-auto">
        {isLoading ? (
          <p className="text-muted text-xs flex items-center gap-2 px-4 py-3"><Loader2 size={13} className="animate-spin" /> Reading your OneDrive…</p>
        ) : error ? (
          <p className="text-red-300 text-xs px-4 py-3">{(error as any)?.response?.data?.message || 'Could not list your files — reconnect the account or paste a link below.'}</p>
        ) : files.length === 0 ? (
          <p className="text-dim text-xs px-4 py-3">{filter ? 'No file matches that name.' : `No recent ${kind === 'excel' ? 'Excel workbooks' : 'Word documents'} found in this account. Paste the file's link below instead.`}</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {files.map((f) => {
              const picked = value && fileRef(value) === fileRef(f);
              return (
                <li key={fileRef(f)}>
                  <button type="button" onClick={() => onPick(f)} className={`w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/[0.04] transition-colors ${picked ? 'bg-accent/10' : ''}`}>
                    <Icon size={15} className={kind === 'excel' ? 'text-green-400 shrink-0' : 'text-blue-400 shrink-0'} />
                    <span className="min-w-0 flex-1">
                      <span className="text-white text-sm block truncate">{f.name}</span>
                      <span className="text-dim text-[11px]">{ago(f.lastModified)}{f.owner ? ` · ${f.owner}` : ''}</span>
                    </span>
                    {picked && <Check size={14} className="text-accent shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && useLink()} placeholder="…or paste the file's OneDrive / SharePoint link" className="w-full bg-input-bg border border-input-border rounded-xl pl-9 pr-4 py-2.5 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors" />
        </div>
        <Button size="sm" variant="outline" onClick={useLink} loading={resolving} disabled={!link.trim()}>Use link</Button>
      </div>
      {value && <p className="text-xs text-muted">Selected: <span className="text-white">{value.name}</span></p>}
    </div>
  );
}
