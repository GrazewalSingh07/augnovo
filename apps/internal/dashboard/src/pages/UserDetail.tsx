import { useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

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

      {/* Token Usage This Month */}
      <div className="bg-[#111122] border border-white/10 rounded-xl p-5 mb-6">
        <h2 className="text-white font-semibold mb-3">Token Usage This Month</h2>
        <div className="grid grid-cols-4 gap-4 mb-4">
          <div>
            <p className="text-gray-500 text-xs mb-1">Total Tokens</p>
            <p className="text-orange-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.total || 0)}</p>
          </div>
          <div>
            <p className="text-gray-500 text-xs mb-1">Input</p>
            <p className="text-sky-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.input || 0)}</p>
          </div>
          <div>
            <p className="text-gray-500 text-xs mb-1">Output</p>
            <p className="text-pink-400 text-xl font-bold font-mono">{fmtTokens(user.tokenUsage?.month?.output || 0)}</p>
          </div>
          <div>
            <p className="text-gray-500 text-xs mb-1">Requests</p>
            <p className="text-white text-xl font-bold">{user.tokenUsage?.month?.requests || 0}</p>
          </div>
        </div>
        {user.tokenUsage?.perBot?.length > 0 && (
          <div className="border-t border-white/10 pt-3">
            <p className="text-gray-500 text-xs mb-2">By bot</p>
            <div className="space-y-1.5">
              {user.tokenUsage.perBot.map((b: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="text-gray-400 font-mono text-xs">{b.botId ? String(b.botId).slice(-8) : 'unknown'}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-gray-500 text-xs">{b.requests} req</span>
                    <span className="text-orange-400 text-xs font-mono">{fmtTokens(b.total)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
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
              {user.subscription.plan?.limits?.tokensPerMonth && (
                <div className="flex justify-between"><span className="text-gray-400">Token Limit</span><span className="text-white">{fmtTokens(user.subscription.plan.limits.tokensPerMonth)}/mo</span></div>
              )}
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
                <span className="text-gray-400 font-mono text-xs">{String(bot._id).slice(-8)}</span>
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
