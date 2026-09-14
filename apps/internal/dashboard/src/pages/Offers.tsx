import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Sparkles } from 'lucide-react';
import api from '@/services/api';

const PLAN_OPTIONS = ['starter', 'pro', 'business'];

const STYLE_COLORS: Record<string, string> = {
  promo:   'bg-purple-500/20 text-purple-300 border-purple-500/30',
  info:    'bg-blue-500/20 text-blue-300 border-blue-500/30',
  success: 'bg-green-500/20 text-green-300 border-green-500/30',
  warning: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
};

const EMPTY: any = {
  title: '', description: '', ctaText: 'Upgrade Now', ctaUrl: '/billing?scrollToPlans=1',
  style: 'promo', couponCode: '', discountType: '', discountValue: '',
  appliesTo: [], startsAt: '', expiresAt: '', isActive: true,
};

function toDatetimeLocal(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toISOString().slice(0, 16);
}

export default function Offers() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);

  const { data: offers = [], isLoading } = useQuery({
    queryKey: ['offers'],
    queryFn: () => api.get('/offers').then(r => r.data),
  });

  const save = useMutation({
    mutationFn: (o: any) => o._id ? api.put(`/offers/${o._id}`, o) : api.post('/offers', o),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['offers'] }); setEditing(null); },
    onError: (e: any) => alert(e.response?.data?.message || e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/offers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['offers'] }),
  });

  const openNew  = () => setEditing({ ...EMPTY, appliesTo: [] });
  const openEdit = (o: any) => setEditing({
    ...o,
    discountValue: o.discountValue ?? '',
    appliesTo: o.appliesTo || [],
    startsAt: toDatetimeLocal(o.startsAt),
    expiresAt: toDatetimeLocal(o.expiresAt),
  });

  const togglePlan = (slug: string) => {
    const has = editing.appliesTo.includes(slug);
    setEditing({ ...editing, appliesTo: has ? editing.appliesTo.filter((p: string) => p !== slug) : [...editing.appliesTo, slug] });
  };

  const handleSave = () => {
    save.mutate({
      ...editing,
      discountValue: editing.discountValue !== '' ? Number(editing.discountValue) : 0,
      discountType: editing.discountType || '',
    });
  };

  const isLive = (o: any) => {
    const now = Date.now();
    return o.isActive && new Date(o.startsAt).getTime() <= now && new Date(o.expiresAt).getTime() > now;
  };

  const inp = 'w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-white text-2xl font-bold">Offers & Banners</h1>
        <button onClick={openNew} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm">
          <Plus size={14} /> New Offer
        </button>
      </div>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Title</th>
              <th className="text-left px-5 py-3">Style</th>
              <th className="text-left px-5 py-3">Discount</th>
              <th className="text-left px-5 py-3">Coupon</th>
              <th className="text-left px-5 py-3">Applies To</th>
              <th className="text-left px-5 py-3">Window</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={8} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : offers.length === 0 ? (
              <tr><td colSpan={8} className="px-5 py-10 text-center text-gray-500">No offers yet</td></tr>
            ) : offers.map((o: any) => (
              <tr key={o._id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <Sparkles size={12} className="text-indigo-400 shrink-0" />
                    <span className="text-white text-sm font-medium">{o.title}</span>
                  </div>
                  {o.description && <p className="text-gray-500 text-xs mt-0.5 ml-4 max-w-[220px] truncate">{o.description}</p>}
                </td>
                <td className="px-5 py-3">
                  <span className={`text-xs px-2 py-0.5 rounded-full border capitalize ${STYLE_COLORS[o.style] || STYLE_COLORS.promo}`}>{o.style}</span>
                </td>
                <td className="px-5 py-3 text-indigo-400 text-sm">
                  {o.discountType && o.discountValue
                    ? o.discountType === 'percentage' ? `${o.discountValue}% off` : `£${o.discountValue} off`
                    : <span className="text-gray-600">—</span>}
                </td>
                <td className="px-5 py-3 text-gray-400 font-mono text-xs">{o.couponCode || <span className="text-gray-600">—</span>}</td>
                <td className="px-5 py-3 text-gray-400 text-xs">{o.appliesTo?.length ? o.appliesTo.join(', ') : 'All plans'}</td>
                <td className="px-5 py-3 text-gray-500 text-xs">
                  <div>{new Date(o.startsAt).toLocaleDateString()}</div>
                  <div className="text-gray-600">→ {new Date(o.expiresAt).toLocaleDateString()}</div>
                </td>
                <td className="px-5 py-3">
                  {isLive(o)
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400">Live</span>
                    : o.isActive
                      ? <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400">Scheduled</span>
                      : <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400">Inactive</span>}
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => openEdit(o)} className="text-gray-400 hover:text-white"><Pencil size={13} /></button>
                    <button onClick={() => { if (confirm(o.isActive ? 'Deactivate this offer?' : 'Delete permanently?')) remove.mutate(o._id); }} className="text-gray-400 hover:text-red-400"><Trash2 size={13} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[560px] max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Offer' : 'New Offer'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-gray-500 text-xs block mb-1">Title *</label>
                <input value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} placeholder="🚀 Launch offer — 30% off all plans!" className={inp} />
              </div>

              <div>
                <label className="text-gray-500 text-xs block mb-1">Description</label>
                <input value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} placeholder="Limited time. Use code LAUNCH30 at checkout." className={inp} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">CTA Button Text</label>
                  <input value={editing.ctaText} onChange={e => setEditing({ ...editing, ctaText: e.target.value })} placeholder="Upgrade Now" className={inp} />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">CTA URL</label>
                  <input value={editing.ctaUrl} onChange={e => setEditing({ ...editing, ctaUrl: e.target.value })} placeholder="/billing?scrollToPlans=1" className={inp} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Banner Style</label>
                  <select value={editing.style} onChange={e => setEditing({ ...editing, style: e.target.value })} className={inp}>
                    <option value="promo">Promo (purple)</option>
                    <option value="info">Info (blue)</option>
                    <option value="success">Success (green)</option>
                    <option value="warning">Warning (yellow)</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Coupon Code (optional)</label>
                  <input value={editing.couponCode} onChange={e => setEditing({ ...editing, couponCode: e.target.value.toUpperCase() })} placeholder="LAUNCH30" className={inp + ' font-mono uppercase'} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Discount Type</label>
                  <select value={editing.discountType} onChange={e => setEditing({ ...editing, discountType: e.target.value, discountValue: '' })} className={inp}>
                    <option value="">None (display only)</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed (£)</option>
                  </select>
                </div>
                {editing.discountType && (
                  <div>
                    <label className="text-gray-500 text-xs block mb-1">{editing.discountType === 'percentage' ? 'Value (%)' : 'Value (£)'}</label>
                    <input type="number" value={editing.discountValue} onChange={e => setEditing({ ...editing, discountValue: e.target.value })} placeholder={editing.discountType === 'percentage' ? '30' : '10'} className={inp} />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Starts At *</label>
                  <input type="datetime-local" value={editing.startsAt} onChange={e => setEditing({ ...editing, startsAt: e.target.value })} className={inp} />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Expires At *</label>
                  <input type="datetime-local" value={editing.expiresAt} onChange={e => setEditing({ ...editing, expiresAt: e.target.value })} className={inp} />
                </div>
              </div>

              <div>
                <label className="text-gray-500 text-xs block mb-2">Applies To (leave empty for all plans)</label>
                <div className="flex gap-3 flex-wrap">
                  {PLAN_OPTIONS.map(slug => (
                    <label key={slug} className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer">
                      <input type="checkbox" checked={editing.appliesTo.includes(slug)} onChange={() => togglePlan(slug)} />
                      <span className="capitalize">{slug}</span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
                <input type="checkbox" checked={editing.isActive} onChange={e => setEditing({ ...editing, isActive: e.target.checked })} />
                Active
              </label>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setEditing(null)} className="px-4 py-2 text-gray-400 text-sm hover:text-white">Cancel</button>
              <button
                onClick={handleSave}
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
