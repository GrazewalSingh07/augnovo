import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileText, PlugZap, FolderOpen } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import { testDocConnectorConfig } from '@/services/connectorApi';
import type { DocConnectorPreview } from '@/services/connectorApi';
import { getPickerConfig } from '@/services/googleApi';
import { pickGoogleFile } from '@/utils/googlePicker';
import { useToast } from '@/components/ui/Toast';
import GoogleAccountPicker, { useGoogleAccountSelection } from './GoogleAccountPicker';

interface Props {
  open: boolean;
  onClose: () => void;
  botId: string;
}

// Google Docs connector. The sold path mirrors Sheets: the owner signs in
// with Google for this bot, picks the doc in Google's own dialog, and the
// doc is fetched, converted to Markdown and indexed like an upload. Edits
// are picked up automatically (a cheap change check every 15 minutes).
// Legacy path, kept for servers without Google sign-in: share the doc with
// our address and paste the link.
export default function AddDocConnectorModal({ open, onClose, botId }: Props) {
  const [name, setName] = useState('');
  const [doc, setDoc] = useState('');
  const [pickedName, setPickedName] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<DocConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const [picking, setPicking] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const oauthAvailable = !!meta?.oauthConfigured;
  const gs = useGoogleAccountSelection(botId, open && oauthAvailable, 'doc');
  const createConnector = useCreateConnector();
  const { toast } = useToast();
  const location = useLocation();

  const useOAuth = oauthAvailable && !!gs.selected;
  const authMode: 'oauth' | 'service_account' = useOAuth ? 'oauth' : 'service_account';
  const atCap = typeof meta?.used === 'number' && typeof meta?.max === 'number' && meta.used >= meta.max;
  const returnTo = `${location.pathname}?tab=knowledge&connector=doc`;

  const reset = () => { setName(''); setDoc(''); setPickedName(''); setDescription(''); setPreview(null); };

  const choose = async () => {
    setPicking(true);
    try {
      const cfg = await getPickerConfig(botId, gs.selected?.id ?? null);
      const file = await pickGoogleFile(cfg, 'document');
      if (!file) return;
      if (!file.id) {
        toast(`"${file.name}" is a Word file, not a Google Doc. Open it in Google Drive, choose File → Save as Google Docs, then pick that copy.`, 'error');
        return;
      }
      setDoc(file.id);
      setPickedName(file.name);
      setPreview(null);
      if (!name.trim()) setName(file.name.slice(0, 60));
    } catch (e: any) {
      const d = e?.response?.data;
      if (d?.code === 'GOOGLE_RECONNECT' || d?.code === 'GOOGLE_NOT_CONNECTED') {
        if (d?.reason === 'scope') gs.setScopeMissed(true);
        toast(d?.reason === 'scope' ? 'Google did not give file access — reconnect and tick the Drive files box' : 'Reconnect your Google account to choose a doc', 'error');
      } else {
        toast(d?.message || e?.message || 'Could not open the Google file picker', 'error');
      }
    } finally {
      setPicking(false);
    }
  };

  const handleTest = async () => {
    if (!doc.trim()) { toast(useOAuth ? 'Choose a doc first' : 'Paste the Google Docs link first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testDocConnectorConfig(botId, { doc: doc.trim(), auth: authMode, connectionId: gs.selected?.id ?? null });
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
    if (!doc.trim()) { toast(useOAuth ? 'Choose a doc first' : 'Google Docs link is required', 'error'); return; }
    try {
      await createConnector.mutateAsync({
        botId,
        data: { type: 'google_docs', name: name.trim(), doc: doc.trim(), description: description.trim(), auth: authMode, connectionId: gs.selected?.id ?? null },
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
        <p className="text-muted text-xs mb-5">
          The document is indexed like an upload and kept current for you: edits are picked up within 15 minutes and re-indexed, nothing to re-upload.
        </p>

        {oauthAvailable && <GoogleAccountPicker state={gs} botId={botId} returnTo={returnTo} noun="doc" />}

        {atCap && (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-amber-500/40 bg-amber-500/10 text-amber-200">
            This bot already has {meta?.max} connected sources — remove one before adding another.
          </p>
        )}

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Google Doc</label>
            {useOAuth ? (
              <div className="flex items-center gap-3 flex-wrap">
                <Button variant="outline" onClick={choose} loading={picking}>
                  <FolderOpen size={14} /> {doc ? 'Choose a different doc' : 'Choose from Google Drive'}
                </Button>
                {pickedName && <span className="text-white text-sm truncate">{pickedName}</span>}
              </div>
            ) : (
              <>
                <input maxLength={200} value={doc} onChange={(e) => { setDoc(e.target.value); setPreview(null); }} placeholder="https://docs.google.com/document/d/..." className={inputCls} />
                <p className="text-dim text-xs">
                  {meta?.mode === 'service_account' && meta.serviceAccountEmail ? (
                    <>Share the document with <span className="text-white font-medium break-all">{meta.serviceAccountEmail}</span> (Viewer) first.</>
                  ) : oauthAvailable ? (
                    <>Connect your Google account above to choose a doc.</>
                  ) : (
                    <span className="text-red-400">Google access is not configured on the server yet — contact support.</span>
                  )}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Refund policy" maxLength={60} className={inputCls} />
            <p className="text-dim text-xs">Filled from the document title if left empty.</p>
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
            <Button onClick={handleSave} loading={createConnector.isPending} disabled={!name.trim() || !doc.trim() || atCap}>
              Connect Doc
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
