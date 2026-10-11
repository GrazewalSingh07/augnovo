import { useState, useMemo, useEffect } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Save, Check } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { useUpdateBot } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import type { Bot, LeadCapture, LeadField, LeadFieldType } from '@/types/bot';

const TYPE_OPTIONS: { value: LeadFieldType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'email', label: 'Email' },
  { value: 'tel', label: 'Phone' },
  { value: 'textarea', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' },
  { value: 'checkbox', label: 'Yes / No' },
];

const PRESETS: Array<Omit<LeadField, 'required'>> = [
  { key: 'name', label: 'Name', type: 'text', placeholder: 'Your name' },
  { key: 'email', label: 'Email', type: 'email', placeholder: 'you@example.com' },
  { key: 'phone', label: 'Phone', type: 'tel', placeholder: '+1 555 123 4567' },
  { key: 'company', label: 'Company', type: 'text', placeholder: 'Company name' },
  { key: 'message', label: 'Message', type: 'textarea', placeholder: 'How can we help?' },
];

const DEFAULT_LEAD_CAPTURE: LeadCapture = {
  enabled: false,
  askAfterMessages: 3,
  title: 'Want us to follow up? Leave your details (optional)',
  fields: [
    { key: 'name', label: 'Name', type: 'text', required: false, placeholder: 'Your name' },
    { key: 'email', label: 'Email', type: 'email', required: false, placeholder: 'you@example.com' },
    { key: 'phone', label: 'Phone', type: 'tel', required: false, placeholder: '+1 555 123 4567' },
  ],
};

const slugifyKey = (label: string) =>
  label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'field';

