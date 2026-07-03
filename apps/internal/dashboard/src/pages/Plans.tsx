import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X } from 'lucide-react';
import api from '@/services/api';

const EMPTY_PLAN = {
  name: '', slug: '', price: 0, interval: 'monthly', isFree: false, sortOrder: 0,
  limits: { bots: 1, messagesPerMonth: 1000, knowledgeSources: 5 },
  features: { analytics: 'basic', prioritySupport: false, slaGuarantee: false, dedicatedSuccessManager: false, customBranding: false },
};

export default function Plans() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['plans'],
    queryFn: () => api.get('/plans').then((r) => r.data),
  });

  const save = useMutation({
    mutationFn: (plan: any) => plan._id ? api.put(`/plans/${plan._id}`, plan) : api.post('/plans', plan),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['plans'] }); setEditing(null); },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/plans/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-white text-2xl font-bold">Plans</h1>
        <button
          onClick={() => setEditing({ ...EMPTY_PLAN })}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm transition-colors"
        >
          <Plus size={14} /> New Plan
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {isLoading ? <p className="text-gray-500">Loading...</p> :
          plans.map((plan: any) => (
            <div key={plan._id} className="bg-[#111122] border border-white/10 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-white font-semibold">{plan.name}</h3>
                  <p className="text-gray-500 text-xs font-mono">{plan.slug}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setEditing({ ...plan })} className="text-gray-400 hover:text-white"><Pencil size={14} /></button>
                  <button onClick={() => { if (confirm('Deactivate this plan?')) remove.mutate(plan._id); }} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
                </div>
              </div>
              <p className="text-indigo-400 text-xl font-bold mb-3">{plan.isFree ? 'Free' : `$${plan.price}/mo`}</p>
              <div className="space-y-1 text-xs text-gray-400">
                <p>Bots: {plan.limits?.bots}</p>
                <p>Messages/mo: {plan.limits?.messagesPerMonth?.toLocaleString()}</p>
                <p>Knowledge Sources: {plan.limits?.knowledgeSources}</p>
                <p>Analytics: {plan.features?.analytics}</p>
              </div>
              {!plan.isActive && <span className="inline-block mt-2 text-xs text-red-400 bg-red-500/10 px-2 py-0.5 rounded">Inactive</span>}
            </div>
          ))
        }
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[520px] max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Plan' : 'New Plan'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Plan Name</label>
                  <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Starter" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Slug</label>
                  <input value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder="e.g. starter" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Price ($/mo)</label>
                  <input type="number" value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="0" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Sort Order</label>
                  <input type="number" value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="0" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-400 self-end pb-2">
                  <input type="checkbox" checked={editing.isFree} onChange={(e) => setEditing({ ...editing, isFree: e.target.checked })} /> Free plan
                </label>
              </div>
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-2">Limits</p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Bots</label>
                  <input type="number" value={editing.limits.bots} onChange={(e) => setEditing({ ...editing, limits: { ...editing.limits, bots: e.target.value === '' ? '' : Number(e.target.value) } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Messages/mo</label>
                  <input type="number" value={editing.limits.messagesPerMonth} onChange={(e) => setEditing({ ...editing, limits: { ...editing.limits, messagesPerMonth: e.target.value === '' ? '' : Number(e.target.value) } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Knowledge Sources</label>
                  <input type="number" value={editing.limits.knowledgeSources} onChange={(e) => setEditing({ ...editing, limits: { ...editing.limits, knowledgeSources: e.target.value === '' ? '' : Number(e.target.value) } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
              </div>
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-2">Features</p>
              <div className="grid grid-cols-2 gap-2">
                <select value={editing.features.analytics} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, analytics: e.target.value } })} className="bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none">
                  <option value="basic">Basic Analytics</option>
                  <option value="advanced">Advanced Analytics</option>
                </select>
                {(['prioritySupport', 'slaGuarantee', 'dedicatedSuccessManager', 'customBranding'] as const).map((f) => (
                  <label key={f} className="flex items-center gap-2 text-sm text-gray-400">
                    <input type="checkbox" checked={editing.features[f]} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, [f]: e.target.checked } })} />
                    {f.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}
                  </label>
                ))}
              </div>
              {/* Stripe IDs — auto-generated, read-only */}
              {editing._id && editing.stripe?.productId && (
                <div>
                  <p className="text-gray-500 text-xs uppercase tracking-wider mt-2">Stripe (auto-managed)</p>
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
