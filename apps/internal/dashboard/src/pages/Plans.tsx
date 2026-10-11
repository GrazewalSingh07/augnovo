import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, X, Copy } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '@/services/api';

const EMPTY_PLAN = {
  name: '', slug: '', price: '', interval: 'monthly',
  isActive: true, isFree: false, isEnterprise: false, sortOrder: '',
  limits: {
    projects: '', bots: '', creditsPerMonth: '',
    storageMB: '', pagesPerCrawl: '', teamMembers: '',
  },
  features: {
    model: 'flash', analytics: 'none', support: 'community',
    slaGuarantee: false, customBranding: false,
    customDomain: false, clientPortal: false, teamEnabled: false, connectors: false,
  },
  // Add-on keys customers on this plan may buy. Add-ons are never included
  // in a plan (Enterprise too) — this only says which ones are for sale.
  availableAddons: [] as string[],
  tokenRate: '',
  overageCapGBP: '',
};

const num = (v: any) => v === '' || v === null || v === undefined ? '' : Number(v);
const setNum = (val: string) => val === '' ? '' : Number(val);

// Baseline the £499 platform fee buys (25 bots, 2.5 GB, 1.7M credits —
// sized for ~20% margin at full burn) — prefilled when Enterprise is ticked
// so a new enterprise plan never ships with Free-tier limits.
const ENTERPRISE_DEFAULTS = {
  price: 499,
  tokenRate: 10,
  overageCapGBP: 500,
  limits: {
    projects: 25, bots: 25, creditsPerMonth: 1700000,
    storageMB: 2560, pagesPerCrawl: 1000, teamMembers: 15,
  },
  features: {
    model: 'flash', analytics: 'advanced', support: 'email',
    slaGuarantee: false, customBranding: true,
    customDomain: false, clientPortal: true, teamEnabled: true, connectors: false,
  },
};

function formatCredits(n: number) {
  if (n >= 999999) return 'Unlimited';
  if (n >= 1000) return (n / 1000) + 'K';
  return String(n);
}
function formatStorage(mb: number) {
  if (mb >= 999999) return 'Unlimited';
  if (mb >= 1024) return (mb / 1024) + 'GB';
  return mb + 'MB';
}

// Every editable-in-form field on the Plan schema — kept as a spec so the form
// and the display card stay in sync. New field on the schema? Add it here.
// Only settings the app actually enforces. "Sources" (knowledgeSources) used
// to live here but nothing ever read it — storage is the real cap.
const LIMIT_FIELDS: { key: keyof typeof EMPTY_PLAN.limits; label: string; hint?: string }[] = [
  { key: 'projects', label: 'Projects', hint: 'Blocks creating more' },
  { key: 'bots', label: 'Bots', hint: 'Blocks creating more' },
  { key: 'creditsPerMonth', label: 'Credits/mo', hint: 'Pauses chat + indexing at 100%' },
  { key: 'storageMB', label: 'Storage (MB)', hint: 'Blocks uploads and crawls above it' },
  { key: 'pagesPerCrawl', label: 'Pages/crawl', hint: `Per crawl job, hard ceiling ${1000}` },
  { key: 'teamMembers', label: 'Team', hint: 'Needs "Team Enabled" to matter' },
];

const BOOL_FEATURES: { key: keyof typeof EMPTY_PLAN.features; label: string; hint?: string }[] = [
  { key: 'clientPortal', label: 'Client Portal', hint: 'Portal pages + client invites' },
  { key: 'teamEnabled', label: 'Team Enabled', hint: 'Team invites on projects' },
  { key: 'customBranding', label: 'Custom Branding', hint: 'Removes the "Powered by" badge; unlocks PWA' },
  { key: 'slaGuarantee', label: 'SLA Guarantee', hint: 'Display only, nothing is enforced' },
];
// Live Data Connectors and Custom Domain are add-ons, sold on top of a plan,
// never included — they are picked in the "Add-ons for sale" list below.

