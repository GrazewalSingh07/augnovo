import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Copy, Sprout, Users, Gift } from 'lucide-react';
import api from '@/services/api';

// Add-ons are sold on top of a plan and billed as extra items on the same
// Stripe subscription. Two scopes: account (one flat line, every project)
// and project (quantity = number of projects it is on). A £1 "test" clone of
// each real add-on exists for exercising the purchase flow on test plans.

type Addon = {
  _id: string;
  key: string;
  name: string;
  description: string;
  scope: 'account' | 'project';
  price: number;
  featureKey: 'connectors' | 'docsConnector' | 'customDomain';
  isActive: boolean;
  isTest: boolean;
  freeForAll: boolean;
  sortOrder: number;
  subscribers: number;
  stripe?: { productId?: string | null; monthlyPriceId?: string | null; yearlyPriceId?: string | null };
};

const EMPTY: Partial<Addon> = {
  key: '', name: '', description: '', scope: 'account', price: 20, featureKey: 'connectors', isActive: true, isTest: false, freeForAll: false, sortOrder: 0,
};

const FEATURES: { key: Addon['featureKey']; label: string; hint: string }[] = [
  { key: 'connectors', label: 'Live Data Connectors', hint: 'Google Sheets connector on every bot in the account' },
  { key: 'docsConnector', label: 'Google Docs connector', hint: 'Google Docs indexed and kept current on every bot in the account' },
  { key: 'customDomain', label: 'Custom Domain', hint: 'A project\'s client portal on the customer\'s own domain (Business & Enterprise)' },
];

