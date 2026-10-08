import { useState, useRef } from 'react';
import { Upload, FileText, Trash2, CheckCircle, XCircle, Loader } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useDocuments, useUploadDocument, useDeleteDocument } from '@/hooks/queries';
import { getApiErrorMessage } from '@/services/apiError';

const ALLOWED_EXTS = ['.pdf', '.txt', '.md', '.markdown'];

interface DocumentsModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
  botName: string;
}

const statusIcon: Record<string, React.ReactNode> = {
  ready:      <CheckCircle size={14} className="text-green-400" />,
  failed:     <XCircle size={14} className="text-red-400" />,
  processing: <Loader size={14} className="text-yellow-400 animate-spin" />,
};

const statusColor: Record<string, string> = {
  ready: 'text-green-400',
  failed: 'text-red-400',
  processing: 'text-yellow-400',
};

export default function DocumentsModal({ open, onClose, botId, botName }: DocumentsModalProps) {
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: docs = [], isLoading } = useDocuments(botId);
  const uploadDoc = useUploadDocument();
  const deleteDoc = useDeleteDocument();
  const { toast, confirm } = useToast();

  const handleUpload = async (file: File | null | undefined) => {
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) {
      return toast(`Only ${ALLOWED_EXTS.join(', ')} files are supported`, 'error');
    }
    try {
      await uploadDoc.mutateAsync({ botId, file });
      toast('Document uploaded', 'success');
    } catch (err) {
      toast(getApiErrorMessage(err), 'error');
    }
  };

  const handleDelete = async (docId: string) => {
    if (!(await confirm('Delete this document?'))) return;
    try {
      await deleteDoc.mutateAsync({ botId, docId });
      toast('Document deleted', 'success');
    } catch (err) {
      toast(getApiErrorMessage(err), 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={botName} subtitle="Upload PDF, TXT, or Markdown documents for your bot to learn from" size="lg">
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files[0]); }}
        onClick={() => !uploadDoc.isPending && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors mb-5 ${
          dragOver ? 'border-accent bg-accent/5' : 'border-border hover:border-border/80'
        }`}
      >
        <input ref={fileRef} type="file" accept=".pdf,.csv,.txt,.md,.markdown" className="hidden" onChange={(e) => handleUpload(e.target.files?.[0])} />
        <Upload size={28} className={`mx-auto mb-3 ${dragOver ? 'text-accent' : 'text-muted'}`} />
        {uploadDoc.isPending ? (
          <p className="text-muted text-sm">Uploading...</p>
        ) : (
          <>
            <p className="text-white text-sm font-medium mb-1">Drop a file here or click to upload</p>
            <p className="text-muted text-xs">Max 50MB · PDF, TXT, or Markdown</p>
          </>
        )}
      </div>

      {/* Document list */}
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(2)].map((_, i) => (
            <div key={i} className="h-14 bg-surface border border-border rounded-lg animate-pulse" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <p className="text-muted text-sm text-center py-6">No documents yet.</p>
      ) : (
        <div className="space-y-2 max-h-[300px] overflow-y-auto">
          {docs.map((doc) => (
            <div key={doc._id} className="bg-surface border border-border rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileText size={16} className="text-muted flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-white text-sm font-medium truncate">{doc.docTitle || doc.originalName}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {statusIcon[doc.status]}
                    <span className={`text-xs ${statusColor[doc.status]}`}>
                      {doc.status === 'ready' ? `Ready · ${doc.pageCount} pages` : doc.status === 'failed' ? 'Failed' : 'Processing...'}
                    </span>
                  </div>
                </div>
              </div>
              <button onClick={() => handleDelete(doc._id)} className="text-muted hover:text-red-400 transition-colors">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