export default function LeadFormTab({ bot }: { bot: Bot }) {
  const [config, setConfig] = useState<LeadCapture>(bot.leadCapture || DEFAULT_LEAD_CAPTURE);
  const [savedTick, setSavedTick] = useState(false);
  const [leadEnableConfirm, setLeadEnableConfirm] = useState(false);
  const updateBot = useUpdateBot();
  const { toast } = useToast();

  // Sync when bot prop updates (tab switch causes remount with fresh bot prop)
  useEffect(() => {
    setConfig(bot.leadCapture || DEFAULT_LEAD_CAPTURE);
  }, [bot._id, bot.leadCapture]);

  const duplicateKeys = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const f of config.fields) {
      if (seen.has(f.key)) dupes.add(f.key);
      seen.add(f.key);
    }
    return dupes;
  }, [config.fields]);

  const dirty = useMemo(
    () => JSON.stringify(bot.leadCapture) !== JSON.stringify(config),
    [bot.leadCapture, config]
  );

  const patch = (patch: Partial<LeadCapture>) => setConfig((c) => ({ ...c, ...patch }));

  const patchField = (idx: number, patch: Partial<LeadField>) => {
    setConfig((c) => ({
      ...c,
      fields: c.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    }));
  };

  const removeField = (idx: number) =>
    setConfig((c) => ({ ...c, fields: c.fields.filter((_, i) => i !== idx) }));

  const moveField = (idx: number, dir: -1 | 1) => {
    setConfig((c) => {
      const fields = [...c.fields];
      const target = idx + dir;
      if (target < 0 || target >= fields.length) return c;
      [fields[idx], fields[target]] = [fields[target], fields[idx]];
      return { ...c, fields };
    });
  };

  const addField = (preset?: Omit<LeadField, 'required'>) => {
    const base: LeadField = preset
      ? { ...preset, required: false }
      : { key: `field_${config.fields.length + 1}`, label: 'New field', type: 'text', required: false };
    // Prevent duplicate keys from a repeat preset click
    const uniqueKey = config.fields.some((f) => f.key === base.key)
      ? `${base.key}_${config.fields.length + 1}`
      : base.key;
    setConfig((c) => ({ ...c, fields: [...c.fields, { ...base, key: uniqueKey }] }));
  };

  const save = async () => {
    if (duplicateKeys.size > 0) {
      toast(`Duplicate field keys: ${[...duplicateKeys].join(', ')}. Rename them first.`, 'error');
      return;
    }
    try {
      await updateBot.mutateAsync({ id: bot._id, data: { leadCapture: config } });
      setSavedTick(true);
      setTimeout(() => setSavedTick(false), 1500);
      toast('Lead form saved.', 'success');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to save', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr,380px] gap-6">
      <ConfirmModal
        open={leadEnableConfirm}
        onClose={() => setLeadEnableConfirm(false)}
        onConfirm={() => { setLeadEnableConfirm(false); patch({ enabled: true }); }}
        title="Enable lead capture?"
        message="Visitors will see a form asking for their details after a few messages. Submitted info appears in your Leads & Chats tab. You can adjust when the form appears and which fields to show below."
        confirmLabel="Enable"
      />
      {/* ── Config column ────────────────────────────────────────── */}
      <div className="space-y-6">
        {/* Enabled + trigger */}
        <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-white text-sm font-semibold">Ask for visitor details</h3>
              <p className="text-muted text-xs mt-1">
                When enabled, the widget shows a form after a few messages. Submitted details land in the
                <span className="text-white"> Leads &amp; Chats </span> tab.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!config.enabled) {
                  setLeadEnableConfirm(true);
                } else {
                  patch({ enabled: false });
                  // Auto-save toggle-off so tab switches don't reset it
                  await updateBot.mutateAsync({ id: bot._id, data: { leadCapture: { ...config, enabled: false } } });
                }
              }}
              role="switch"
              aria-checked={config.enabled}
              aria-label="Ask for visitor details"
              className={`shrink-0 relative inline-flex items-center h-6 w-11 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-accent/40 ${
                config.enabled ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]' : 'bg-white/10'
              }`}
            >
              <span
                aria-hidden
                className={`inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform ${
                  config.enabled ? 'translate-x-[22px]' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className={config.enabled ? '' : 'opacity-40 pointer-events-none'}>
            <div className="flex gap-4 flex-wrap">
              <div>
                <label className="text-muted text-xs font-medium block mb-1.5">Ask after N user messages</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.askAfterMessages}
                  onChange={(e) => patch({ askAfterMessages: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
                  className="w-24 bg-input-bg border border-input-border rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-accent"
                />
              </div>
              <div className="flex-1 min-w-[240px]">
                <label className="text-muted text-xs font-medium block mb-1.5">Prompt shown above the form</label>
                <Input
                  value={config.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="Want us to follow up?"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Fields editor */}
        <div className={`bg-card border border-border rounded-2xl p-5 space-y-4 ${config.enabled ? '' : 'opacity-40 pointer-events-none'}`}>
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-white text-sm font-semibold">Fields to collect</h3>
              <p className="text-muted text-xs mt-1">Drag isn't wired yet — use the arrows to reorder.</p>
            </div>
          </div>

          {/* Preset chips */}
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => {
              const already = config.fields.some((f) => f.key === p.key);
              return (
                <button
                  key={p.key}
                  onClick={() => addField(p)}
                  disabled={already}
                  className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                    already
                      ? 'border-border text-dim bg-transparent cursor-not-allowed'
                      : 'border-accent/40 text-accent hover:bg-accent/10'
                  }`}
                >
                  + {p.label}
                </button>
              );
            })}
            <button
              onClick={() => addField()}
              className="text-xs px-2.5 py-1 rounded-full border border-white/20 text-white hover:bg-white/5"
            >
              + Custom
            </button>
          </div>

          <div className="space-y-2">
            {config.fields.length === 0 && (
              <p className="text-muted text-xs italic">No fields yet — add one above.</p>
            )}
            {config.fields.map((f, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-3 ${
                  duplicateKeys.has(f.key) ? 'border-red-500/60' : 'border-border'
                } bg-input-bg`}
              >
                <div className="flex items-start gap-2">
                  <div className="flex flex-col gap-1 pt-1">
                    <button onClick={() => moveField(idx, -1)} disabled={idx === 0} className="text-muted hover:text-white disabled:opacity-30">
                      <ArrowUp size={12} />
                    </button>
                    <button onClick={() => moveField(idx, 1)} disabled={idx === config.fields.length - 1} className="text-muted hover:text-white disabled:opacity-30">
                      <ArrowDown size={12} />
                    </button>
                  </div>

                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-muted text-[10px] font-medium block mb-1">Label</label>
                      <input maxLength={60}
                        value={f.label}
                        onChange={(e) => {
                          const label = e.target.value;
                          // If key was auto-derived, keep it in sync until user overrides it
                          const keyWasAuto = f.key === slugifyKey(f.label);
                          patchField(idx, keyWasAuto ? { label, key: slugifyKey(label) } : { label });
                        }}
                        className="w-full bg-card border border-input-border rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-accent"
                      />
                    </div>
                    <div>
                      <label className="text-muted text-[10px] font-medium block mb-1">Type</label>
                      <select
                        value={f.type}
                        onChange={(e) => patchField(idx, { type: e.target.value as LeadFieldType })}
                        className="w-full bg-card border border-input-border rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-accent"
                      >
                        {TYPE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-muted text-[10px] font-medium block mb-1">Key</label>
                      <input maxLength={40}
                        value={f.key}
                        onChange={(e) => patchField(idx, { key: slugifyKey(e.target.value) })}
                        className="w-full bg-card border border-input-border rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-accent"
                      />
                      {duplicateKeys.has(f.key) && (
                        <p className="text-red-400 text-[10px] mt-1">Duplicate key</p>
                      )}
                    </div>
                    <div>
                      <label className="text-muted text-[10px] font-medium block mb-1">Placeholder</label>
                      <input maxLength={80}
                        value={f.placeholder || ''}
                        onChange={(e) => patchField(idx, { placeholder: e.target.value })}
                        className="w-full bg-card border border-input-border rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-accent"
                      />
                    </div>
                    {f.type === 'select' && (
                      <div className="col-span-2">
                        <label className="text-muted text-[10px] font-medium block mb-1">Options (comma-separated)</label>
                        <input maxLength={500}
                          value={(f.options || []).join(', ')}
                          onChange={(e) =>
                            patchField(idx, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })
                          }
                          className="w-full bg-card border border-input-border rounded-lg px-2.5 py-1.5 text-sm text-white outline-none focus:border-accent"
                          placeholder="Option A, Option B, Option C"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 pt-4">
                    <label className="flex items-center gap-1.5 text-white text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) => patchField(idx, { required: e.target.checked })}
                      />
                      Required
                    </label>
                    <button
                      onClick={() => removeField(idx)}
                      className="text-muted hover:text-red-400 transition-colors"
                      title="Remove"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Save row */}
        <div className="flex items-center justify-end gap-3">
          {dirty && <span className="text-yellow-400 text-xs">Unsaved changes</span>}
          <Button onClick={save} loading={updateBot.isPending} disabled={!dirty}>
            {savedTick ? <Check size={14} /> : <Save size={14} />}
            {savedTick ? 'Saved' : 'Save form'}
          </Button>
        </div>
      </div>

      {/* ── Live preview column ──────────────────────────────────── */}
      <div>
        <div className="sticky top-4 bg-card border border-border rounded-2xl p-4">
          <p className="text-muted text-[10px] font-semibold uppercase tracking-wide mb-3">Preview</p>
          <div className="rounded-xl bg-[#1A1A2E] border border-white/10 p-4">
            <p className="text-white text-sm font-semibold mb-1">{bot.theme?.botName || bot.name}</p>
            <p className="text-white/70 text-xs mb-3">{config.title || 'Want us to follow up?'}</p>
            <div className="space-y-2">
              {config.fields.length === 0 && (
                <p className="text-white/40 text-xs italic">No fields to show.</p>
              )}
              {config.fields.map((f, i) => (
                <div key={i}>
                  <label className="text-white/70 text-[11px] font-medium block mb-1">
                    {f.label || 'Untitled'} {f.required && <span className="text-red-400">*</span>}
                  </label>
                  {f.type === 'textarea' ? (
                    <textarea maxLength={2000}
                      placeholder={f.placeholder}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-white/30"
                      rows={2}
                      disabled
                    />
                  ) : f.type === 'select' ? (
                    <select
                      disabled
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      <option>{f.placeholder || 'Select…'}</option>
                      {(f.options || []).map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : f.type === 'checkbox' ? (
                    <div className="flex items-center gap-2 text-white/70 text-xs">
                      <input type="checkbox" disabled />
                      {f.placeholder || 'Yes'}
                    </div>
                  ) : (
                    <input maxLength={500}
                      type={f.type}
                      placeholder={f.placeholder}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-white/30"
                      disabled
                    />
                  )}
                </div>
              ))}
            </div>
            {config.fields.length > 0 && (
              <button
                disabled
                className="mt-3 w-full text-xs text-white font-medium py-1.5 rounded-lg"
                style={{ backgroundColor: bot.theme?.primaryColor || '#7C3AED' }}
              >
                Submit
              </button>
            )}
          </div>
          <p className="text-dim text-[10px] mt-3">
            Shown after {config.askAfterMessages} user {config.askAfterMessages === 1 ? 'message' : 'messages'} once per session.
          </p>
        </div>
      </div>
    </div>
  );
}
