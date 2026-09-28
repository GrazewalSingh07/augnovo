import { useState } from 'react';
import { FileText, PlugZap } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import { testDocConnectorConfig } from '@/services/connectorApi';
import type { DocConnectorPreview } from '@/services/connectorApi';
import { useToast } from '@/components/ui/Toast';

interface Props {
  open: boolean;
  onClose: () => void;
  botId: string;
}

// Google Docs connector: the doc is fetched, converted to Markdown and
// indexed like an uploaded file, re-synced manually via the Sync button.
export default function AddDocConnectorModal({ open, onClose, botId }: Props) {
  const [name, setName] = useState('');
  const [doc, setDoc] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<DocConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const createConnector = useCreateConnector();
  const { toast } = useToast();

  const reset = () => { setName(''); setDoc(''); setDescription(''); setPreview(null); };

  const handleTest = async () => {
    if (!doc.trim()) { toast('Paste the Google Docs link first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testDocConnectorConfig(botId, { doc: doc.trim() });
      setPreview(result);
      if (!name.trim()) setName(result.title.slice(0, 60));
      toast('Document is readable', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Could not read the document — please try again', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { toast('Name is required', 'error'); return; }
    if (!doc.trim()) { toast('Google Docs link is required', 'error'); return; }
    try {
      await createConnector.mutateAsync({
        botId,
        data: { type: 'google_docs', name: name.trim(), doc: doc.trim(), description: description.trim() },
      });
      toast('Document connected — indexing now', 'success');
      reset();
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to connect the document — please try again', 'error');
    }
  };

  const inputCls = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors';

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-2">
          <FileText size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Connect Google Doc</h2>
        </div>
        <p className="text-muted text-xs mb-6">
          The document is indexed like an upload. After you edit it, press Sync on the connected source to re-index — no re-upload needed.{' '}
          {meta?.mode === 'service_account' && meta.serviceAccountEmail ? (
            <>Share the document with <span className="text-white font-medium break-all">{meta.serviceAccountEmail}</span> (Viewer) first.</>
          ) : (
            <span className="text-red-400">Google access is not configured on the server yet — contact support.</span>
          )}
        </p>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Google Docs link or ID</label>
            <input maxLength={200} value={doc} onChange={(e) => { setDoc(e.target.value); setPreview(null); }} placeholder="https://docs.google.com/document/d/..." className={inputCls} />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Refund policy" maxLength={60} className={inputCls} />
            <p className="text-dim text-xs">Filled from the document title after Test connection if left empty.</p>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">What is this document about? <span className="text-dim font-normal">(optional)</span></label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Current return and refund rules" maxLength={300} className={inputCls} />
          </div>

          {preview && (
            <div className="bg-input-bg border border-border rounded-xl p-4">
              <p className="text-green-400 text-xs font-medium mb-1">Readable — "{preview.title}", about {preview.wordCount.toLocaleString()} words</p>
              {!!preview.images && (
                <p className="text-yellow-400/80 text-xs mb-1">{preview.images} {preview.images === 1 ? 'image or drawing' : 'images or drawings'} will be skipped — only text, tables and links are indexed.</p>
              )}
              {preview.preview && <p className="text-muted text-xs line-clamp-3 whitespace-pre-line">{preview.preview}</p>}
            </div>
          )}
        </div>

        <div className="flex justify-between gap-3 mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={handleTest} loading={testing} disabled={!doc.trim()}>
            <PlugZap size={14} /> Test connection
          </Button>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave} loading={createConnector.isPending} disabled={!name.trim() || !doc.trim()}>
              Connect Doc
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
