import { Loader2, CheckCircle2, XCircle, FileText, X, RefreshCw } from 'lucide-react';

export type UploadStatus = 'uploading' | 'processing' | 'ready' | 'failed';

export interface UploadItem {
  id: string;
  name: string;
  size: number;
  status: UploadStatus;
  docId?: string;
  error?: string;
}

interface Props {
  items: UploadItem[];
  onDismiss: (id: string) => void;
  onRetry: (id: string) => void;
}

const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

const LABEL: Record<UploadStatus, string> = {
  uploading: 'Uploading…',
  processing: 'Uploaded · indexing…',
  ready: 'Ready to answer from',
  failed: 'Failed',
};

/**
 * Live progress for files the user just picked. Sits directly under the
 * "Add knowledge" tiles so the feedback is where the click happened, not in
 * the documents table further down the page. Each row moves
 * uploading → indexing → ready (or failed, with a retry).
 */
export default function UploadActivity({ items, onDismiss, onRetry }: Props) {
  if (items.length === 0) return null;
  const active = items.filter((i) => i.status === 'uploading' || i.status === 'processing').length;

  return (
    <div className="rounded-2xl border border-accent/30 bg-accent/5 overflow-hidden" aria-live="polite">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06]">
        <p className="text-white text-xs font-semibold flex items-center gap-2">
          {active > 0 ? <Loader2 size={13} className="animate-spin text-accent" /> : <CheckCircle2 size={13} className="text-green-400" />}
          {active > 0
            ? `${active} file${active === 1 ? '' : 's'} in progress — you can keep working, this updates on its own`
            : 'All uploads finished'}
        </p>
        {active === 0 && (
          <button onClick={() => items.forEach((i) => onDismiss(i.id))} className="text-dim hover:text-white text-xs">Clear</button>
        )}
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {items.map((it) => (
          <li key={it.id} className="flex items-center gap-3 px-4 py-2.5">
            <FileText size={15} className="text-muted shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-white text-sm truncate">{it.name}</p>
              <p className={`text-xs mt-0.5 ${it.status === 'failed' ? 'text-red-400' : it.status === 'ready' ? 'text-green-400' : 'text-muted'}`}>
                {it.status === 'failed' ? it.error || LABEL.failed : LABEL[it.status]} · {fmtSize(it.size)}
              </p>
            </div>
            {it.status === 'uploading' && (
              <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden shrink-0" aria-hidden>
                <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] animate-[pulse_1s_ease-in-out_infinite]" />
              </div>
            )}
            {it.status === 'processing' && <Loader2 size={15} className="animate-spin text-accent shrink-0" />}
            {it.status === 'ready' && <CheckCircle2 size={15} className="text-green-400 shrink-0" />}
            {it.status === 'failed' && (
              <>
                <XCircle size={15} className="text-red-400 shrink-0" />
                <button onClick={() => onRetry(it.id)} className="text-accent text-xs flex items-center gap-1 hover:underline shrink-0" title="Try again">
                  <RefreshCw size={11} /> Retry
                </button>
              </>
            )}
            {(it.status === 'ready' || it.status === 'failed') && (
              <button onClick={() => onDismiss(it.id)} className="text-dim hover:text-white shrink-0" aria-label="Dismiss"><X size={13} /></button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
