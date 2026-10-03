import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, XCircle, Clock, AlertTriangle, CreditCard } from 'lucide-react';
import api from '@/services/api';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

function fmtAmount(amount: number, currency = 'gbp') {
  const sym = currency?.toLowerCase() === 'gbp' ? '£' : currency?.toLowerCase() === 'usd' ? '$' : '£';
  return `${sym}${(amount / 100).toFixed(2)}`;
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; icon: React.ReactNode }> = {
    active:    { color: 'text-green-400 bg-green-500/10 border-green-500/20', icon: <CheckCircle size={11} /> },
    cancelled: { color: 'text-red-400 bg-red-500/10 border-red-500/20', icon: <XCircle size={11} /> },
    past_due:  { color: 'text-yellow-400 bg-yellow-500/10 border-yellow-500/20', icon: <AlertTriangle size={11} /> },
    trialing:  { color: 'text-blue-400 bg-blue-500/10 border-blue-500/20', icon: <Clock size={11} /> },
    succeeded: { color: 'text-green-400 bg-green-500/10 border-green-500/20', icon: <CheckCircle size={11} /> },
    failed:    { color: 'text-red-400 bg-red-500/10 border-red-500/20', icon: <XCircle size={11} /> },
    refunded:  { color: 'text-gray-400 bg-gray-500/10 border-gray-500/20', icon: <CreditCard size={11} /> },
  };
  const s = map[status] || { color: 'text-gray-400 bg-gray-500/10 border-gray-500/20', icon: null };
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-medium ${s.color}`}>
      {s.icon}{status}
    </span>
  );
}

export default function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [cancelReasonEdit, setCancelReasonEdit] = useState<{ subId: string; value: string } | null>(null);

  const { data: user, isLoading } = useQuery({
    queryKey: ['user', id],
    queryFn: () => api.get(`/users/${id}`).then((r) => r.data),
  });

  const { data: plans } = useQuery({
    queryKey: ['plans'],
    queryFn: () => api.get('/plans').then((r) => r.data),
  });

  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignInterval, setAssignInterval] = useState<'monthly' | 'yearly'>('monthly');

  const assignPlan = useMutation({
    mutationFn: () => api.post('/subscriptions', { userId: id, planId: assignPlanId, interval: assignInterval }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['user', id] });
      setAssignPlanId('');
    },
  });

  const selectedPlan = plans?.find((p: any) => p._id === assignPlanId);

  const deactivate = useMutation({
    mutationFn: () => api.post(`/users/${id}/deactivate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['user', id] }),
  });

  const reactivate = useMutation({
    mutationFn: () => api.post(`/users/${id}/reactivate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['user', id] }),
  });

  const saveCancelReason = useMutation({
    mutationFn: ({ subId, reason }: { subId: string; reason: string }) =>
      api.patch(`/users/${id}/subscriptions/${subId}/cancel-reason`, { reason }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['user', id] }); setCancelReasonEdit(null); },
  });

  if (isLoading) return <div className="text-gray-500">Loading...</div>;
  if (!user) return <div className="text-gray-500">User not found</div>;

  const allActive = user.bots?.every((b: any) => b.isActive);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-white text-2xl font-bold">{user.name}{user.deletedAt && <span className="ml-2 align-middle text-[10px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-medium">Account deleted {new Date(user.deletedAt).toLocaleDateString()}</span>}{!user.deletedAt && user.deactivatedAt && <span className="ml-2 align-middle text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 font-medium">Deactivated {new Date(user.deactivatedAt).toLocaleDateString()}</span>}</h1>
          <p className="text-gray-400 text-sm">{user.email}</p>
        </div>
        <button
          onClick={() => allActive ? deactivate.mutate() : reactivate.mutate()}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${allActive ? 'bg-red-600/20 text-red-400 hover:bg-red-600/30' : 'bg-green-600/20 text-green-400 hover:bg-green-600/30'}`}
        >
          {allActive ? 'Deactivate Account' : 'Reactivate Account'}
        </button>
      </div>

      {/* Token Usage */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
        <h2 className="text-white font-semibold mb-3">Token Usage This Month</h2>
        <div className="grid grid-cols-4 gap-4 mb-4">
          <div><p className="text-gray-500 text-xs mb-1">Total Tokens</p><p className="text-orange-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.total || 0)}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Input</p><p className="text-sky-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.input || 0)}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Output</p><p className="text-pink-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.output || 0)}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Requests</p><p className="text-white text-xl font-bold">{user.tokenUsage?.month?.requests || 0}</p></div>
        </div>
        {/* Lifetime — survives account deletion (revenue reporting) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 pt-4 border-t border-white/5">
          <div><p className="text-gray-500 text-xs mb-1">Lifetime credits</p><p className="text-orange-400 text-xl font-bold font-mono">{(user.lifetime?.credits || 0).toLocaleString()}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Lifetime tokens</p><p className="text-white text-xl font-bold font-mono">{fmtTokens(user.lifetime?.tokens || 0)}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Lifetime requests</p><p className="text-white text-xl font-bold">{user.lifetime?.requests || 0}</p></div>
          <div><p className="text-gray-500 text-xs mb-1">Paid (all time)</p><p className="text-green-400 text-xl font-bold">£{(user.lifetime?.paidGBP || 0).toFixed(2)} <span className="text-gray-500 text-xs font-normal">· {user.lifetime?.payments || 0} payments</span></p></div>
        </div>
        {user.tokenUsage?.perBot?.length > 0 && (
          <div className="border-t border-white/10 pt-3 space-y-1.5">
            <p className="text-gray-500 text-xs mb-2">By bot</p>
            {user.tokenUsage.perBot.map((b: any, i: number) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <span className="text-gray-400 text-xs">{b.botName || String(b._id || '').slice(-8)}</span>
                <div className="flex items-center gap-3">
                  <span className="text-gray-500 text-xs">{b.requests} req</span>
                  <span className="text-orange-400 text-xs font-mono">{fmtTokens(b.total)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Active Subscription */}
        <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
          <h2 className="text-white font-semibold mb-3">Active Subscription</h2>
          {user.subscription ? (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between"><span className="text-gray-400">Plan</span><span className="text-white font-medium">{user.subscription.plan?.name}</span></div>
              <div className="flex justify-between items-center"><span className="text-gray-400">Status</span><StatusBadge status={user.subscription.cancelAtPeriodEnd ? 'cancelling' : user.subscription.status} /></div>
              <div className="flex justify-between"><span className="text-gray-400">Interval</span><span className="text-white capitalize">{user.subscription.interval}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Period start</span><span className="text-white">{user.subscription.currentPeriodStart ? new Date(user.subscription.currentPeriodStart).toLocaleDateString() : '—'}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Renews</span><span className="text-white">{user.subscription.currentPeriodEnd ? new Date(user.subscription.currentPeriodEnd).toLocaleDateString() : '—'}</span></div>
              {user.subscription.plan?.limits?.creditsPerMonth && (
                <div className="flex justify-between"><span className="text-gray-400">Credits/mo</span><span className="text-white">{user.subscription.plan.limits.creditsPerMonth.toLocaleString()}</span></div>
              )}
              {user.subscription.cancelAtPeriodEnd && (
                <div className="mt-2 bg-yellow-500/10 border border-yellow-500/20 rounded-lg px-3 py-2 text-yellow-400 text-xs">
                  Cancels at end of period — {user.subscription.currentPeriodEnd ? new Date(user.subscription.currentPeriodEnd).toLocaleDateString() : 'unknown date'}
                </div>
              )}
            </div>
          ) : (
            <p className="text-gray-500 text-sm">No active subscription</p>
          )}

          {/* Assign a plan — enterprise plans create a Stripe invoice-billed
              subscription (platform fee + metered usage); others are comp/manual */}
          <div className="border-t border-white/10 mt-4 pt-4">
            <p className="text-gray-500 text-xs mb-2">Assign plan</p>
            <div className="flex items-center gap-2">
              <select
                value={assignPlanId}
                onChange={(e) => setAssignPlanId(e.target.value)}
                className="flex-1 bg-[#0a0a14] border border-white/10 rounded-lg px-3 py-2 text-white text-xs outline-none"
              >
                <option value="">Select a plan…</option>
                {plans?.filter((p: any) => p.isActive).map((p: any) => (
                  <option key={p._id} value={p._id}>
                    {p.name}{p.isEnterprise ? ` — £${p.price}/mo + £${p.tokenRate ?? 0}/1M tokens` : p.isFree ? ' — Free' : ` — £${p.price}/mo`}
                  </option>
                ))}
              </select>
              <select
                value={selectedPlan?.isEnterprise ? 'monthly' : assignInterval}
                onChange={(e) => setAssignInterval(e.target.value as 'monthly' | 'yearly')}
                disabled={selectedPlan?.isEnterprise}
                className="bg-[#0a0a14] border border-white/10 rounded-lg px-2 py-2 text-white text-xs outline-none disabled:opacity-50"
              >
                <option value="monthly">Monthly</option>
                {!selectedPlan?.isEnterprise && <option value="yearly">Yearly</option>}
              </select>
              <button
                onClick={() => assignPlan.mutate()}
                disabled={!assignPlanId || assignPlan.isPending}
                className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium px-3 py-2 rounded-lg disabled:opacity-40 transition-colors"
              >
                {assignPlan.isPending ? 'Assigning…' : 'Assign'}
              </button>
            </div>
            {selectedPlan?.isEnterprise && (
              <p className="text-indigo-300/80 text-xs mt-2">
                Enterprise: Stripe emails a £{selectedPlan.price} platform-fee invoice each cycle (due in 7 days). The fee includes {((selectedPlan.limits?.creditsPerMonth || 0) / 1000).toLocaleString()}K credits/mo; only usage above that is added at £{selectedPlan.tokenRate ?? 0}/1M. Replaces any current subscription.
              </p>
            )}
            {selectedPlan && !selectedPlan.isEnterprise && (
              <p className="text-gray-500 text-xs mt-2">
                Manual assignment — no Stripe billing, valid {assignInterval === 'yearly' ? '365' : '30'} days, does not auto-renew. Replaces any current subscription.
              </p>
            )}
            {assignPlan.isError && (
              <p className="text-red-400 text-xs mt-2">
                {(assignPlan.error as any)?.response?.data?.message || 'Failed to assign plan'}
              </p>
            )}
            {assignPlan.isSuccess && !assignPlanId && (
              <p className="text-green-400 text-xs mt-2">Plan assigned.</p>
            )}
          </div>
        </div>

        {/* Bots */}
        <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
          <h2 className="text-white font-semibold mb-3">Bots ({user.bots?.length || 0})</h2>
          <div className="space-y-2">
            {user.bots?.map((bot: any) => (
              <button
                key={bot._id}
                onClick={() => navigate(`/users/${id}/bots/${bot._id}`)}
                className="w-full flex items-center justify-between text-sm px-3 py-2.5 rounded-lg hover:bg-white/5 transition-colors text-left group"
              >
                <div>
                  <p className="text-white text-sm group-hover:text-indigo-300 transition-colors">{bot.name || '—'}</p>
                  <p className="text-gray-600 text-xs font-mono">{String(bot._id).slice(-8)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {bot.deploymentMode === 'pwa' && <span className="text-xs text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded">PWA</span>}
                  <span className={`text-xs px-2 py-0.5 rounded-full ${bot.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                    {bot.isActive ? 'Active' : 'Inactive'}
                  </span>
                  <span className="text-gray-600 group-hover:text-white text-xs">→</span>
                </div>
              </button>
            ))}
            {!user.bots?.length && <p className="text-gray-500 text-sm">No bots</p>}
          </div>
        </div>
      </div>

      {/* Payment History */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
        <h2 className="text-white font-semibold mb-4">Payment History</h2>
        {user.payments?.length > 0 ? (
          <div className="space-y-0 divide-y divide-white/5">
            {user.payments.map((p: any) => (
              <div key={p._id} className="flex items-center justify-between py-3 text-sm">
                <div className="flex-1">
                  <p className="text-white">{p.description || 'Payment'}</p>
                  <p className="text-gray-500 text-xs">{new Date(p.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-white font-mono font-medium">{fmtAmount(p.amount, p.currency)}</span>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-gray-500 text-sm">No payments recorded</p>
        )}
      </div>

      {/* Subscription History */}
      {user.subscriptions?.length > 1 && (
        <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
          <h2 className="text-white font-semibold mb-4">Subscription History</h2>
          <div className="space-y-0 divide-y divide-white/5">
            {user.subscriptions.map((sub: any) => (
              <div key={sub._id} className="py-3">
                <div className="flex items-center justify-between text-sm mb-1">
                  <div className="flex items-center gap-2">
                    <span className="text-white font-medium">{sub.plan?.name || 'Unknown plan'}</span>
                    <StatusBadge status={sub.status} />
                  </div>
                  <span className="text-gray-500 text-xs">{new Date(sub.createdAt).toLocaleDateString()}</span>
                </div>
                {sub.cancelledAt && (
                  <p className="text-gray-500 text-xs">Cancelled: {new Date(sub.cancelledAt).toLocaleDateString()}</p>
                )}
                {/* Cancellation reason */}
                {sub.status === 'cancelled' && (
                  <div className="mt-1.5">
                    {cancelReasonEdit?.subId === sub._id && cancelReasonEdit ? (
                      <div className="flex items-center gap-2 mt-1">
                        <input maxLength={200}
                          value={cancelReasonEdit.value}
                          onChange={e => setCancelReasonEdit(prev => prev ? { ...prev, value: e.target.value } : null)}
                          placeholder="Enter cancellation reason..."
                          className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-white text-xs outline-none focus:border-indigo-500"
                        />
                        <button
                          onClick={() => cancelReasonEdit && saveCancelReason.mutate({ subId: sub._id, reason: cancelReasonEdit.value })}
                          className="text-xs text-indigo-400 hover:text-white px-2 py-1 rounded bg-indigo-500/10"
                        >Save</button>
                        <button onClick={() => setCancelReasonEdit(null)} className="text-xs text-gray-500 hover:text-white">Cancel</button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        {sub.cancelReason ? (
                          <span className="text-xs text-red-400/80 bg-red-500/10 border border-red-500/20 rounded px-2 py-0.5">
                            Reason: {sub.cancelReason}
                          </span>
                        ) : (
                          <span className="text-gray-600 text-xs">No cancellation reason</span>
                        )}
                        <button
                          onClick={() => setCancelReasonEdit({ subId: sub._id, value: sub.cancelReason || '' })}
                          className="text-xs text-gray-500 hover:text-indigo-400"
                        >{sub.cancelReason ? 'Edit' : '+ Add reason'}</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Account Info */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
        <h2 className="text-white font-semibold mb-3">Account Info</h2>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div><span className="text-gray-400 block mb-1">User ID</span><span className="text-white font-mono text-xs">{user._id}</span></div>
          <div><span className="text-gray-400 block mb-1">Created</span><span className="text-white">{new Date(user.createdAt).toLocaleString()}</span></div>
          <div><span className="text-gray-400 block mb-1">Updated</span><span className="text-white">{new Date(user.updatedAt).toLocaleString()}</span></div>
        </div>
      </div>
    </div>
  );
}