export default function Addons() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Addon> | null>(null);

  const { data: addons = [], isLoading } = useQuery<Addon[]>({
    queryKey: ['addons'],
    queryFn: () => api.get('/addons').then((r) => r.data),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['addons'] });
  const fail = (what: string) => (err: any) => alert(`${what} failed: ${err.response?.data?.message || err.message}`);

  const save = useMutation({
    mutationFn: (a: Partial<Addon>) => (a._id ? api.put(`/addons/${a._id}`, a) : api.post('/addons', a)),
    onSuccess: () => { refresh(); setEditing(null); },
    onError: fail('Save'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/addons/${id}`).then((r) => r.data),
    onSuccess: (d: any) => { refresh(); if (d?.message) alert(d.message); },
    onError: fail('Delete'),
  });
  const seed = useMutation({
    mutationFn: () => api.post('/addons/seed-defaults').then((r) => r.data),
    onSuccess: (d: any) => { refresh(); alert(d?.message || 'Seeded'); },
    onError: fail('Seed'),
  });
  const duplicate = useMutation({
    mutationFn: (id: string) => api.post(`/addons/${id}/duplicate-test`).then((r) => r.data),
    onSuccess: refresh,
    onError: fail('Duplicate'),
  });

  const freeAll = useMutation({
    mutationFn: (on: boolean) => api.post('/addons/free-for-all', { on }).then((r) => r.data),
    onSuccess: (d: any) => { refresh(); if (d?.message) alert(d.message); },
    onError: fail('Toggle'),
  });

  const real = addons.filter((a) => !a.isTest);
  const tests = addons.filter((a) => a.isTest);
  const allFree = real.length > 0 && real.every((a) => a.freeForAll);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white text-2xl font-bold">Add-ons</h1>
          <p className="text-gray-500 text-sm mt-1">Paid extras on top of a plan — not included in any plan, Enterprise included. Test clones are £1 and only offered on test plans.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { if (confirm(allFree ? 'Make add-ons paid again? Nobody is charged by this; existing holders keep what they have.' : 'Make every add-on free for every account? Nothing will be sold or charged while this is on.')) freeAll.mutate(!allFree); }}
            disabled={freeAll.isPending || real.length === 0}
            title="Every account gets every add-on at no charge while this is on"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50 border ${allFree ? 'bg-green-600/20 border-green-500/40 text-green-300' : 'border-white/10 hover:border-white/30 text-gray-300'}`}
          >
            <Gift size={14} /> Free for everyone: <span className="font-semibold">{allFree ? 'ON' : 'OFF'}</span>
          </button>
          <button
            onClick={() => { if (confirm('Seed the default catalog? Existing add-ons are updated by key and keep their Stripe prices.')) seed.mutate(); }}
            disabled={seed.isPending}
            className="flex items-center gap-2 border border-white/10 hover:border-white/30 text-gray-300 px-4 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            <Sprout size={14} /> {seed.isPending ? 'Seeding…' : 'Seed defaults'}
          </button>
          <button
            onClick={() => setEditing({ ...EMPTY })}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm transition-colors"
          >
            <Plus size={14} /> New Add-on
          </button>
        </div>
      </div>

      {isLoading ? <p className="text-gray-500">Loading...</p> : addons.length === 0 ? (
        <div className="bg-[#111122] border border-white/10 rounded-xl p-10 text-center">
          <p className="text-gray-400 text-sm">No add-ons yet.</p>
          <p className="text-gray-500 text-xs mt-1">Seed defaults creates the Google Sheets connector and Custom domain at £20/month plus their £1 test clones.</p>
        </div>
      ) : (
        <>
          <Section title="Live add-ons" addons={real} onEdit={setEditing} onRemove={(a) => { if (confirm(a.isActive ? 'Deactivate this add-on?' : 'Permanently delete this add-on?')) remove.mutate(a._id); }} onDuplicate={(a) => duplicate.mutate(a._id)} hasTest={(a) => tests.some((t) => t.key === `test-${a.key}`)} />
          <Section title="Test clones (£1, test plans only)" addons={tests} onEdit={setEditing} onRemove={(a) => { if (confirm(a.isActive ? 'Deactivate this add-on?' : 'Permanently delete this add-on?')) remove.mutate(a._id); }} />
        </>
      )}

      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[560px] max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Add-on' : 'New Add-on'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Name">
                  <input maxLength={80} value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Google Sheets connector" className={inputCls} />
                </Field>
                <Field label="Key">
                  <input
                    maxLength={40}
                    value={editing.key || ''}
                    disabled={!!editing._id}
                    onChange={(e) => setEditing({ ...editing, key: e.target.value.replace(/[^a-zA-Z0-9-]/g, '') })}
                    placeholder="e.g. connectors"
                    className={inputCls + ' font-mono disabled:opacity-50'}
                  />
                  {editing._id && <p className="text-[10px] text-gray-500 mt-1">Fixed — live subscriptions reference it</p>}
                </Field>
              </div>
              <Field label="Description (shown to customers)">
                <textarea maxLength={300} rows={2} value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className={inputCls} />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Price (£/month)">
                  <input type="number" min={0.01} step={0.01} value={editing.price ?? ''} onChange={(e) => setEditing({ ...editing, price: e.target.value === '' ? undefined : Number(e.target.value) })} className={inputCls} />
                  {editing._id && <p className="text-[10px] text-gray-500 mt-1">Changing it mints new Stripe prices; existing holders keep theirs</p>}
                </Field>
                <Field label="Scope">
                  <select value={editing.scope} disabled={!!editing._id} onChange={(e) => setEditing({ ...editing, scope: e.target.value as Addon['scope'] })} className={inputCls + ' disabled:opacity-50'}>
                    <option value="account">Account (whole account)</option>
                    <option value="project">Project (per project)</option>
                  </select>
                </Field>
                <Field label="Sort Order">
                  <input type="number" value={editing.sortOrder ?? 0} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} className={inputCls} />
                </Field>
              </div>
              <Field label="Unlocks">
                <select value={editing.featureKey} disabled={!!editing._id} onChange={(e) => setEditing({ ...editing, featureKey: e.target.value as Addon['featureKey'] })} className={inputCls + ' disabled:opacity-50'}>
                  {FEATURES.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
                <p className="text-[10px] text-gray-500 mt-1">{FEATURES.find((f) => f.key === editing.featureKey)?.hint}</p>
              </Field>
              <div className="flex gap-5 pt-1">
                <Check label="Active (offered to customers)" value={editing.isActive ?? true} onChange={(v) => setEditing({ ...editing, isActive: v })} />
                {!editing.isTest && <Check label="Free for everyone (no charge, every account gets it)" value={!!editing.freeForAll} onChange={(v) => setEditing({ ...editing, freeForAll: v })} />}
                {!editing._id && <Check label="Test clone (£1, test plans only)" value={!!editing.isTest} onChange={(v) => setEditing({ ...editing, isTest: v, price: v ? 1 : editing.price })} />}
              </div>
              {editing._id && editing.stripe?.productId && (
                <div>
                  <p className="text-gray-500 text-xs uppercase tracking-wider mt-3">Stripe (auto-managed)</p>
                  <div className="mt-2 space-y-1 text-xs font-mono text-gray-500">
                    <p>Product: {editing.stripe.productId}</p>
                    {editing.stripe.monthlyPriceId && <p>Monthly: {editing.stripe.monthlyPriceId}</p>}
                    {editing.stripe.yearlyPriceId && <p>Yearly: {editing.stripe.yearlyPriceId}</p>}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setEditing(null)} className="px-4 py-2 text-gray-400 text-sm hover:text-white">Cancel</button>
              <button onClick={() => save.mutate(editing)} disabled={save.isPending} className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg text-sm disabled:opacity-50 transition-colors">
                {save.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, addons, onEdit, onRemove, onDuplicate, hasTest }: {
  title: string;
  addons: Addon[];
  onEdit: (a: Addon) => void;
  onRemove: (a: Addon) => void;
  onDuplicate?: (a: Addon) => void;
  hasTest?: (a: Addon) => boolean;
}) {
  if (!addons.length) return null;
  return (
    <div className="mb-8">
      <p className="text-gray-500 text-xs uppercase tracking-wider mb-3">{title}</p>
      <div className="grid grid-cols-2 gap-4">
        {addons.map((a) => (
          <div key={a._id} className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <div className="flex items-start justify-between mb-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-white font-semibold">{a.name}</h3>
                  {a.isTest && <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300">Test</span>}
                  {a.freeForAll && <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/20 text-green-300">Free for everyone</span>}
                  {!a.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400">Inactive</span>}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-gray-400">{a.scope === 'project' ? 'per project' : 'whole account'}</span>
                </div>
                <p className="text-gray-500 text-xs font-mono">{a.key} → unlocks {a.featureKey}</p>
              </div>
              <div className="flex gap-2 shrink-0 ml-3">
                {onDuplicate && !(hasTest && hasTest(a)) && (
                  <button onClick={() => onDuplicate(a)} title="Create £1 test clone" className="text-gray-400 hover:text-yellow-300"><Copy size={14} /></button>
                )}
                <button onClick={() => onEdit(a)} className="text-gray-400 hover:text-white"><Pencil size={14} /></button>
                <button onClick={() => onRemove(a)} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
              </div>
            </div>
            <p className="text-indigo-400 text-xl font-bold">£{a.price}<span className="text-sm text-gray-500 font-normal">/{a.scope === 'project' ? 'project/' : ''}mo</span></p>
            {a.description && <p className="text-gray-400 text-xs mt-2 leading-relaxed">{a.description}</p>}
            <p className="text-gray-500 text-xs mt-3 flex items-center gap-1.5"><Users size={11} /> {a.subscribers} subscription{a.subscribers === 1 ? '' : 's'} hold it</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const inputCls = 'w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-gray-500 text-xs block mb-1">{label}</label>
      {children}
    </div>
  );
}

function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs text-gray-400">
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
