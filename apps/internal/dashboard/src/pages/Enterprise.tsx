import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Building2, Zap, HardDrive, Bot, FileText, Plus, ChevronRight, RefreshCw, Settings, ExternalLink, Receipt } from 'lucide-react';
import api from '@/services/api';

function fmtCredits(n: number) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(0) + 'K';
  return String(n);
}

function UsageBar({ used, limit, label, color = 'bg-indigo-500' }: { used: number; limit: number; label: string; color?: string }) {
  const pct = limit > 999990 ? 0 : Math.min((used / limit) * 100, 100);
  const over = used > limit;
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-gray-400">{label}</span>
        <span className={over ? 'text-red-400 font-semibold' : 'text-gray-400'}>
          {used.toLocaleString()} / {limit > 999990 ? '∞' : limit.toLocaleString()}
          {over && ' ⚠ OVER'}
        </span>
      </div>
      {limit <= 999990 && (
        <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${over ? 'bg-red-500' : color}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

// ── Customer detail panel ──────────────────────────────────────────────────
function CustomerDetail({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [showAssign, setShowAssign] = useState(false);
  const [showLimits, setShowLimits] = useState(false);
  const [showInvoiceItem, setShowInvoiceItem] = useState(false);
  const [limitsForm, setLimitsForm] = useState<any>({});
  const [invoiceDesc, setInvoiceDesc] = useState('');
  const [invoiceAmt, setInvoiceAmt] = useState('');

  const { data: summary, isLoading } = useQuery({
    queryKey: ['enterprise-summary', userId],
    queryFn: () => api.get(`/enterprise/customers/${userId}`).then(r => r.data),
  });

  const { data: invoices = [], isLoading: invLoading } = useQuery({
    queryKey: ['enterprise-invoices', userId],
    queryFn: () => api.get(`/enterprise/customers/${userId}/invoices`).then(r => r.data),
  });

  const reportOverages = useMutation({
    mutationFn: () => api.post(`/enterprise/customers/${userId}/report-overages`).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['enterprise-summary', userId] }),
  });

  const saveLimits = useMutation({
    mutationFn: () => api.patch(`/enterprise/customers/${userId}/limits`, limitsForm).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['enterprise-summary', userId] }); setShowLimits(false); },
  });

  const addItem = useMutation({
    mutationFn: () => api.post(`/enterprise/customers/${userId}/invoice-item`, { description: invoiceDesc, amountGBP: Number(invoiceAmt) }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['enterprise-invoices', userId] }); setShowInvoiceItem(false); setInvoiceDesc(''); setInvoiceAmt(''); },
  });

  const inp = 'w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none';

  if (isLoading) return <div className="text-gray-500 text-sm p-4">Loading...</div>;
  if (!summary) return <div className="text-gray-500 text-sm p-4">No active enterprise subscription</div>;

  const { plan, limits, usage, overages, estimatedOverage, overageRates, currentPeriodStart, currentPeriodEnd } = summary;

  return (
    <div className="space-y-5">
      {/* Billing period */}
      <div className="bg-[#0d0d1f] border border-white/10 rounded-xl p-4 flex items-center justify-between">
        <div>
          <p className="text-white font-semibold">{plan.name} — £{plan.price}/mo</p>
          <p className="text-gray-500 text-xs mt-0.5">
            Period: {new Date(currentPeriodStart).toLocaleDateString()} → {new Date(currentPeriodEnd).toLocaleDateString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowInvoiceItem(true)} className="flex items-center gap-1.5 text-xs bg-white/5 border border-white/10 hover:border-white/20 text-white px-3 py-1.5 rounded-lg transition-colors">
            <Plus size={11} /> Line item
          </button>
          <button onClick={() => setShowLimits(true)} className="flex items-center gap-1.5 text-xs bg-white/5 border border-white/10 hover:border-white/20 text-white px-3 py-1.5 rounded-lg transition-colors">
            <Settings size={11} /> Custom limits
          </button>
          <button onClick={() => reportOverages.mutate()} disabled={reportOverages.isPending}
            className="flex items-center gap-1.5 text-xs bg-indigo-600/20 border border-indigo-500/30 hover:bg-indigo-600/30 text-indigo-300 px-3 py-1.5 rounded-lg transition-colors">
            <RefreshCw size={11} className={reportOverages.isPending ? 'animate-spin' : ''} /> Report overages
          </button>
        </div>
      </div>

      {/* Usage bars */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5 space-y-4">
        <h3 className="text-white font-semibold text-sm">Usage This Period</h3>
        <UsageBar label="Credits" used={usage.credits} limit={limits.credits} color="bg-orange-500" />
        <UsageBar label="Bots" used={usage.bots} limit={limits.bots} color="bg-green-500" />
        <UsageBar label={`Storage (${usage.storageMB} MB used)`} used={usage.storageMB} limit={limits.storageMB} color="bg-blue-500" />
      </div>

      {/* Overage estimate */}
      {(overages.tokenOverageCredits > 0 || overages.storageOverageGB > 0 || overages.botOverage > 0) && (
        <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-4">
          <h3 className="text-yellow-400 font-semibold text-sm mb-3">⚠ Estimated Overages</h3>
          <div className="space-y-1.5 text-xs">
            {overages.tokenOverageCredits > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-400">Token overage ({fmtCredits(overages.tokenOverageCredits)} credits)</span>
                <span className="text-yellow-400">£{((overages.tokenOverageCredits / 1000) * overageRates.tokenRatePer1KCredits).toFixed(2)}</span>
              </div>
            )}
            {overages.storageOverageGB > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-400">Storage overage ({overages.storageOverageGB} GB)</span>
                <span className="text-yellow-400">£{(overages.storageOverageGB * overageRates.storageRatePerGB).toFixed(2)}</span>
              </div>
            )}
            {overages.botOverage > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-400">Extra bots ({overages.botOverage} bots)</span>
                <span className="text-yellow-400">£{(overages.botOverage * overageRates.botRatePerBot).toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-white/10 pt-2 mt-2 font-semibold">
              <span className="text-white">Estimated extra charge</span>
              <span className="text-yellow-300">£{estimatedOverage.toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Invoices */}
      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <h3 className="text-white font-semibold text-sm px-5 py-4 border-b border-white/10">Invoices</h3>
        {invLoading ? (
          <p className="px-5 py-4 text-gray-500 text-sm">Loading...</p>
        ) : invoices.length === 0 ? (
          <p className="px-5 py-4 text-gray-500 text-sm">No invoices yet</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="text-gray-500 text-xs uppercase tracking-wider border-b border-white/5">
                <th className="text-left px-5 py-3">Invoice</th>
                <th className="text-left px-5 py-3">Period</th>
                <th className="text-left px-5 py-3">Amount</th>
                <th className="text-left px-5 py-3">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv: any) => (
                <tr key={inv.id} className="border-b border-white/5">
                  <td className="px-5 py-3 text-white text-sm font-mono text-xs">{inv.number || inv.id.slice(-8)}</td>
                  <td className="px-5 py-3 text-gray-400 text-xs">
                    {new Date(inv.periodStart).toLocaleDateString()} → {new Date(inv.periodEnd).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3 text-white text-sm font-semibold">
                    £{((inv.amount || 0) / 100).toFixed(2)}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${
                      inv.status === 'paid' ? 'bg-green-500/20 text-green-400'
                      : inv.status === 'open' ? 'bg-yellow-500/20 text-yellow-400'
                      : 'bg-gray-500/20 text-gray-400'
                    }`}>{inv.status}</span>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      {inv.pdfUrl && (
                        <a href={inv.pdfUrl} target="_blank" rel="noopener noreferrer"
                          className="text-gray-400 hover:text-white transition-colors" title="Download PDF">
                          <FileText size={13} />
                        </a>
                      )}
                      {inv.hostedUrl && (
                        <a href={inv.hostedUrl} target="_blank" rel="noopener noreferrer"
                          className="text-gray-400 hover:text-white transition-colors" title="View invoice">
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Custom limits modal */}
      {showLimits && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111122] border border-white/10 rounded-2xl w-[440px] p-6">
            <h3 className="text-white font-semibold mb-4">Custom Limits & Rates</h3>
            <div className="space-y-3">
              {[
                ['Custom Bot Limit', 'customBotLimit', `plan default: ${limits.bots}`],
                ['Custom Credit Limit', 'customCreditLimit', `plan default: ${fmtCredits(limits.credits)}`],
                ['Custom Storage MB', 'customStorageMBLimit', `plan default: ${limits.storageMB}`],
                ['Token Rate (£ / 1K credits)', 'tokenRatePer1KCredits', `default: £${overageRates.tokenRatePer1KCredits}`],
                ['Storage Rate (£ / GB)', 'storageRatePerGB', `default: £${overageRates.storageRatePerGB}`],
                ['Bot Rate (£ / extra bot)', 'botRatePerBot', `default: £${overageRates.botRatePerBot}`],
              ].map(([label, key, hint]) => (
                <div key={key}>
                  <label className="text-gray-500 text-xs block mb-1">{label} <span className="text-gray-700">({hint})</span></label>
                  <input type="number" value={limitsForm[key] ?? ''} onChange={e => setLimitsForm({ ...limitsForm, [key]: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder="Leave blank for plan default" className={inp} />
                </div>
              ))}
              <div>
                <label className="text-gray-500 text-xs block mb-1">Notes</label>
                <textarea maxLength={1000} value={limitsForm.notes ?? ''} onChange={e => setLimitsForm({ ...limitsForm, notes: e.target.value })} rows={2} className={inp + ' resize-none'} />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button onClick={() => setShowLimits(false)} className="text-gray-400 text-sm hover:text-white px-4 py-2">Cancel</button>
              <button onClick={() => saveLimits.mutate()} disabled={saveLimits.isPending}
                className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-5 py-2 rounded-lg disabled:opacity-50">
                {saveLimits.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual invoice item modal */}
      {showInvoiceItem && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111122] border border-white/10 rounded-2xl w-[400px] p-6">
            <h3 className="text-white font-semibold mb-4">Add Invoice Line Item</h3>
            <div className="space-y-3">
              <div>
                <label className="text-gray-500 text-xs block mb-1">Description</label>
                <input maxLength={200} value={invoiceDesc} onChange={e => setInvoiceDesc(e.target.value)} placeholder="e.g. Custom development work" className={inp} />
              </div>
              <div>
                <label className="text-gray-500 text-xs block mb-1">Amount (£)</label>
                <input type="number" value={invoiceAmt} onChange={e => setInvoiceAmt(e.target.value)} placeholder="e.g. 250" className={inp} />
              </div>
              <p className="text-gray-600 text-xs">This item will appear on the customer's next invoice automatically.</p>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button onClick={() => setShowInvoiceItem(false)} className="text-gray-400 text-sm hover:text-white px-4 py-2">Cancel</button>
              <button onClick={() => addItem.mutate()} disabled={!invoiceDesc || !invoiceAmt || addItem.isPending}
                className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-5 py-2 rounded-lg disabled:opacity-50">
                {addItem.isPending ? 'Adding...' : 'Add to invoice'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Enterprise page ───────────────────────────────────────────────────
export default function Enterprise() {
  const navigate = useNavigate();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const qc = useQueryClient();

  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['enterprise-customers'],
    queryFn: () => api.get('/enterprise/customers').then(r => r.data),
  });

  const assign = useMutation({
    mutationFn: () => api.post(`/enterprise/customers/${assignUserId}/assign`, { notes: assignNotes }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['enterprise-customers'] }); setShowAssignModal(false); setAssignUserId(''); setAssignNotes(''); },
    onError: (e: any) => alert(e.response?.data?.message || e.message),
  });

  const inp = 'w-full bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-sm outline-none';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white text-2xl font-bold">Enterprise</h1>
          <p className="text-gray-500 text-sm mt-1">Manage enterprise accounts, usage, overages and invoicing</p>
        </div>
        <button onClick={() => setShowAssignModal(true)} className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-4 py-2 rounded-lg transition-colors">
          <Plus size={14} /> Assign Enterprise Plan
        </button>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Customer list */}
        <div className="col-span-1">
          <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10">
              <p className="text-white text-sm font-semibold">Customers ({customers.length})</p>
            </div>
            {isLoading ? (
              <p className="px-4 py-6 text-gray-500 text-sm">Loading...</p>
            ) : customers.length === 0 ? (
              <p className="px-4 py-6 text-gray-500 text-sm">No enterprise customers yet</p>
            ) : customers.map((c: any) => (
              <button key={c._id} onClick={() => setSelectedUserId(c.user?._id)}
                className={`w-full flex items-center justify-between px-4 py-3 border-b border-white/5 text-left hover:bg-white/5 transition-colors ${selectedUserId === c.user?._id ? 'bg-indigo-600/10 border-l-2 border-l-indigo-500' : ''}`}>
                <div>
                  <p className="text-white text-sm">{c.user?.name || 'Unknown'}</p>
                  <p className="text-gray-500 text-xs">{c.user?.email}</p>
                </div>
                <ChevronRight size={14} className="text-gray-600" />
              </button>
            ))}
          </div>
        </div>

        {/* Detail panel */}
        <div className="col-span-2">
          {selectedUserId ? (
            <CustomerDetail userId={selectedUserId} />
          ) : (
            <div className="bg-[#111122] border border-white/10 rounded-xl flex items-center justify-center h-64">
              <div className="text-center">
                <Building2 size={28} className="text-gray-600 mx-auto mb-2" />
                <p className="text-gray-500 text-sm">Select a customer to view details</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Assign modal */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111122] border border-white/10 rounded-2xl w-[440px] p-6">
            <h3 className="text-white font-semibold mb-4">Assign Enterprise Plan</h3>
            <div className="space-y-3">
              <div>
                <label className="text-gray-500 text-xs block mb-1">User ID or Email</label>
                <input maxLength={30} value={assignUserId} onChange={e => setAssignUserId(e.target.value)} placeholder="MongoDB user ID" className={inp} />
                <p className="text-gray-600 text-xs mt-1">Find the user ID from the Users page.</p>
              </div>
              <div>
                <label className="text-gray-500 text-xs block mb-1">Internal Notes</label>
                <textarea maxLength={1000} value={assignNotes} onChange={e => setAssignNotes(e.target.value)} rows={2} placeholder="e.g. Signed contract on 15 Sep, 12-month deal" className={inp + ' resize-none'} />
              </div>
              <div className="bg-indigo-600/10 border border-indigo-500/20 rounded-xl p-3 text-xs text-indigo-300 space-y-1">
                <p className="font-medium">What this does:</p>
                <p>· Creates a Stripe subscription with £900/mo platform fee</p>
                <p>· Adds metered overage prices (tokens, storage, bots)</p>
                <p>· Requires the customer's card to be on file in Stripe</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button onClick={() => setShowAssignModal(false)} className="text-gray-400 text-sm hover:text-white px-4 py-2">Cancel</button>
              <button onClick={() => assign.mutate()} disabled={!assignUserId.trim() || assign.isPending}
                className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-5 py-2 rounded-lg disabled:opacity-50">
                {assign.isPending ? 'Assigning...' : 'Assign Plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
