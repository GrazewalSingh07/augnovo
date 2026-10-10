import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileSpreadsheet, PlugZap, FolderOpen } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import GoogleAccountPicker, { useGoogleAccountSelection } from './GoogleAccountPicker';
import { testConnectorConfig } from '@/services/connectorApi';
import type { ConnectorPreview } from '@/services/connectorApi';
import { getPickerConfig } from '@/services/googleApi';
import { pickGoogleFile } from '@/utils/googlePicker';
import { useToast } from '@/components/ui/Toast';

interface AddConnectorModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
}

// Two ways in. The sold path: the owner signs in with Google once, then
// picks the sheet in Google's own dialog — no sharing step, and the bot reads
// the sheet with the owner's account (their own Google quota, not ours).
// Legacy path, kept for servers without Google sign-in: share the sheet with
// our address and paste the link.
export default function AddConnectorModal({ open, onClose, botId }: AddConnectorModalProps) {
  const [name, setName] = useState('');
  const [sheet, setSheet] = useState('');
  const [pickedName, setPickedName] = useState('');
  const [tabName, setTabName] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<ConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const [picking, setPicking] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const oauthAvailable = !!meta?.oauthConfigured;
  const gs = useGoogleAccountSelection(botId, open && oauthAvailable, 'sheet');
  const createConnector = useCreateConnector();
  const { toast } = useToast();
  const location = useLocation();

  const selected = gs.selected;
  const useOAuth = oauthAvailable && !!selected;
  const authMode: 'oauth' | 'service_account' = useOAuth ? 'oauth' : 'service_account';
  const atCap = typeof meta?.used === 'number' && typeof meta?.max === 'number' && meta.used >= meta.max;


  const reset = () => {
    setName('');
    setSheet('');
    setPickedName('');
    setTabName('');
    setDescription('');
    setPreview(null);
  };

  const returnTo = `${location.pathname}?tab=knowledge&connector=sheet`;

  const choose = async () => {
    setPicking(true);
    try {
      const cfg = await getPickerConfig(botId, selected?.id ?? null);
      const file = await pickGoogleFile(cfg, 'spreadsheet');
      if (!file) return;
      if (!file.id) {
        toast(`"${file.name}" is an Excel file, not a Google Sheet. Open it in Google Drive, choose File → Save as Google Sheets, then pick that copy.`, 'error');
        return;
      }
      setSheet(file.id);
      setPickedName(file.name);
      setPreview(null);
      if (!name.trim()) setName(file.name.slice(0, 60));
    } catch (e: any) {
      const d = e?.response?.data;
      if (d?.code === 'GOOGLE_RECONNECT' || d?.code === 'GOOGLE_NOT_CONNECTED') {
        if (d?.reason === 'scope') gs.setScopeMissed(true);
        toast(d?.reason === 'scope' ? 'Google did not give file access — reconnect and tick the Drive files box' : 'Reconnect your Google account to choose a sheet', 'error');
      } else {
        toast(d?.message || e?.message || 'Could not open the Google file picker', 'error');
      }
    } finally {
      setPicking(false);
    }
  };

  const handleTest = async () => {
    if (!sheet.trim()) { toast(useOAuth ? 'Choose a sheet first' : 'Paste the Google Sheet link first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testConnectorConfig(botId, { sheet: sheet.trim(), tabName: tabName.trim(), auth: authMode, connectionId: selected?.id ?? null });
      setPreview(result);
      toast('Connection works', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Could not read the sheet — please try again', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { toast('Name is required', 'error'); return; }
    if (!sheet.trim()) { toast(useOAuth ? 'Choose a sheet first' : 'Google Sheet link is required', 'error'); return; }
    try {
      await createConnector.mutateAsync({
        botId,
        data: { name: name.trim(), sheet: sheet.trim(), tabName: tabName.trim(), description: description.trim(), auth: authMode, connectionId: selected?.id ?? null },
      });
      toast('Google Sheet connected', 'success');
      reset();
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to connect the sheet — please try again', 'error');
    }
  };

  const inputCls = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors';

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-2">
          <FileSpreadsheet size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Connect Google Sheet</h2>
        </div>
        <p className="text-muted text-xs mb-5">
          The bot reads the sheet live, every time a question needs its data — edits show up immediately, nothing to re-upload.
        </p>

        {oauthAvailable && <GoogleAccountPicker state={gs} botId={botId} returnTo={returnTo} noun="sheet" />}

        {atCap && (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-amber-500/40 bg-amber-500/10 text-amber-200">
            This bot already has {meta?.max} connected sources — remove one before adding another.
          </p>
        )}

        <div className="flex flex-col gap-5">
          {/* Sheet */}
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Google Sheet</label>
            {useOAuth ? (
              <div className="flex items-center gap-3 flex-wrap">
                <Button variant="outline" onClick={choose} loading={picking}>
                  <FolderOpen size={14} /> {sheet ? 'Choose a different sheet' : 'Choose from Google Drive'}
                </Button>
                {pickedName && <span className="text-white text-sm truncate">{pickedName}</span>}
              </div>
            ) : (
              <>
                <input
                  maxLength={200}
                  value={sheet}
                  onChange={(e) => { setSheet(e.target.value); setPreview(null); }}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className={inputCls}
                />
                <p className="text-dim text-xs">
                  {meta?.mode === 'service_account' && meta.serviceAccountEmail ? (
                    <>Share the sheet with <span className="text-white font-medium break-all">{meta.serviceAccountEmail}</span> (Viewer) first.</>
                  ) : meta?.configured ? (
                    <>Share the sheet as "Anyone with the link" (Viewer) first.</>
                  ) : oauthAvailable ? (
                    <>Connect your Google account above to choose a sheet.</>
                  ) : (
                    <span className="text-red-400">Google Sheets access is not configured on the server yet — contact support.</span>
                  )}
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Product Price List"
              maxLength={60}
              className={inputCls}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Tab name <span className="text-dim font-normal">(optional — leave empty to connect every tab)</span></label>
            <input
              value={tabName}
              onChange={(e) => { setTabName(e.target.value); setPreview(null); }}
              placeholder="e.g., Sheet1"
              maxLength={100}
              className={inputCls}
            />
            <p className="text-dim text-xs">Only fill this in to restrict the bot to a single tab.</p>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">What data does this sheet hold? <span className="text-dim font-normal">(optional)</span></label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Current prices and stock for all products"
              maxLength={300}
              className={inputCls}
            />
            <p className="text-dim text-xs">Helps the bot decide when to look at this sheet.</p>
          </div>

          {preview && (
            <div className="bg-input-bg border border-border rounded-xl p-4">
              <p className="text-green-400 text-xs font-medium mb-2">
                Connected — {preview.title ? `"${preview.title}", ` : ''}{preview.tabs.length} {preview.tabs.length === 1 ? 'tab' : 'tabs'}
              </p>
              <ul className="flex flex-col gap-1">
                {preview.tabs.map((t) => (
                  <li key={t.title} className="text-muted text-xs truncate">
                    <span className="text-white">{t.title}</span>
                    {t.headers.length > 0 ? ` — ${t.headers.join(', ')}` : ' — no header row'}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-between gap-3 mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={handleTest} loading={testing} disabled={!sheet.trim()}>
            <PlugZap size={14} /> Test connection
          </Button>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave} loading={createConnector.isPending} disabled={!name.trim() || !sheet.trim()}>
              Connect Sheet
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
