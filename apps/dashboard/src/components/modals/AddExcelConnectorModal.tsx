import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileSpreadsheet, PlugZap } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import { testMicrosoftConnectorConfig } from '@/services/connectorApi';
import type { ConnectorPreview } from '@/services/connectorApi';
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

// Excel workbook in the owner's OneDrive, read live like a Google Sheet: the
// owner signs in with Microsoft once for this bot, picks the workbook, and
// every answer that needs it downloads the current file as the owner.
export default function AddExcelConnectorModal({ open, onClose, botId }: Props) {
  const [name, setName] = useState('');
  const [file, setFile] = useState<MicrosoftFile | null>(null);
  const [tabName, setTabName] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<ConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const configured = !!meta?.microsoftConfigured;
  const ms = useMicrosoftAccountSelection(botId, open && configured, 'workbook');
  const createConnector = useCreateConnector();
  const { toast } = useToast();
  const location = useLocation();

  const atCap = typeof meta?.used === 'number' && typeof meta?.max === 'number' && meta.used >= meta.max;
  const returnTo = `${location.pathname}?tab=knowledge&connector=excel`;
  const reset = () => { setName(''); setFile(null); setTabName(''); setDescription(''); setPreview(null); };

  const pick = (f: MicrosoftFile) => {
    setFile(f);
    setPreview(null);
    if (!name.trim()) setName(f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60));
  };

  const handleTest = async () => {
    if (!file) { toast('Choose a workbook first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testMicrosoftConnectorConfig(botId, { type: 'excel', file: fileRef(file), tabName: tabName.trim(), connectionId: ms.selected?.id ?? null });
      setPreview(result);
      toast('Workbook is readable', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Could not read the workbook — please try again', 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) { toast('Name is required', 'error'); return; }
    if (!file) { toast('Choose a workbook first', 'error'); return; }
    try {
      await createConnector.mutateAsync({ botId, data: { type: 'excel', name: name.trim(), file: fileRef(file), tabName: tabName.trim(), description: description.trim(), connectionId: ms.selected?.id ?? null } });
      toast('Excel workbook connected', 'success');
      reset();
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to connect the workbook — please try again', 'error');
    }
  };

  const inputCls = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors';

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-2">
          <FileSpreadsheet size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Connect Excel workbook</h2>
        </div>
        <p className="text-muted text-xs mb-5">
          The bot reads the workbook from your OneDrive every time a question needs its data — save the file and the bot sees the change within a minute.
        </p>

        {!configured ? (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-red-500/40 bg-red-500/10 text-red-200">Microsoft sign-in is not configured on the server yet — contact support.</p>
        ) : (
          <MicrosoftAccountPicker state={ms} botId={botId} returnTo={returnTo} noun="workbook" />
        )}

        {atCap && (
          <p className="text-xs rounded-lg px-3 py-2 mb-5 border border-amber-500/40 bg-amber-500/10 text-amber-200">This bot already has {meta?.max} connected sources — remove one before adding another.</p>
        )}

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Workbook</label>
            {ms.selected ? (
              <MicrosoftFilePicker botId={botId} connectionId={ms.selected.id} kind="excel" value={file} onPick={pick} />
            ) : (
              <p className="text-dim text-xs">Connect your Microsoft account above to choose a workbook.</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Product Price List" maxLength={60} className={inputCls} />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Sheet name <span className="text-dim font-normal">(optional — leave empty to connect every sheet)</span></label>
            <input value={tabName} onChange={(e) => { setTabName(e.target.value); setPreview(null); }} placeholder="e.g., Sheet1" maxLength={100} className={inputCls} />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">What data does this workbook hold? <span className="text-dim font-normal">(optional)</span></label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Current prices and stock for all products" maxLength={300} className={inputCls} />
          </div>

          {preview && (
            <div className="bg-input-bg border border-border rounded-xl p-4">
              <p className="text-green-400 text-xs font-medium mb-2">Readable — {preview.title ? `"${preview.title}", ` : ''}{preview.tabs.length} {preview.tabs.length === 1 ? 'sheet' : 'sheets'}</p>
              <ul className="flex flex-col gap-1">
                {preview.tabs.map((t) => (
                  <li key={t.title} className="text-muted text-xs truncate"><span className="text-white">{t.title}</span>{t.headers.length > 0 ? ` — ${t.headers.join(', ')}` : ' — no header row'}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-between gap-3 mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={handleTest} loading={testing} disabled={!file}><PlugZap size={14} /> Test connection</Button>
          <div className="flex gap-3">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave} loading={createConnector.isPending} disabled={!name.trim() || !file || atCap}>Connect Workbook</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
