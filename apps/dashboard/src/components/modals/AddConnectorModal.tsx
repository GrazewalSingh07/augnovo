import { useState } from 'react';
import { FileSpreadsheet, PlugZap } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useConnectorMeta, useCreateConnector } from '@/hooks/queries';
import { testConnectorConfig } from '@/services/connectorApi';
import type { ConnectorPreview } from '@/services/connectorApi';
import { useToast } from '@/components/ui/Toast';

interface AddConnectorModalProps {
  open: boolean;
  onClose: () => void;
  botId: string;
}

export default function AddConnectorModal({ open, onClose, botId }: AddConnectorModalProps) {
  const [name, setName] = useState('');
  const [sheet, setSheet] = useState('');
  const [tabName, setTabName] = useState('');
  const [description, setDescription] = useState('');
  const [preview, setPreview] = useState<ConnectorPreview | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: meta } = useConnectorMeta(botId);
  const createConnector = useCreateConnector();
  const { toast } = useToast();

  const reset = () => {
    setName('');
    setSheet('');
    setTabName('');
    setDescription('');
    setPreview(null);
  };

  const handleTest = async () => {
    if (!sheet.trim()) { toast('Paste the Google Sheet link first', 'error'); return; }
    setTesting(true);
    setPreview(null);
    try {
      const result = await testConnectorConfig(botId, { sheet: sheet.trim(), tabName: tabName.trim() });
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
    if (!sheet.trim()) { toast('Google Sheet link is required', 'error'); return; }
    try {
      await createConnector.mutateAsync({
        botId,
        data: { name: name.trim(), sheet: sheet.trim(), tabName: tabName.trim(), description: description.trim() },
      });
      toast('Google Sheet connected', 'success');
      reset();
      onClose();
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to connect the sheet — please try again', 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="" size="lg">
      <div className="-mt-4 -mx-6 -mb-2 px-6">
        <div className="flex items-center gap-2 mb-2">
          <FileSpreadsheet size={18} className="text-muted" />
          <h2 className="text-white text-lg font-semibold">Connect Google Sheet</h2>
        </div>
        <p className="text-muted text-xs mb-6">
          The bot fetches the sheet live whenever a question needs its data — no re-upload when the sheet changes.{' '}
          {meta?.mode === 'service_account' && meta.serviceAccountEmail ? (
            <>Share the sheet with <span className="text-white font-medium break-all">{meta.serviceAccountEmail}</span> (Viewer) first.</>
          ) : meta?.configured ? (
            <>Share the sheet as "Anyone with the link" (Viewer) first.</>
          ) : (
            <span className="text-red-400">Google Sheets access is not configured on the server yet — contact support.</span>
          )}
        </p>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Product Price List"
              maxLength={60}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Google Sheet link or ID</label>
            <input maxLength={200}
              value={sheet}
              onChange={(e) => { setSheet(e.target.value); setPreview(null); }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-muted text-sm font-medium">Tab name <span className="text-dim font-normal">(optional — leave empty to connect every tab)</span></label>
            <input
              value={tabName}
              onChange={(e) => { setTabName(e.target.value); setPreview(null); }}
              placeholder="e.g., Sheet1"
              maxLength={100}
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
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
              className="w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-sm text-white placeholder:text-dim outline-none focus:border-accent transition-colors"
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