export default function Plans() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any>(null);

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['plans'],
    queryFn: () => api.get('/plans').then((r) => r.data),
  });
  const { data: addons = [] } = useQuery<any[]>({
    queryKey: ['addons'],
    queryFn: () => api.get('/addons').then((r) => r.data),
  });

  const duplicateTest = useMutation({
    mutationFn: (id: string) => api.post(`/plans/${id}/duplicate-test`).then((r) => r.data),
    onSuccess: (plan: any) => { qc.invalidateQueries({ queryKey: ['plans'] }); alert(`Created "${plan.name}" (${plan.slug}) at £1 — inactive until you tick Active.`); },
    onError: (err: any) => alert(`Duplicate failed: ${err.response?.data?.message || err.message}`),
  });

  // Convert '' → 0 for numeric fields so Mongoose validation doesn't reject
  // empty-string values as invalid numbers.
  const sanitize = (plan: any) => {
    const zeroIfBlank = (v: any) => (v === '' || v === null || v === undefined ? 0 : Number(v));
    const nullIfBlank = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));
    return {
      ...plan,
      price: zeroIfBlank(plan.price),
      sortOrder: zeroIfBlank(plan.sortOrder),
      tokenRate: nullIfBlank(plan.tokenRate),
      overageCapGBP: nullIfBlank(plan.overageCapGBP),
      limits: {
        ...plan.limits,
        projects: zeroIfBlank(plan.limits?.projects),
        bots: zeroIfBlank(plan.limits?.bots),
        creditsPerMonth: zeroIfBlank(plan.limits?.creditsPerMonth),
        storageMB: zeroIfBlank(plan.limits?.storageMB),
        pagesPerCrawl: zeroIfBlank(plan.limits?.pagesPerCrawl),
        teamMembers: zeroIfBlank(plan.limits?.teamMembers),
      },
    };
  };

  const save = useMutation({
    mutationFn: (plan: any) => {
      const clean = sanitize(plan);
      return plan._id ? api.put(`/plans/${plan._id}`, clean) : api.post('/plans', clean);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['plans'] }); setEditing(null); },
    onError: (err: any) => {
      alert(`Save failed: ${err.response?.data?.message || err.message}`);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/plans/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
    onError: (err: any) => {
      alert(`Delete failed: ${err.response?.data?.message || err.message}`);
    },
  });

  const openEdit = (plan: any) => {
    // Normalize numeric fields (Mongo may return them as null/undefined)
    setEditing({
      ...EMPTY_PLAN, ...plan,
      price: num(plan.price),
      sortOrder: num(plan.sortOrder),
      tokenRate: num(plan.tokenRate),
      overageCapGBP: num(plan.overageCapGBP),
      availableAddons: Array.isArray(plan.availableAddons) ? plan.availableAddons : [],
      limits: {
        ...EMPTY_PLAN.limits, ...plan.limits,
        projects: num(plan.limits?.projects),
        bots: num(plan.limits?.bots),
        creditsPerMonth: num(plan.limits?.creditsPerMonth),
        storageMB: num(plan.limits?.storageMB),
        pagesPerCrawl: num(plan.limits?.pagesPerCrawl),
        teamMembers: num(plan.limits?.teamMembers),
      },
      features: {
        ...EMPTY_PLAN.features, ...plan.features,
        // legacy Claude labels -> real Gemini tiers
        model: plan.features?.model === 'sonnet' ? 'pro' : plan.features?.model === 'haiku' ? 'flash' : (plan.features?.model || 'flash'),
      },
    });
  };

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
                    {!plan.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400">Inactive</span>}
                    {String(plan.slug).startsWith('test') && <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300">Test</span>}
                  </div>
                  <p className="text-gray-500 text-xs font-mono">{plan.slug}</p>
                </div>
                <div className="flex gap-2">
                  {!plan.isFree && !String(plan.slug).startsWith('test') && (
                    <button
                      onClick={() => { if (confirm(`Create "${plan.name} (Test)" at £1 with the same limits and features?`)) duplicateTest.mutate(plan._id); }}
                      disabled={duplicateTest.isPending}
                      title="Duplicate as a £1 test plan"
                      className="text-gray-400 hover:text-yellow-300 disabled:opacity-50"
                    >
                      <Copy size={14} />
                    </button>
                  )}
                  <button onClick={() => openEdit(plan)} className="text-gray-400 hover:text-white"><Pencil size={14} /></button>
                  <button onClick={() => { if (confirm('Deactivate this plan?')) remove.mutate(plan._id); }} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
                </div>
              </div>
              <p className="text-indigo-400 text-xl font-bold mb-3">
                {plan.isFree ? 'Free' : plan.isEnterprise ? `£${plan.price}/mo + usage` : `£${plan.price}/${plan.interval === 'yearly' ? 'yr' : 'mo'}`}
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-400">
                <p>Projects: {plan.limits?.projects > 99999 ? 'Unlimited' : plan.limits?.projects}</p>
                <p>Bots: {plan.limits?.bots > 99999 ? 'Unlimited' : plan.limits?.bots}</p>
                <p>Credits: {formatCredits(plan.limits?.creditsPerMonth || 0)}</p>
                <p>Storage: {formatStorage(plan.limits?.storageMB || 0)}</p>
                <p>Pages/crawl: {plan.limits?.pagesPerCrawl}</p>
                <p>Team: {plan.limits?.teamMembers > 99999 ? 'Unlimited' : plan.limits?.teamMembers}</p>
                <p>Model: {plan.features?.model}</p>
              </div>
              {plan.tokenRate && <p className="text-xs text-purple-400 mt-2">£{plan.tokenRate}/1M tokens</p>}
              <p className="text-xs text-gray-500 mt-2">
                Add-ons for sale: {(plan.availableAddons || []).length
                  ? (plan.availableAddons as string[]).map((k) => addons.find((a) => a.key === k)?.name || k).join(', ')
                  : <span className="text-gray-600">none</span>}
              </p>
            </div>
          ))
        }
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-xl w-[640px] max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">{editing._id ? 'Edit Plan' : 'New Plan'}</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-white"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              {/* Name & Slug */}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Plan Name">
                  <input maxLength={60} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Pro" className={inputCls} />
                </Field>
                <Field label="Slug">
                  <input maxLength={40} value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder="e.g. pro" className={inputCls + ' font-mono'} />
                </Field>
              </div>

              {/* Price, Interval, Sort, TokenRate */}
              <div className="grid grid-cols-4 gap-3">
                <Field label="Price (£)">
                  <input type="number" value={editing.price} onChange={(e) => setEditing({ ...editing, price: setNum(e.target.value) })} className={inputCls} />
                </Field>
                <Field label="Interval">
                  <select value={editing.interval || 'monthly'} onChange={(e) => setEditing({ ...editing, interval: e.target.value })} className={inputCls}>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </Field>
                <Field label="Sort Order">
                  <input type="number" value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: setNum(e.target.value) })} className={inputCls} />
                </Field>
                <Field label="Token Rate (£/1M)">
                  <input type="number" value={editing.tokenRate} onChange={(e) => setEditing({ ...editing, tokenRate: setNum(e.target.value) })} placeholder="—" className={inputCls} />
                </Field>
                <Field label="Overage cap (£)">
                  <input type="number" value={editing.overageCapGBP} onChange={(e) => setEditing({ ...editing, overageCapGBP: setNum(e.target.value) })} placeholder="—" className={inputCls} />
                </Field>
              </div>

              {/* Flags */}
              <div className="flex gap-5 pt-1">
                <Check label="Active" value={editing.isActive ?? true} onChange={(v) => setEditing({ ...editing, isActive: v })} />
                <Check label="Free" value={editing.isFree} onChange={(v) => setEditing({ ...editing, isFree: v })} />
                <Check label="Enterprise" value={editing.isEnterprise} onChange={(v) => {
                  // Ticking Enterprise on a fresh plan prefills the platform-fee
                  // baseline so it never ships with Free-tier limits by accident
                  if (v && !editing._id) {
                    setEditing({
                      ...editing,
                      isEnterprise: true,
                      price: editing.price === '' ? ENTERPRISE_DEFAULTS.price : editing.price,
                      overageCapGBP: editing.overageCapGBP === '' ? ENTERPRISE_DEFAULTS.overageCapGBP : editing.overageCapGBP,
                      tokenRate: editing.tokenRate === '' ? ENTERPRISE_DEFAULTS.tokenRate : editing.tokenRate,
                      limits: Object.fromEntries(Object.entries(ENTERPRISE_DEFAULTS.limits).map(([k, dv]) =>
                        [k, (editing.limits as any)[k] === '' ? dv : (editing.limits as any)[k]])),
                      features: { ...ENTERPRISE_DEFAULTS.features },
                    });
                  } else {
                    setEditing({ ...editing, isEnterprise: v });
                  }
                }} />
              </div>

              {/* Limits */}
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-3">Limits</p>
              <div className="grid grid-cols-4 gap-3">
                {LIMIT_FIELDS.map((f) => (
                  <Field key={f.key} label={f.label}>
                    <input
                      type="number"
                      value={(editing.limits as any)[f.key]}
                      onChange={(e) => setEditing({ ...editing, limits: { ...editing.limits, [f.key]: setNum(e.target.value) } })}
                      className={inputCls}
                    />
                    {f.hint && <p className="text-[10px] text-gray-500 mt-1">{f.hint}</p>}
                  </Field>
                ))}
              </div>

              {/* Feature selects */}
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-3">Features</p>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Model">
                  <select value={editing.features.model} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, model: e.target.value } })} className={inputCls}>
                    <option value="flash">Standard — GPT-5 mini</option>
                    <option value="pro">Pro — Gemini 2.5 Pro (~4-5x cost)</option>
                  </select>
                </Field>
                <Field label="Analytics">
                  <select value={editing.features.analytics} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, analytics: e.target.value } })} className={inputCls}>
                    <option value="none">None</option>
                    <option value="basic">Basic</option>
                    <option value="advanced">Advanced</option>
                    <option value="custom">Custom</option>
                  </select>
                </Field>
                <Field label="Support">
                  <select value={editing.features.support} onChange={(e) => setEditing({ ...editing, features: { ...editing.features, support: e.target.value } })} className={inputCls}>
                    <option value="community">Community</option>
                    <option value="email">Email</option>
                    <option value="priority">Priority</option>
                    <option value="dedicated">Dedicated</option>
                  </select>
                </Field>
              </div>

              {/* Feature toggles */}
              <div className="grid grid-cols-3 gap-x-3 gap-y-2 pt-1">
                {BOOL_FEATURES.map((f) => (
                  <div key={f.key}>
                    <Check
                      label={f.label}
                      value={(editing.features as any)[f.key]}
                      onChange={(v) => setEditing({ ...editing, features: { ...editing.features, [f.key]: v } })}
                    />
                    {f.hint && <p className="text-[10px] text-gray-500 mt-0.5 ml-6">{f.hint}</p>}
                  </div>
                ))}
              </div>

              {/* Add-ons for sale on this plan */}
              <p className="text-gray-500 text-xs uppercase tracking-wider mt-3">Add-ons for sale</p>
              <p className="text-[10px] text-gray-500 -mt-1">Never included in the plan — ticked ones are offered to customers on it at the add-on's own price. Test plans should list the £1 test clones. Manage the catalog under <Link to="/addons" className="text-indigo-400 hover:underline">Add-ons</Link>.</p>
              {addons.length === 0 ? (
                <p className="text-xs text-gray-500">No add-ons in the catalog yet.</p>
              ) : (
                <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
                  {addons.map((a) => {
                    const checked = (editing.availableAddons || []).includes(a.key);
                    const portalNeeded = a.featureKey === 'customDomain' && !a.isTest && !editing.features.clientPortal;
                    return (
                      <div key={a.key}>
                        <Check
                          label={`${a.name} — £${a.price}/${a.scope === 'project' ? 'project/' : ''}mo${a.isTest ? ' (test)' : ''}${!a.isActive ? ' (inactive)' : ''}`}
                          value={checked}
                          onChange={(v) => setEditing({
                            ...editing,
                            availableAddons: v
                              ? [...(editing.availableAddons || []), a.key]
                              : (editing.availableAddons || []).filter((k: string) => k !== a.key),
                          })}
                        />
                        {portalNeeded && checked && <p className="text-[10px] text-yellow-400 mt-0.5 ml-6">Needs Client Portal on — the domain is served from the portal</p>}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Stripe (read-only) */}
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
