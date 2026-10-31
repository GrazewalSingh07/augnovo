import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileText, PlugZap } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import { testMicrosoftDocConfig } from '@/services/connectorApi';
import type { DocConnectorPreview } from '@/services/connectorApi';
import { fileRef } from '@/services/microsoftApi';
import type { MicrosoftFile } from '@/services/microsoftApi';
import { useToast } from '@/components/ui/Toast';
import MicrosoftAccountPicker, { useMicrosoftAccountSelection } from './MicrosoftAccountPicker';
import MicrosoftFilePicker from './MicrosoftFilePicker';

interface Props {
  open: boolean;
  onClose: () => void;
  botId: string;
}

// Word document in the owner's OneDrive: fetched, converted to Markdown and
// indexed like an upload (the Google Docs path); edits are picked up by the
// 15-minute check and re-indexed, at most once an hour.
export default function AddWordConnectorModal({ open, onClose, botId }: Props) {
  const [name, setName] = useState('');
  const [file, setFile] = useState<MicrosoftFile | null>(null);
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<DocConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const configured = !!meta?.microsoftConfigured;
  const ms = useMicrosoftAccountSelection(botId, open && configured, 'document');
  const createConnector = useCreateConnector();
  const { toast } = useToast();
  const location = useLocation();

  const atCap = typeof meta?.used === 'number' && typeof meta?.max === 'number' && meta.used >= meta.max;
  const returnTo = `${location.pathname}?tab=knowledge&connector=word`;
  const reset = () => { setName(''); setFile(null); setDescription(''); setPreview(null); };

  const pick = (f: MicrosoftFile) => {
    setFile(f);
    setPreview(null);
    if (!name.trim()) setName(f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60));
  };

  const handleTest = async () => {
    if (!file) { toast('Choose a document first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testMicrosoftDocConfig(botId, { type: 'word', file: fileRef(file), connectionId: ms.selected?.id ?? null });
      setPreview(result);
      toast('Document is readable', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Could not read the document — please try again', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { toast('Name is required', 'error'); return; }
    if (!file) { toast('Choose a document first', 'error'); return; }
    try {
      await createConnector.mutateAsync({ botId, data: { type: 'word', name: name.trim(), file: fileRef(file), description: description.trim(), connectionId: ms.selected?.id ?? null } });
      toast('Word document connected — indexing now', 'success');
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
          <h2 className="text-white text-lg font-semibold">Connect Word document</h2>
        </div>
        <p className="text-muted text-xs mb-5">
          The document is indexed like an upload and kept current for you: edits in OneDrive are picked up within 15 minutes and re-indexed, nothing to re-upload. Only .docx files.
        </p>

        {!configured ? (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-red-500/40 bg-red-500/10 text-red-200">Microsoft sign-in is not configured on the server yet — contact support.</p>
        ) : (
          <MicrosoftAccountPicker state={ms} botId={botId} returnTo={returnTo} noun="document" />
        )}

        {atCap && (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-amber-500/40 bg-amber-500/10 text-amber-200">This bot already has {meta?.max} connected sources — remove one before adding another.</p>
        )}

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Word document</label>
            {ms.selected ? (
              <MicrosoftFilePicker botId={botId} connectionId={ms.selected.id} kind="word" value={file} onPick={pick} />
            ) : (
              <p className="text-dim text-xs">Connect your Microsoft account above to choose a document.</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Refund policy" maxLength={60} className={inputCls} />
            <p className="text-dim text-xs">Filled from the file name if left empty.</p>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">What is this document about? <span className="text-dim font-normal">(optional)</span></label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Current return and refund rules" maxLength={300} className={inputCls} />
          </div>

          {preview && (
            <div className="bg-input-bg border border-border rounded-xl p-4">
              <p className="text-green-400 text-xs font-medium mb-1">Readable — "{preview.title}", about {preview.wordCount.toLocaleString()} words</p>
              {!!preview.images && <p className="text-yellow-400/80 text-xs mb-1">{preview.images} {preview.images === 1 ? 'image' : 'images'} will be skipped — only text, tables and links are indexed.</p>}
              {preview.preview && <p className="text-muted text-xs line-clamp-3 whitespace-pre-line">{preview.preview}</p>}
            </div>
          )}
        </div>

        <div className="flex justify-between gap-3 mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={handleTest} loading={testing} disabled={!file}><PlugZap size={14} /> Test connection</Button>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave} loading={createConnector.isPending} disabled={!name.trim() || !file || atCap}>Connect Document</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
