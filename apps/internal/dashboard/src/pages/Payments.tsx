import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import api from '@/services/api';

const statusColor: Record<string, string> = {
  succeeded: 'bg-green-500/20 text-green-400',
  failed: 'bg-red-500/20 text-red-400',
  pending: 'bg-yellow-500/20 text-yellow-400',
  refunded: 'bg-gray-500/20 text-gray-400',
};

const REFUND_REASONS = [
  { value: 'requested_by_customer', label: 'Customer requested' },
  { value: 'duplicate', label: 'Duplicate charge' },
  { value: 'fraudulent', label: 'Fraudulent' },
];

export default function Payments() {
  const qc = useQueryClient();
  const [refunding, setRefunding] = useState<any>(null);
  const [refundType, setRefundType] = useState<'full' | 'partial'>('full');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('requested_by_customer');

  const { data, isLoading } = useQuery({
    queryKey: ['payments'],
    queryFn: () => api.get('/payments').then((r) => r.data),
  });

  const refund = useMutation({
    mutationFn: ({ id, amount, reason }: { id: string; amount?: number; reason: string }) =>
      api.post(`/payments/${id}/refund`, { amount, reason }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      setRefunding(null);
      setRefundType('full');
      setRefundAmount('');
    },
  });

  const handleRefund = () => {
    if (!refunding) return;
    const amount = refundType === 'partial' && refundAmount ? Math.round(Number(refundAmount) * 100) : undefined;
    refund.mutate({ id: refunding._id, amount, reason: refundReason });
  };

  return (
    <div>
      <h1 className="text-white text-2xl font-bold mb-6">Payments</h1>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">User</th>
              <th className="text-left px-5 py-3">Amount</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Description</th>
              <th className="text-left px-5 py-3">Date</th>
              <th className="text-left px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : data?.data?.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">No payments yet</td></tr>
            ) : (
              data?.data?.map((p: any) => (
                <tr key={p._id} className="border-b border-white/5">
                  <td className="px-5 py-3">
                    <p className="text-white text-sm">{p.user?.name}</p>
                    <p className="text-gray-500 text-xs">{p.user?.email}</p>
                  </td>
                  <td className={`px-5 py-3 text-sm font-medium ${p.amount < 0 ? 'text-red-400' : 'text-white'}`}>
                    {p.amount < 0 ? '-' : ''}£{(Math.abs(p.amount) / 100).toFixed(2)}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full ${statusColor[p.status] || ''}`}>{p.status}</span>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{p.description || '—'}</td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{new Date(p.createdAt).toLocaleString()}</td>
                  <td className="px-5 py-3">
                    {p.status === 'succeeded' && p.amount > 0 && p.stripe?.paymentIntentId && (
                      <button
                        onClick={() => setRefunding(p)}
                        className="text-red-400 hover:text-red-300 text-xs transition-colors"
                      >
                        Refund
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Refund Modal */}
      {refunding && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-[#111122] border border-white/10 rounded-2xl w-[420px] p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-white text-lg font-semibold">Issue Refund</h3>
              <button onClick={() => setRefunding(null)} className="text-gray-400 hover:text-white"><X size={18} /></button>
            </div>

            <div className="bg-white/5 rounded-xl px-4 py-3 mb-5">
              <div className="flex justify-between text-sm">
                <span className="text-gray-400">Customer</span>
                <span className="text-white">{refunding.user?.name}</span>
              </div>
              <div className="flex justify-between text-sm mt-1">
                <span className="text-gray-400">Original amount</span>
                <span className="text-white">£{(refunding.amount / 100).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm mt-1">
                <span className="text-gray-400">Date</span>
                <span className="text-white">{new Date(refunding.createdAt).toLocaleDateString()}</span>
              </div>
            </div>

            {/* Refund type */}
            <p className="text-white text-sm font-medium mb-3">Refund amount</p>
            <div className="flex gap-3 mb-4">
              <button
                onClick={() => setRefundType('full')}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${refundType === 'full' ? 'bg-indigo-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
              >
                Full — £{(refunding.amount / 100).toFixed(2)}
              </button>
              <button
                onClick={() => setRefundType('partial')}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors ${refundType === 'partial' ? 'bg-indigo-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white'}`}
              >
                Partial
              </button>
            </div>

            {refundType === 'partial' && (
              <div className="mb-4">
                <label className="text-gray-500 text-xs block mb-1.5">Amount (£)</label>
                <input
                  type="number"
                  step="0.01"
                  max={refunding.amount / 100}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#0a0a14] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none"
                />
              </div>
            )}

            {/* Reason */}
            <div className="mb-5">
              <label className="text-gray-500 text-xs block mb-1.5">Reason</label>
              <select
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full bg-[#0a0a14] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm outline-none"
              >
                {REFUND_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3">
              <button onClick={() => setRefunding(null)} className="px-4 py-2.5 text-sm text-gray-400 hover:text-white">Cancel</button>
              <button
                onClick={handleRefund}
                disabled={refund.isPending || (refundType === 'partial' && !refundAmount)}
                className="bg-red-500/10 text-red-400 hover:bg-red-500/20 px-5 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 transition-colors"
              >
                {refund.isPending ? 'Processing...' : 'Issue Refund'}
              </button>
            </div>

            {refund.isError && (
              <p className="text-red-400 text-xs mt-3 text-center">
                {(refund.error as any)?.response?.data?.message || 'Refund failed'}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
