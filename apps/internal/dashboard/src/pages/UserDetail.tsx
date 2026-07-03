import { useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';

export default function UserDetail() {
  const { id } = useParams();
  const qc = useQueryClient();

  const { data: user, isLoading } = useQuery({
    queryKey: ['user', id],
    queryFn: () => api.get(`/users/${id}`).then((r) => r.data),
  });

  const deactivate = useMutation({
    mutationFn: () => api.post(`/users/${id}/deactivate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['user', id] }),
  });

  const reactivate = useMutation({
    mutationFn: () => api.post(`/users/${id}/reactivate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['user', id] }),
  });

  if (isLoading) return <div className="text-gray-500">Loading...</div>;
  if (!user) return <div className="text-gray-500">User not found</div>;

  const allActive = user.bots?.every((b: any) => b.isActive);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-white text-2xl font-bold">{user.name}</h1>
          <p className="text-gray-400 text-sm">{user.email}</p>
        </div>
        <button
          onClick={() => allActive ? deactivate.mutate() : reactivate.mutate()}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${allActive ? 'bg-red-600/20 text-red-400 hover:bg-red-600/30' : 'bg-green-600/20 text-green-400 hover:bg-green-600/30'}`}
        >
          {allActive ? 'Deactivate Account' : 'Reactivate Account'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Subscription */}
        <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
          <h2 className="text-white font-semibold mb-3">Subscription</h2>
          {user.subscription ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-gray-400">Plan</span><span className="text-white">{user.subscription.plan?.name}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Status</span><span className="text-green-400">{user.subscription.status}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Since</span><span className="text-white">{new Date(user.subscription.currentPeriodStart).toLocaleDateString()}</span></div>
            </div>
          ) : (
            <p className="text-gray-500 text-sm">No active subscription</p>
          )}
        </div>

        {/* Bots */}
        <div className="bg-[#111122] border border-white/10 rounded-xl p-5">
          <h2 className="text-white font-semibold mb-3">Bots ({user.bots?.length || 0})</h2>
          <div className="space-y-2">
            {user.bots?.map((bot: any) => (
              <div key={bot._id} className="flex items-center justify-between text-sm">
                <span className="text-white">{bot.name}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${bot.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                  {bot.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
            ))}
            {!user.bots?.length && <p className="text-gray-500 text-sm">No bots</p>}
          </div>
        </div>
      </div>

      {/* Account info */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5 mt-6">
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
