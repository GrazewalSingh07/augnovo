import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';

export default function Subscriptions() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => api.get('/subscriptions').then((r) => r.data),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/subscriptions/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscriptions'] }),
  });

  const statusColor: Record<string, string> = {
    active: 'bg-green-500/20 text-green-400',
    cancelled: 'bg-red-500/20 text-red-400',
    past_due: 'bg-yellow-500/20 text-yellow-400',
    trialing: 'bg-blue-500/20 text-blue-400',
    expired: 'bg-gray-500/20 text-gray-400',
  };

  return (
    <div>
      <h1 className="text-white text-2xl font-bold mb-6">Subscriptions</h1>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">User</th>
              <th className="text-left px-5 py-3">Plan</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Started</th>
              <th className="text-left px-5 py-3">Expires</th>
              <th className="text-left px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : data?.data?.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">No subscriptions</td></tr>
            ) : (
              data?.data?.map((sub: any) => (
                <tr key={sub._id} className="border-b border-white/5">
                  <td className="px-5 py-3">
                    <p className="text-white text-sm">{sub.user?.name}</p>
                    <p className="text-gray-500 text-xs">{sub.user?.email}</p>
                  </td>
                  <td className="px-5 py-3 text-white text-sm">{sub.plan?.name || '—'}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full ${statusColor[sub.status] || ''}`}>{sub.status}</span>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{sub.currentPeriodStart ? new Date(sub.currentPeriodStart).toLocaleDateString() : '—'}</td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : '—'}</td>
                  <td className="px-5 py-3">
                    {sub.status === 'active' && (
                      <button
                        onClick={() => { if (confirm('Cancel this subscription?')) cancel.mutate(sub._id); }}
                        className="text-red-400 text-xs hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
