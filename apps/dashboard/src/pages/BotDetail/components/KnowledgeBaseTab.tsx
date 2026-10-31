import { useState, useRef, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Trash2, Eye, RefreshCw, Search, FileSpreadsheet, PlugZap, ChevronDown, ExternalLink } from 'lucide-react';
import { useDocuments, useUploadDocument, useReprocessDocument, useDeleteDocument, useConnectors, useTestConnector, useDeleteConnector, useSyncDocConnectors } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import AddConnectorModal from '@/components/modals/AddConnectorModal';
import AddDocConnectorModal from '@/components/modals/AddDocConnectorModal';
import AddExcelConnectorModal from '@/components/modals/AddExcelConnectorModal';
import AddWordConnectorModal from '@/components/modals/AddWordConnectorModal';
import WebsiteCrawlModal from './WebsiteCrawlModal';
import KnowledgeSourceTiles from './KnowledgeSourceTiles';
import UploadActivity from './UploadActivity';
import type { UploadItem } from './UploadActivity';
import type { KnowledgeBaseTabProps } from '../types';

// "3 min ago" / "2 h ago" / "yesterday 14:05" — short enough for the source row.
function ago(iso: string): string {
  const t = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function KnowledgeBaseTab({ botId }: KnowledgeBaseTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCrawlModal, setShowCrawlModal] = useState(false);
  const [showConnectorModal, setShowConnectorModal] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [showWordModal, setShowWordModal] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: docs = [], isLoading } = useDocuments(botId);
  const { data: connectors = [] } = useConnectors(botId);
  // Opening this tab re-syncs connected Google Docs that changed (owner-side only, throttled)
  useSyncDocConnectors(botId, connectors.some((c) => c.type === 'google_docs' || c.type === 'word'));
  const uploadDoc = useUploadDocument();
  const reprocessDoc = useReprocessDocument();
  const deleteDoc = useDeleteDocument();
  const [expandedDoc, setExpandedDoc] = useState<string | null>(null);
  const testConnector = useTestConnector();
  const deleteConnector = useDeleteConnector();
  const { toast, confirm } = useToast();
  const queryClient = useQueryClient();

  // Back from Google sign-in (?connector=sheet&google=…): reopen the sheet
  // modal so the owner lands exactly where they left off.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('connector') === 'sheet') setShowConnectorModal(true);
    if (params.get('connector') === 'doc') setShowDocModal(true);
    if (params.get('connector') === 'excel') setShowExcelModal(true);
    if (params.get('connector') === 'word') setShowWordModal(true);
  }, []);

  // Upload queue — feedback starts the instant a file is picked (the
  // documents table is far down the page, so a late toast alone read as
  // "did anything happen?"). Rows track uploading → indexing → ready.
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const pendingFiles = useRef<Map<string, File>>(new Map());
  const patch = (id: string, changes: Partial<UploadItem>) =>
    setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...changes } : u)));

  const runUpload = async (id: string, file: File) => {
    patch(id, { status: 'uploading', error: undefined });
    try {
      const doc = await uploadDoc.mutateAsync({ botId, file });
      pendingFiles.current.delete(id);
      patch(id, { status: doc?.status === 'ready' ? 'ready' : 'processing', docId: doc?._id });
    } catch (e: any) {
      patch(id, { status: 'failed', error: e.response?.data?.message || 'Upload failed — please try again' });
    }
  };

  const handleUpload = (input: FileList | File[] | File | null | undefined) => {
    const files = !input ? [] : input instanceof File ? [input] : Array.from(input);
    if (files.length === 0) return;
    const fresh = files.filter((f) => !uploads.some((u) => u.name === f.name && u.size === f.size && u.status !== 'failed'));
    if (fresh.length < files.length) toast('That file is already uploading', 'error');
    if (fresh.length === 0) return;
    const items: UploadItem[] = fresh.map((f) => ({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: f.name, size: f.size, status: 'uploading' }));
    items.forEach((it, i) => pendingFiles.current.set(it.id, fresh[i]));
    setUploads((list) => [...items, ...list]);
    toast(fresh.length === 1 ? `Uploading ${fresh[0].name}…` : `Uploading ${fresh.length} files…`, 'success');
    items.forEach((it, i) => { void runUpload(it.id, fresh[i]); });
  };

  const retryUpload = (id: string) => {
    const file = pendingFiles.current.get(id);
    if (file) void runUpload(id, file);
    else setUploads((list) => list.filter((u) => u.id !== id));
  };

  // Follow indexing via the documents list (it polls while anything is
  // queued/processing) and flip rows to ready/failed when the server does.
  useEffect(() => {
    setUploads((list) => list.map((u) => {
      if (u.status !== 'processing' || !u.docId) return u;
      const doc = docs.find((d) => d._id === u.docId);
      if (!doc) return u;
      if (doc.status === 'ready') return { ...u, status: 'ready' };
      if (doc.status === 'failed') return { ...u, status: 'failed', error: (doc as any).errorMessage || 'Indexing failed — use Retry in the table below' };
      return u;
    }));
  }, [docs]);

  // Finished rows tidy themselves away after a moment; failures stay.
  useEffect(() => {
    if (!uploads.some((u) => u.status === 'ready')) return;
    const t = setTimeout(() => setUploads((list) => list.filter((u) => u.status !== 'ready')), 8000);
    return () => clearTimeout(t);
  }, [uploads]);

  const handleDelete = async (docId: string) => {
    if (!(await confirm('Delete this document?'))) return;
    try {
      await deleteDoc.mutateAsync({ botId, docId });
      toast('Document deleted', 'success');
    } catch {
      toast('Failed to delete — please try again', 'error');
    }
  };


  return (
    <div className="flex flex-col gap-8">
      {/* Add Knowledge — one tile per source type (see knowledgeSources.ts) */}
      <div>
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h3 className="text-white text-base font-semibold">Add knowledge</h3>
            <p className="text-muted text-sm mt-1">Pick where the bot should learn from. Files and websites are indexed; connected sources are read live when a question needs them.</p>
          </div>
        </div>
        <input
          ref={fileRef} type="file" accept=".pdf,.csv,.txt,.md" multiple className="hidden"
          onChange={(e) => { handleUpload(e.target.files); e.target.value = ''; }}
        />
        <KnowledgeSourceTiles
          uploading={uploads.some((u) => u.status === 'uploading')}
          onDropFiles={(files) => handleUpload(files)}
          onAction={(action) => {
            if (action === 'upload') fileRef.current?.click();
            else if (action === 'crawl') setShowCrawlModal(true);
            else if (action === 'sheets') setShowConnectorModal(true);
            else if (action === 'docs') setShowDocModal(true);
            else if (action === 'excel') setShowExcelModal(true);
            else if (action === 'word') setShowWordModal(true);
          }}
        />
        {uploads.length > 0 && (
          <div className="mt-4">
            <UploadActivity items={uploads} onDismiss={(id) => setUploads((l) => l.filter((u) => u.id !== id))} onRetry={retryUpload} />
          </div>
        )}
      </div>

      <AddConnectorModal
        open={showConnectorModal}
        onClose={() => setShowConnectorModal(false)}
        botId={botId}
      />

      <AddDocConnectorModal
        open={showDocModal}
        onClose={() => setShowDocModal(false)}
        botId={botId}
      />

      <AddExcelConnectorModal open={showExcelModal} onClose={() => setShowExcelModal(false)} botId={botId} />
      <AddWordConnectorModal open={showWordModal} onClose={() => setShowWordModal(false)} botId={botId} />

      <WebsiteCrawlModal
        open={showCrawlModal}
        onClose={() => setShowCrawlModal(false)}
        botId={botId}
        onComplete={() => {
          queryClient.invalidateQueries({ queryKey: ['bots', botId, 'documents'] });
          queryClient.invalidateQueries({ queryKey: ['bots', botId] });
        }}
      />

      {/* Connected Sources — live data the bot fetches at answer time */}
      {connectors.length > 0 && (
        <div>
          <h3 className="text-white text-sm font-semibold mb-1">Connected Sources</h3>
          {connectors.some((c) => c.type === 'google_docs' || c.type === 'word') && (
            <p className="text-dim text-xs mb-4">Connected documents are checked for edits every 15 minutes and re-indexed when they change, at most once an hour. Use the refresh button to re-index one now.</p>
          )}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {connectors.map((conn) => (
              <div key={conn._id} className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border last:border-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${conn.type === 'google_docs' || conn.type === 'word' ? 'bg-blue-500/15' : 'bg-green-500/15'}`}>
                    {conn.type === 'google_docs' || conn.type === 'word'
                      ? <FileText size={16} className="text-blue-400" />
                      : <FileSpreadsheet size={16} className="text-green-400" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-white text-sm font-medium truncate">{conn.name}</p>
                    <p className="text-dim text-xs truncate">
                      {conn.type === 'google_docs' || conn.type === 'word'
                        ? `${conn.type === 'word' ? 'Word document' : 'Google Doc'} · ${conn.config?.wordCount ? `${conn.config.wordCount.toLocaleString()} words · ` : ''}${conn.config?.lastIndexedAt ? `re-indexed ${ago(conn.config.lastIndexedAt)}` : 'not indexed yet'} · ${conn.config?.lastSyncedAt ? `checked for edits ${ago(conn.config.lastSyncedAt)}` : 'not checked yet'}`
                        : `${conn.type === 'excel' ? 'Excel workbook' : 'Google Sheet'}${conn.config?.tabName
                            ? ` · Tab: ${conn.config.tabName}`
                            : conn.config?.tabs?.length ? ` · ${conn.config.tabs.length} ${conn.config.tabs.length === 1 ? 'tab' : 'tabs'}` : ''}`}
                      {conn.description ? ` · ${conn.description}` : ''}
                    </p>
                    {conn.status === 'error' && conn.lastError && (
                      <p className="text-red-400/70 text-[10px] truncate" title={conn.lastError}>{conn.lastError}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {conn.status === 'active' ? <Badge variant="green">Connected</Badge> : <Badge variant="red">Error</Badge>}
                  <button
                    onClick={async () => {
                      try {
                        await testConnector.mutateAsync({ botId, connectorId: conn._id });
                        toast('Connection works', 'success');
                      } catch (e: any) {
                        toast(e.response?.data?.message || 'Connection failed', 'error');
                      }
                    }}
                    disabled={testConnector.isPending}
                    className="text-muted hover:text-white transition-colors disabled:opacity-30"
                    title={conn.type === 'google_docs' || conn.type === 'word' ? 'Sync now' : 'Test connection'}
                  >
                    <PlugZap size={14} />
                  </button>
                  <button
                    onClick={async () => {
                      if (!(await confirm(conn.type === 'google_docs' || conn.type === 'word' ? 'Disconnect this document? Its indexed copy is removed too.' : 'Disconnect this source? The bot will no longer be able to look up its data.'))) return;
                      try {
                        await deleteConnector.mutateAsync({ botId, connectorId: conn._id });
                        toast(conn.type === 'google_docs' || conn.type === 'word' ? 'Document disconnected' : 'Source disconnected', 'success');
                      } catch {
                        toast('Failed to disconnect — please try again', 'error');
                      }
                    }}
                    className="text-muted hover:text-red-400 transition-colors"
                    title="Disconnect"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Uploaded Files */}
      <div>
        <h3 className="text-white text-sm font-semibold mb-4">Uploaded Files</h3>
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {/* Table header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-4 md:px-5 py-4 border-b border-border">
            <div className="flex items-center gap-2 min-w-0">
              <FileText size={14} className="text-accent shrink-0" />
              <span className="text-white text-sm font-semibold shrink-0">Knowledge Sources</span>
              <span className="text-muted text-xs hidden lg:inline truncate">View and manage all the content sources your chatbot can use.</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative flex-1 md:flex-initial">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input maxLength={200}
                  type="text"
                  placeholder="Search sources..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-input-bg border border-input-border rounded-lg pl-9 pr-3 py-2 text-xs text-white outline-none focus:border-accent w-full md:w-44"
                />
              </div>
            </div>
          </div>

          {/* Table body — horizontal-scroll wrapper so the multi-column layout
              stays intact on narrow viewports (thumb-scroll to see actions). */}
          <div className="overflow-x-auto">
          <div className="min-w-[720px]">
          {/* Column headers */}
          <div className="grid grid-cols-[2fr_0.8fr_1fr_1fr_1.2fr_0.8fr] gap-2 px-5 py-3 border-b border-border text-xs text-muted font-medium">
            <span>Name</span>
            <span>Type</span>
            <span>Pages / Size</span>
            <span>Status</span>
            <span>Uploaded On</span>
            <span>Actions</span>
          </div>

          {/* Rows */}
          {isLoading ? (
            <div className="p-6 text-center text-muted text-sm">Loading...</div>
          ) : docs.length === 0 ? (
            <div className="p-6 text-center text-muted text-sm">No documents uploaded yet.</div>
          ) : (
            docs
              .filter((d) => !searchQuery || (d.originalName || '').toLowerCase().includes(searchQuery.toLowerCase()))
              .map((doc) => {
                const ext = doc.originalName?.split('.').pop()?.toUpperCase() || 'PDF';
                const sitePages = doc.pages || [];
                const isExpanded = expandedDoc === doc._id;
                return (
                  <div key={doc._id} className="border-b border-border last:border-0">
                  <div className="grid grid-cols-[2fr_0.8fr_1fr_1fr_1.2fr_0.8fr] gap-2 px-5 py-3 items-center">
                    <div className="min-w-0">
                      <p className="text-white text-sm font-medium truncate">{doc.docTitle || doc.originalName}</p>
                      <p className="text-dim text-xs truncate">{doc.originalName}</p>
                    </div>
                    <Badge variant={doc.source === 'google_docs' || doc.source === 'word' ? 'blue' : 'purple'}>{doc.source === 'google_docs' ? 'GOOGLE DOC' : doc.source === 'word' ? 'WORD' : ext}</Badge>
                    <div className="text-sm">
                      {sitePages.length > 0 ? (
                        <button type="button" onClick={() => setExpandedDoc(isExpanded ? null : doc._id)} className="text-white inline-flex items-center gap-1 hover:text-accent transition-colors" title={isExpanded ? 'Hide pages' : 'Show the pages that were crawled'}>
                          {sitePages.length} {sitePages.length === 1 ? 'page' : 'pages'}
                          <ChevronDown size={13} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      ) : (
                        <span className="text-white">{doc.wordCount ? `${doc.wordCount.toLocaleString()} words` : `${doc.pageCount || 0} Pages`}</span>
                      )}
                      <br />
                      <span className="text-muted text-xs">{doc.size ? (doc.size >= 100 * 1024 ? `${(doc.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(doc.size / 1024))} KB`) : '—'}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      {doc.status === 'ready' && <Badge variant="green">Processed</Badge>}
                      {doc.status === 'queued' && <Badge variant="yellow">Queued</Badge>}
                      {doc.status === 'processing' && <Badge variant="yellow">Processing</Badge>}
                      {doc.status === 'failed' && (
                        <>
                          <Badge variant="red">Failed</Badge>
                          <button
                            onClick={async () => {
                              try {
                                await reprocessDoc.mutateAsync({ botId, docId: doc._id });
                                toast('Retrying — this may take a minute', 'success');
                              } catch { toast('Failed to reprocess', 'error'); }
                            }}
                            disabled={reprocessDoc.isPending}
                            className="text-accent text-[11px] font-medium hover:underline flex items-center gap-1 disabled:opacity-50"
                          >
                            <RefreshCw size={10} className={reprocessDoc.isPending ? 'animate-spin' : ''} />
                            Retry processing
                          </button>
                          {doc.errorMessage && (
                            <p className="text-red-400/70 text-[10px] truncate max-w-[200px]" title={doc.errorMessage}>
                              {doc.errorMessage}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                    <span className="text-muted text-xs">{new Date(doc.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</span>
                    <div className="flex items-center gap-2">
                      {doc.fileUrl && (
                        <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-white transition-colors" title="View file"><Eye size={14} /></a>
                      )}
                      <button
                        onClick={async () => {
                          try {
                            await reprocessDoc.mutateAsync({ botId, docId: doc._id });
                            toast('Reprocessing started', 'success');
                          } catch { toast('Failed to reprocess', 'error'); }
                        }}
                        disabled={doc.status === 'processing' || doc.status === 'queued'}
                        className="text-muted hover:text-white transition-colors disabled:opacity-30"
                        title="Reprocess document"
                      >
                        <RefreshCw size={14} className={doc.status === 'processing' ? 'animate-spin' : ''} />
                      </button>
                      <button onClick={() => handleDelete(doc._id)} className="text-muted hover:text-red-400 transition-colors" title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  {isExpanded && sitePages.length > 0 && (
                    <div className="px-5 pb-3">
                      <div className="rounded-lg border border-border bg-surface/60 max-h-64 overflow-y-auto">
                        <p className="px-3 py-2 text-[10px] uppercase tracking-wider text-dim border-b border-border">{sitePages.length} crawled {sitePages.length === 1 ? 'page' : 'pages'} in this entry</p>
                        {sitePages.map((pg) => {
                          let path = pg.url; try { const u = new URL(pg.url); path = (u.pathname + u.search) || '/'; } catch {}
                          return (
                            <a key={pg.url} href={pg.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-3 py-1.5 hover:bg-white/5 transition-colors group">
                              <span className="text-white text-xs font-mono truncate shrink-0 max-w-[45%]" title={pg.url}>{path}</span>
                              <span className="text-muted text-xs truncate flex-1">{pg.title}</span>
                              {pg.wordCount > 0 && <span className="text-dim text-[10px] shrink-0">{pg.wordCount.toLocaleString()} words</span>}
                              <ExternalLink size={11} className="text-dim opacity-0 group-hover:opacity-100 shrink-0" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  </div>
                );
              })
          )}
        </div>
          </div>{/* end min-w */}
          </div>{/* end overflow-x-auto */}
      </div>
    </div>
  );
}
