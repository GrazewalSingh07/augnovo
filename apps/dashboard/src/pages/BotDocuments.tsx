import React, { useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, FileText, Trash2, CheckCircle, XCircle, Loader, ArrowLeft, MessageSquare } from 'lucide-react';
import api from '@/services/client';
import type { Bot, BotDocument } from '@/types/bot';

const statusIcon: Record<string, React.ReactNode> = {
  ready:      <CheckCircle size={14} className="text-green-400" />,
  failed:     <XCircle size={14} className="text-red-400" />,
  processing: <Loader size={14} className="text-yellow-400 animate-spin" />,
};
const statusColor: Record<string, string> = {
  ready: 'text-green-400', failed: 'text-red-400', processing: 'text-yellow-400',
};

export default function BotDocuments() {
  const { id } = useParams<{ id: string }>();
  const qc     = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver]   = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: bot } = useQuery<Bot>({ queryKey: ['bot', id], queryFn: () => api.get(`/bots/${id}`).then(r => r.data) });
  const { data: docs = [], isLoading } = useQuery<BotDocument[]>({
    queryKey: ['docs', id],
    queryFn: () => api.get(`/bots/${id}/documents`).then(r => r.data),
    refetchInterval: (q) => q.state.data?.some((d: BotDocument) => d.status === 'processing') ? 3000 : false,
  });

  const upload = async (file: File | null | undefined) => {
    if (!file || file.type !== 'application/pdf') return alert('Only PDF files supported');
    setUploading(true);
    const form = new FormData();
    form.append('file', file);
    try {
      await api.post(`/bots/${id}/documents`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      qc.invalidateQueries({ queryKey: ['docs', id] });
    } catch (err: any) {
      alert(err.response?.data?.message || 'Upload failed');
    } finally { setUploading(false); }
  };

  const remove = async (docId: string) => {
    if (!confirm('Delete this document?')) return;
    await api.delete(`/bots/${id}/documents/${docId}`);
    qc.invalidateQueries({ queryKey: ['docs', id] });
  };

  return (
    <div className="p-8 max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link to="/" className="flex items-center gap-1.5 text-muted hover:text-white text-sm mb-2 transition-colors"><ArrowLeft size={14} /> All Bots</Link>
          <h1 className="text-white text-xl font-semibold">{bot?.name || 'Bot'}</h1>
          <p className="text-muted text-sm">Upload PDF documents for your bot to learn from</p>
        </div>
        <Link to={`/bots/${id}/preview`} className="flex items-center gap-2 bg-accent hover:bg-accent-dim text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
          <MessageSquare size={14} /> Test Bot
        </Link>
      </div>

      <div
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files[0]); }}
        onClick={() => !uploading && fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors mb-6 ${dragOver ? 'border-accent bg-accent/5' : 'border-border hover:border-border/80'}`}
      >
        <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={e => upload(e.target.files?.[0])} />
        <Upload size={28} className={`mx-auto mb-3 ${dragOver ? 'text-accent' : 'text-muted'}`} />
        {uploading
          ? <p className="text-muted text-sm">Uploading…</p>
          : <><p className="text-white text-sm font-medium mb-1">Drop a PDF here or click to upload</p><p className="text-muted text-xs">Max 50MB · PDF only</p></>
        }
      </div>

      {isLoading
        ? <div className="space-y-3">{[...Array(2)].map((_, i) => <div key={i} className="h-14 bg-card border border-border rounded-lg animate-pulse" />)}</div>
        : docs.length === 0
          ? <p className="text-muted text-sm text-center py-8">No documents yet.</p>
          : <div className="space-y-2">
              {docs.map(doc => (
                <div key={doc._id} className="bg-card border border-border rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText size={16} className="text-muted flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-white text-sm font-medium truncate">{doc.docTitle || doc.originalName}</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {statusIcon[doc.status]}
                        <span className={`text-xs ${statusColor[doc.status]}`}>
                          {doc.status === 'ready' ? `Ready · ${doc.pageCount} pages` : doc.status === 'failed' ? 'Failed' : 'Processing…'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button onClick={() => remove(doc._id)} className="text-muted hover:text-red-400 transition-colors"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
      }
    </div>
  );
}
