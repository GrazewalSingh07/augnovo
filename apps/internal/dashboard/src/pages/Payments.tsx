import { useQuery } from '@tanstack/react-query';
import api from '@/services/api';

const statusColor: Record<string, string> = {
  succeeded: 'bg-green-500/20 text-green-400',
  failed: 'bg-red-500/20 text-red-400',
  pending: 'bg-yellow-500/20 text-yellow-400',
  refunded: 'bg-gray-500/20 text-gray-400',
};

// No refund actions by policy: payments are final. Refunds made directly in
// the Stripe dashboard still show up here via the charge.refunded webhook.
export default function Payments() {
  const { data, isLoading } = useQuery({
    queryKey: ['payments'],
    queryFn: () => api.get('/payments').then((r) => r.data),
  });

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
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : data?.data?.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-500">No payments yet</td></tr>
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
