import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X } from 'lucide-react';
import api from '@/services/api';

const EMPTY_PLAN = {
  name: '', slug: '', price: '', isFree: false, isEnterprise: false, sortOrder: '',
  limits: { bots: '', tokensPerMonth: '', knowledgeSources: '', storageMB: '', teamMembers: '' },
  features: { model: 'haiku', analytics: 'none', support: 'community', slaGuarantee: false, customBranding: false, apiAccess: false },
  tokenRate: '',
};

const num = (v: any) => v === '' || v === null || v === undefined ? '' : Number(v);
const setNum = (val: string) => val === '' ? '' : Number(val);

function formatTokens(n: number) {
  if (n >= 999999999) return 'Unlimited';
  if (n >= 1000000) return (n / 1000000) + 'M';
  if (n >= 1000) return (n / 1000) + 'K';
  return String(n);
}

function formatStorage(mb: number) {
  if (mb >= 999999) return 'Unlimited';
  if (mb >= 1024) return (mb / 1024) + 'GB';
  return mb + 'MB';
}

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
                  <div className="flex items-center gap-2">
                    <h3 className="text-white font-semibold">{plan.name}</h3>
                    {plan.isFree && <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/20 text-green-400">Free</span>}
                    {plan.isEnterprise && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400">Enterprise</span>}
                  </div>
                  <p className="text-gray-500 text-xs font-mono">{plan.slug}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setEditing({ ...plan, price: num(plan.price), sortOrder: num(plan.sortOrder), tokenRate: num(plan.tokenRate), limits: { ...plan.limits, bots: num(plan.limits?.bots), tokensPerMonth: num(plan.limits?.tokensPerMonth), knowledgeSources: num(plan.limits?.knowledgeSources), storageMB: num(plan.limits?.storageMB), teamMembers: num(plan.limits?.teamMembers) } })} className="text-gray-400 hover:text-white"><Pencil size={14} /></button>
                  <button onClick={() => { if (confirm('Deactivate this plan?')) remove.mutate(plan._id); }} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
                </div>
              </div>
              <p className="text-indigo-400 text-xl font-bold mb-3">
                {plan.isFree ? 'Free' : plan.isEnterprise ? 'Pay per use' : `$${plan.price}/mo`}
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-400">
                <p>Tokens: {formatTokens(plan.limits?.tokensPerMonth || 0)}</p>
                <p>Bots: {plan.limits?.bots > 99999 ? 'Unlimited' : plan.limits?.bots}</p>
                <p>Sources: {plan.limits?.knowledgeSources > 99999 ? 'Unlimited' : plan.limits?.knowledgeSources}</p>
                <p>Storage: {formatStorage(plan.limits?.storageMB || 0)}</p>
                <p>Team: {plan.limits?.teamMembers > 99999 ? 'Unlimited' : plan.limits?.teamMembers}</p>
                <p>Model: {plan.features?.model}</p>
                <p>Analytics: {plan.features?.analytics}</p>
                <p>Support: {plan.features?.support}</p>
              </div>
              {plan.tokenRate && <p className="text-xs text-purple-400 mt-2">${plan.tokenRate}/1M tokens</p>}
              {!plan.isActive && <span className="inline-block mt-2 text-xs text-red-400 bg-red-500/10 px-2 py-0.5 rounded">Inactive</span>}
            </div>
          ))
        }
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[560px] max-h-[85vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Plan' : 'New Plan'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              {/* Name & Slug */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Plan Name</label>
                  <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Pro" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Slug</label>
                  <input value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder="e.g. pro" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none font-mono" />
                </div>
              </div>

              {/* Price, Sort, Flags */}
              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Price ($/mo)</label>
                  <input type="number" value={editing.price} onChange={(e) => setEditing({ ...editing, price: setNum(e.target.value) })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Sort Order</label>
                  <input type="number" value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: setNum(e.target.value) })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Token Rate ($/1M)</label>
                  <input type="number" value={editing.tokenRate} onChange={(e) => setEditing({ ...editing, tokenRate: setNum(e.target.value) })} placeholder="—" className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none" />
                </div>
                <div className="flex flex-col gap-1.5 pt-5">
                  <label className="flex items-center gap-2 text-xs text-gray-400">
                    <input type="checkbox" checked={editing.isFree} onChange={(e) => setEditing({ ...editing, isFree: e.target.checked })} /> Free
                  </label>
                  <label className="flex items-center gap-2 text-xs text-gray-400">
                    <input type="checkbox" checked={editing.isEnterprise} onChange={(e) => setEditing({ ...editing, isEnterprise: e.target.checked })} /> Enterprise
                  </label>
                </div>
              </div>

              {/* Limits */}
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-2">Limits</p>
              <div className="grid grid-cols-5 gap-3">
                {[
                  { key: 'bots', label: 'Bots' },
                  { key: 'tokensPerMonth', label: 'Tokens/mo' },
                  { key: 'knowledgeSources', label: 'Sources' },
                  { key: 'storageMB', label: 'Storage (MB)' },
                  { key: 'teamMembers', label: 'Team' },
                ].map((f) => (
                  <div key={f.key}>
                    <label className="text-gray-500 text-[10px] block mb-1">{f.label}</label>
                    <input type="number" value={(editing.limits as any)[f.key]} onChange={(e) => setEditing({ ...editing, limits: { ...editing.limits, [f.key]: setNum(e.target.value) } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-2 py-2 text-white text-sm outline-none" />
                  </div>
                ))}
              </div>

              {/* Features */}
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-2">Features</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Model</label>
                  <select value={editing.features.model} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, model: e.target.value } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none">
                    <option value="haiku">Haiku</option>
                    <option value="sonnet">Sonnet</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Analytics</label>
                  <select value={editing.features.analytics} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, analytics: e.target.value } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none">
                    <option value="none">None</option>
                    <option value="basic">Basic</option>
                    <option value="advanced">Advanced</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="text-gray-500 text-xs block mb-1">Support</label>
                  <select value={editing.features.support} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, support: e.target.value } })} className="w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none">
                    <option value="community">Community</option>
                    <option value="email">Email</option>
                    <option value="priority">Priority</option>
                    <option value="dedicated">Dedicated</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5 pt-5">
                  <label className="flex items-center gap-2 text-xs text-gray-400">
                    <input type="checkbox" checked={editing.features.slaGuarantee} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, slaGuarantee: e.target.checked } })} /> SLA Guarantee
                  </label>
                  <label className="flex items-center gap-2 text-xs text-gray-400">
                    <input type="checkbox" checked={editing.features.customBranding} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, customBranding: e.target.checked } })} /> Custom Branding
                  </label>
                  <label className="flex items-center gap-2 text-xs text-gray-400">
                    <input type="checkbox" checked={editing.features.apiAccess} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, apiAccess: e.target.checked } })} /> API Access
                  </label>
                </div>
              </div>

              {/* Stripe (read-only) */}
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
