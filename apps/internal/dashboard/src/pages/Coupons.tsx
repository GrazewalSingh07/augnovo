import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Tag, Copy, Check } from 'lucide-react';
import api from '@/services/api';

const PLAN_OPTIONS = ['starter', 'pro', 'business'];

const EMPTY: any = {
  code: '', description: '', type: 'percentage', value: '',
  maxUses: '', appliesTo: [], isActive: true, expiresAt: '',
  duration: 'once', durationInMonths: '', kind: 'plan',
};

const KIND_LABEL: Record<string, string> = { plan: 'Plan', addon: 'Add-on', topup: 'Credit top-up' };

export default function Coupons() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const { data: coupons = [], isLoading } = useQuery({
    queryKey: ['coupons'],
    queryFn: () => api.get('/coupons').then(r => r.data),
  });
  const { data: addons = [] } = useQuery<any[]>({
    queryKey: ['addons'],
    queryFn: () => api.get('/addons').then(r => r.data),
  });

  const save = useMutation({
    mutationFn: (c: any) => c._id ? api.put(`/coupons/${c._id}`, c) : api.post('/coupons', c),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['coupons'] }); setEditing(null); },
    onError: (e: any) => alert(e.response?.data?.message || e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/coupons/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coupons'] }),
  });

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(null), 1500);
  };

  const openNew = () => setEditing({ ...EMPTY, appliesTo: [] });
  const openEdit = (c: any) => setEditing({
    ...c,
    value: c.value, maxUses: c.maxUses ?? '',
    expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : '',
    appliesTo: c.appliesTo || [],
    duration: c.duration || 'once',
    durationInMonths: c.durationInMonths ?? '',
    kind: c.kind || 'plan',
  });

  const togglePlan = (slug: string) => {
    const has = editing.appliesTo.includes(slug);
    setEditing({ ...editing, appliesTo: has ? editing.appliesTo.filter((p: string) => p !== slug) : [...editing.appliesTo, slug] });
  };

  const inp = 'w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-white text-2xl font-bold">Coupons</h1>
        <button onClick={openNew} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm">
          <Plus size={14} /> New Coupon
        </button>
      </div>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Code</th>
              <th className="text-left px-5 py-3">Discount</th>
              <th className="text-left px-5 py-3">Used</th>
              <th className="text-left px-5 py-3">Applies To</th>
              <th className="text-left px-5 py-3">Duration</th>
              <th className="text-left px-5 py-3">Expires</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : coupons.length === 0 ? (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-gray-500">No coupons yet</td></tr>
            ) : coupons.map((c: any) => (
              <tr key={c._id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Tag size={12} className="text-indigo-400" />
                    <span className="text-white font-mono text-sm font-semibold">{c.code}</span>
                    <button onClick={() => copyCode(c.code)} className="text-gray-600 hover:text-gray-300">
                      {copied === c.code ? <Check size={11} className="text-green-400" /> : <Copy size={11} />}
                    </button>
                  </div>
                  {c.description && <p className="text-gray-500 text-xs mt-0.5 ml-4">{c.description}</p>}
                </td>
                <td className="px-5 py-3 text-indigo-400 text-sm font-semibold">
                  {c.type === 'percentage' ? `${c.value}% off` : `£${c.value} off`}
                </td>
                <td className="px-5 py-3 text-gray-400 text-sm">
                  {c.usedCount}{c.maxUses ? ` / ${c.maxUses}` : ''}
                </td>
                <td className="px-5 py-3 text-gray-400 text-sm">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-gray-300 mr-1.5">{KIND_LABEL[c.kind || 'plan']}</span>
                  {c.appliesTo?.length ? c.appliesTo.join(', ') : (c.kind || 'plan') === 'addon' ? 'All add-ons' : (c.kind || 'plan') === 'topup' ? 'Any top-up' : 'All plans'}
                </td>
                <td className="px-5 py-3 text-gray-400 text-xs">
                  {c.duration === 'forever' ? <span className="text-green-400">Forever</span>
                    : c.duration === 'repeating' ? `${c.durationInMonths}mo`
                    : 'Once'}
                </td>
                <td className="px-5 py-3 text-gray-500 text-xs">
                  {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : '—'}
                </td>
                <td className="px-5 py-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${c.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                    {c.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => openEdit(c)} className="text-gray-400 hover:text-white"><Pencil size={13} /></button>
                    <button onClick={() => { if (confirm(c.isActive ? 'Deactivate this coupon?' : 'Delete permanently?')) remove.mutate(c._id); }} className="text-gray-400 hover:text-red-400"><Trash2 size={13} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[520px] max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Coupon' : 'New Coupon'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Code</label>
                  <input maxLength={30} value={editing.code} onChange={e => setEditing({ ...editing, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="LAUNCH50" className={inp + ' font-mono uppercase'} />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Description</label>
                  <input maxLength={200} value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} placeholder="Launch discount" className={inp} />
                </div>
              </div>

              <div>
                <label className="text-gray-500 text-xs block mb-1">Coupon for</label>
                <select value={editing.kind || 'plan'} onChange={e => setEditing({ ...editing, kind: e.target.value, appliesTo: [] })} className={inp}>
                  <option value="plan">Plans (subscription checkout and upgrades)</option>
                  <option value="addon">Add-ons</option>
                  <option value="topup">Credit top-ups</option>
                </select>
                <p className="text-[10px] text-gray-500 mt-1">A coupon works only for its kind. One use per customer across everything.</p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Type</label>
                  <select value={editing.type} onChange={e => setEditing({ ...editing, type: e.target.value })} className={inp}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (£)</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">{editing.type === 'percentage' ? 'Value (%)' : 'Value (£)'}</label>
                  <input type="number" value={editing.value} onChange={e => setEditing({ ...editing, value: e.target.value })} placeholder={editing.type === 'percentage' ? '20' : '10'} className={inp} />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Max Uses</label>
                  <input type="number" value={editing.maxUses} onChange={e => setEditing({ ...editing, maxUses: e.target.value })} placeholder="Unlimited" className={inp} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Duration</label>
                  <select value={editing.duration} onChange={e => setEditing({ ...editing, duration: e.target.value, durationInMonths: '' })} className={inp}>
                    <option value="once">Once (first payment only)</option>
                    <option value="repeating">Repeating (N months)</option>
                    <option value="forever">Forever (every renewal)</option>
                  </select>
                </div>
                {editing.duration === 'repeating' && (
                  <div>
                    <label className="text-gray-500 text-xs block mb-1">Months</label>
                    <input type="number" min={1} value={editing.durationInMonths} onChange={e => setEditing({ ...editing, durationInMonths: e.target.value })} placeholder="3" className={inp} />
                  </div>
                )}
              </div>

              <div>
                <label className="text-gray-500 text-xs block mb-1">Expires At</label>
                <input type="date" value={editing.expiresAt} onChange={e => setEditing({ ...editing, expiresAt: e.target.value })} className={inp} />
              </div>

              {(editing.kind || 'plan') !== 'topup' && (
                <div>
                  <label className="text-gray-500 text-xs block mb-2">
                    Applies To (leave empty for {(editing.kind || 'plan') === 'addon' ? 'every add-on' : 'all plans'})
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {((editing.kind || 'plan') === 'addon' ? addons.map((a: any) => a.key) : PLAN_OPTIONS).map((key: string) => (
                      <label key={key} className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
                        <input type="checkbox" checked={editing.appliesTo.includes(key)} onChange={() => togglePlan(key)} />
                        <span className={(editing.kind || 'plan') === 'addon' ? 'font-mono' : 'capitalize'}>{key}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                <input type="checkbox" checked={editing.isActive} onChange={e => setEditing({ ...editing, isActive: e.target.checked })} />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setEditing(null)} className="px-4 py-2 text-gray-400 text-sm hover:text-white">Cancel</button>
              <button
                onClick={() => save.mutate({ ...editing, value: Number(editing.value), maxUses: editing.maxUses ? Number(editing.maxUses) : null, expiresAt: editing.expiresAt || null, durationInMonths: editing.duration === 'repeating' && editing.durationInMonths ? Number(editing.durationInMonths) : null })}
                disabled={save.isPending}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg text-sm disabled:opacity-50"
              >
                {save.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
