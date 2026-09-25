import { useState, useRef } from 'react';
import { Upload, FileText, Trash2, CheckCircle, XCircle, Loader, Eye, RefreshCw, Search, CloudUpload, AlignLeft, Globe, FileSpreadsheet, PlugZap } from 'lucide-react';
import { useDocuments, useUploadDocument, useReprocessDocument, useDeleteDocument, useConnectors, useTestConnector, useDeleteConnector } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import { useEntitlements } from '@/hooks/useEntitlements';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import AddTextContentModal from '@/components/modals/AddTextContentModal';
import AddConnectorModal from '@/components/modals/AddConnectorModal';
import WebsiteCrawlModal from './WebsiteCrawlModal';
import type { KnowledgeBaseTabProps } from '../types';

export default function KnowledgeBaseTab({ botId }: KnowledgeBaseTabProps) {
  const [dragOver, setDragOver] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showTextModal, setShowTextModal] = useState(false);
  const [showCrawlModal, setShowCrawlModal] = useState(false);
  const [showConnectorModal, setShowConnectorModal] = useState(false);
  const { can, promptUpgrade } = useEntitlements();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: docs = [], isLoading } = useDocuments(botId);
  const { data: connectors = [] } = useConnectors(botId);
  const uploadDoc = useUploadDocument();
  const reprocessDoc = useReprocessDocument();
  const deleteDoc = useDeleteDocument();
  const testConnector = useTestConnector();
  const deleteConnector = useDeleteConnector();
  const { toast, confirm } = useToast();

  const handleUpload = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      await uploadDoc.mutateAsync({ botId, file });
      toast('Document uploaded', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Upload failed — please try again', 'error');
    }
  };

  const handleDelete = async (docId: string) => {
    if (!(await confirm('Delete this document?'))) return;
    try {
      await deleteDoc.mutateAsync({ botId, docId });
      toast('Document deleted', 'success');
    } catch {
      toast('Failed to delete — please try again', 'error');
    }
  };

  const totalPages = docs.reduce((sum, d) => sum + (d.pageCount || 0), 0);
  const readyDocs = docs.filter((d) => d.status === 'ready');

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div>
        <h2 className="text-white text-xl font-bold">Knowledge Base</h2>
        <p className="text-muted text-sm mt-1 max-w-xl">
          Manage the content your chatbot uses to answer questions. The AI prioritizes this information to provide accurate and context-aware responses.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
        <div className="bg-card border border-border rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-accent/15 flex items-center justify-center">
            <FileText size={18} className="text-accent" />
          </div>
          <div>
            <p className="text-muted text-xs font-medium uppercase tracking-wider">Knowledge Sources</p>
            <p className="text-white text-2xl font-bold mt-0.5">
              {readyDocs.length} <span className="text-muted text-sm font-normal">Files</span>
            </p>
          </div>
        </div>
        <div className="bg-card border border-border rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-green-500/15 flex items-center justify-center">
            <FileText size={18} className="text-green-400" />
          </div>
          <div>
            <p className="text-muted text-xs font-medium uppercase tracking-wider">Total Content</p>
            <p className="text-white text-2xl font-bold mt-0.5">
              {totalPages} <span className="text-muted text-sm font-normal">Pages</span>
            </p>
          </div>
        </div>
      </div>

      {/* Add Knowledge */}
      <div className="bg-card border border-border rounded-xl p-8">
        <h3 className="text-white text-base font-semibold mb-1">Add Knowledge</h3>
        <p className="text-muted text-sm mb-6">Upload files or add text content to train your chatbot.</p>

        {/* Drop zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files[0]); }}
          className={`border-2 border-dashed rounded-xl py-14 px-8 text-center transition-colors mb-4 ${
            dragOver ? 'border-accent bg-accent/5' : 'border-border'
          }`}
        >
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => handleUpload(e.target.files?.[0])} />
          <div className="w-14 h-14 rounded-full border border-border flex items-center justify-center mx-auto mb-4">
            <CloudUpload size={24} className="text-muted" />
          </div>
          <p className="text-muted text-sm mb-1">Drag and drop files here</p>
          <p className="text-muted text-xs mb-6">Supported formats: PDF, DOCX, TXT. Max size: 50MB per file.</p>
          <div className="flex items-center justify-center gap-4">
            <Button onClick={() => fileRef.current?.click()} loading={uploadDoc.isPending}>
              <Upload size={14} /> Upload Files
            </Button>
            <span className="text-dim text-xs">OR</span>
            <Button variant="outline" onClick={() => setShowTextModal(true)}>
              <AlignLeft size={14} /> Add Text Content
            </Button>
            <span className="text-dim text-xs">OR</span>
            <Button variant="outline" onClick={() => setShowCrawlModal(true)}>
              <Globe size={14} /> Crawl Website
            </Button>
            <span className="text-dim text-xs">OR</span>
            <Button variant="outline" onClick={() => (can('connectors') ? setShowConnectorModal(true) : promptUpgrade({ feature: 'connectors' }))}>
              <FileSpreadsheet size={14} /> Connect Google Sheet
            </Button>
          </div>
        </div>
      </div>

      <AddTextContentModal
        open={showTextModal}
        onClose={() => setShowTextModal(false)}
        botId={botId}
      />

      <AddConnectorModal
        open={showConnectorModal}
        onClose={() => setShowConnectorModal(false)}
        botId={botId}
      />

      <WebsiteCrawlModal
        open={showCrawlModal}
        onClose={() => setShowCrawlModal(false)}
        botId={botId}
        onComplete={() => {
          // Refetch documents after crawl indexing
          window.location.reload();
        }}
      />

      {/* Connected Sources — live data the bot fetches at answer time */}
      {connectors.length > 0 && (
        <div>
          <h3 className="text-white text-sm font-semibold mb-4">Connected Sources</h3>
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {connectors.map((conn) => (
              <div key={conn._id} className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border last:border-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-green-500/15 flex items-center justify-center shrink-0">
                    <FileSpreadsheet size={16} className="text-green-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-white text-sm font-medium truncate">{conn.name}</p>
                    <p className="text-dim text-xs truncate">
                      Google Sheet{conn.config?.tabName
                        ? ` · Tab: ${conn.config.tabName}`
                        : conn.config?.tabs?.length ? ` · ${conn.config.tabs.length} ${conn.config.tabs.length === 1 ? 'tab' : 'tabs'}` : ''}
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
                    title="Test connection"
                  >
                    <PlugZap size={14} />
                  </button>
                  <button
                    onClick={async () => {
                      if (!(await confirm('Disconnect this sheet? The bot will no longer be able to look up its data.'))) return;
                      try {
                        await deleteConnector.mutateAsync({ botId, connectorId: conn._id });
                        toast('Sheet disconnected', 'success');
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
                <input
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
                return (
                  <div key={doc._id} className="grid grid-cols-[2fr_0.8fr_1fr_1fr_1.2fr_0.8fr] gap-2 px-5 py-3 border-b border-border last:border-0 items-center">
                    <div className="min-w-0">
                      <p className="text-white text-sm font-medium truncate">{doc.docTitle || doc.originalName}</p>
                      <p className="text-dim text-xs truncate">{doc.originalName}</p>
                    </div>
                    <Badge variant="purple">{ext}</Badge>
                    <div className="text-sm">
                      <span className="text-white">{doc.pageCount || 0} Pages</span>
                      <br />
                      <span className="text-muted text-xs">{doc.size ? `${(doc.size / (1024 * 1024)).toFixed(1)} MB` : '—'}</span>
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
