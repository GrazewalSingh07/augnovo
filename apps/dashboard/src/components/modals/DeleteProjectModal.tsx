import { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, Loader2 } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import api from '@/services/client';

interface Impact {
  project: { _id: string; name: string };
  counts: {
    bots: number;
    documents: number;
    messages: number;
    sessions: number;
    leads: number;
    crawledPages: number;
    crawlJobs: number;
  };
}

interface DeleteProjectModalProps {
  open: boolean;
  projectId: string | null;
  projectName?: string;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

const LABELS: Array<{ key: keyof Impact['counts']; singular: string; plural: string }> = [
  { key: 'bots',         singular: 'bot',            plural: 'bots' },
  { key: 'documents',    singular: 'document',       plural: 'documents' },
  { key: 'messages',     singular: 'message',        plural: 'messages' },
  { key: 'sessions',     singular: 'conversation',   plural: 'conversations' },
  { key: 'leads',        singular: 'lead',           plural: 'leads' },
  { key: 'crawledPages', singular: 'crawled page',   plural: 'crawled pages' },
];

export default function DeleteProjectModal({ open, projectId, projectName, onClose, onConfirm }: DeleteProjectModalProps) {
  const [impact, setImpact] = useState<Impact | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !projectId) {
      setImpact(null);
      setConfirmText('');
      return;
    }
    setLoading(true);
    api.get<Impact>(`/projects/${projectId}/delete-impact`)
      .then((r) => setImpact(r.data))
      .catch(() => setImpact(null))
      .finally(() => setLoading(false));
  }, [open, projectId]);

  const displayName = impact?.project.name || projectName || 'this project';
  const canDelete = confirmText.trim().toLowerCase() === displayName.trim().toLowerCase();

  const doDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const nonZeroRows = impact ? LABELS.filter((l) => impact.counts[l.key] > 0) : [];

  return (
    <Modal open={open} onClose={onClose} title="Delete project" size="md">
      <div className="space-y-5 mt-2">
        <div className="flex items-start gap-3 bg-red-500/5 border border-red-500/20 rounded-xl px-4 py-3">
          <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-white text-sm font-medium">
              This will permanently delete <span className="text-red-400">{displayName}</span> and everything inside it.
            </p>
            <p className="text-muted text-xs mt-1">This action can't be undone.</p>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-muted text-sm">
            <Loader2 size={14} className="animate-spin" /> Checking what will be deleted…
          </div>
        ) : impact ? (
          <div>
            <p className="text-muted text-xs font-medium mb-2 uppercase tracking-wide">
              What gets removed
            </p>
            {nonZeroRows.length > 0 ? (
              <ul className="space-y-1.5">
                {nonZeroRows.map((row) => (
                  <li key={row.key} className="flex items-center gap-2 text-white text-sm">
                    <span className="w-1 h-1 rounded-full bg-red-400" />
                    <span className="font-semibold">{impact.counts[row.key].toLocaleString()}</span>
                    <span className="text-muted">
                      {impact.counts[row.key] === 1 ? row.singular : row.plural}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted text-sm italic">Empty project — nothing else will be removed.</p>
            )}
            <p className="text-dim text-[11px] mt-3">
              Historical billing records (token usage / cost data) are retained.
            </p>
          </div>
        ) : null}

        {impact && (
          <div>
            <label className="text-muted text-xs font-medium block mb-1.5">
              Type <span className="text-white font-mono">{displayName}</span> to confirm
            </label>
            <input maxLength={200}
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={displayName}
              className="w-full bg-input-bg border border-input-border rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-red-400"
              autoFocus
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={deleting}>
            Cancel
          </Button>
          <button
            onClick={doDelete}
            disabled={!canDelete || deleting}
            className="inline-flex items-center gap-1.5 bg-red-500 hover:bg-red-500/90 disabled:opacity-40 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          >
            {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Delete project
          </button>
        </div>
      </div>
    </Modal>
  );
}
