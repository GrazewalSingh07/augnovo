import { useQuery } from '@tanstack/react-query';
import { Users, Bot, CreditCard, MessageSquare, DollarSign, TrendingUp, Zap, Activity } from 'lucide-react';
import api from '@/services/api';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000000) return (n / 1000000000).toFixed(1) + 'B';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

export default function Overview() {
  const { data, isLoading } = useQuery({
    queryKey: ['overview'],
    queryFn: () => api.get('/overview').then((r) => r.data),
  });

  if (isLoading) return <div className="text-gray-500">Loading...</div>;

  const stats = [
    { label: 'Total Users', value: data.totalUsers, icon: Users, color: 'text-blue-400' },
    { label: 'Active Bots', value: `${data.activeBots} / ${data.totalBots}`, icon: Bot, color: 'text-green-400' },
    { label: 'Active Subscriptions', value: data.activeSubscriptions, icon: CreditCard, color: 'text-purple-400' },
    { label: 'Messages This Month', value: data.messagesThisMonth.toLocaleString(), icon: MessageSquare, color: 'text-cyan-400' },
    { label: 'Monthly Revenue', value: `£${(data.monthlyRevenue / 100).toFixed(2)}`, icon: DollarSign, color: 'text-yellow-400' },
    { label: 'Total Revenue', value: `£${(data.totalRevenue / 100).toFixed(2)}`, icon: TrendingUp, color: 'text-emerald-400' },
  ];

  const tokenStats = [
    { label: 'Tokens Used (Month)', value: fmtTokens(data.tokens?.total), icon: Zap, color: 'text-orange-400' },
    { label: 'Input Tokens', value: fmtTokens(data.tokens?.input), icon: Activity, color: 'text-sky-400' },
    { label: 'Output Tokens', value: fmtTokens(data.tokens?.output), icon: Activity, color: 'text-pink-400' },
    { label: 'Total Requests', value: data.tokens?.requests?.toLocaleString() || '0', icon: MessageSquare, color: 'text-violet-400' },
  ];

  return (
    <div>
      <h1 className="text-white text-2xl font-bold mb-6">Overview</h1>

      <div className="grid grid-cols-3 gap-4 mb-8">
        {stats.map((s) => (
          <div key={s.label} className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <s.icon size={18} className={s.color} />
              <span className="text-gray-400 text-xs uppercase tracking-wider">{s.label}</span>
            </div>
            <p className="text-white text-2xl font-bold">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Token Usage */}
      <h2 className="text-white text-lg font-semibold mb-4">Token Usage This Month</h2>
      <div className="grid grid-cols-4 gap-4 mb-8">
        {tokenStats.map((s) => (
          <div key={s.label} className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <div className="flex items-center gap-3 mb-2">
              <s.icon size={18} className={s.color} />
              <span className="text-gray-400 text-xs uppercase tracking-wider">{s.label}</span>
            </div>
            <p className="text-white text-2xl font-bold">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Top token users */}
      {data.topTokenUsers?.length > 0 && (
        <>
          <h2 className="text-white text-lg font-semibold mb-4">Top Token Users</h2>
          <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden mb-8">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
                  <th className="text-left px-5 py-3">User</th>
                  <th className="text-left px-5 py-3">Tokens Used</th>
                  <th className="text-left px-5 py-3">Requests</th>
                </tr>
              </thead>
              <tbody>
                {data.topTokenUsers.map((u: any, i: number) => (
                  <tr key={i} className="border-b border-white/5">
                    <td className="px-5 py-3">
                      <p className="text-white text-sm">{u.name || 'Unknown'}</p>
                      <p className="text-gray-500 text-xs">{u.email || ''}</p>
                    </td>
                    <td className="px-5 py-3 text-orange-400 text-sm font-mono">{fmtTokens(u.total)}</td>
                    <td className="px-5 py-3 text-gray-400 text-sm">{u.requests}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Plans breakdown */}
      <h2 className="text-white text-lg font-semibold mb-4">Plans</h2>
      <div className="grid grid-cols-4 gap-4">
        {data.plans?.map((plan: any) => (
          <div key={plan._id} className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <p className="text-white font-semibold mb-1">{plan.name}</p>
            <p className="text-gray-400 text-sm mb-3">{plan.isFree ? 'Free' : `£${plan.price}/mo`}</p>
            <p className="text-indigo-400 text-2xl font-bold">{plan.subscriberCount}</p>
            <p className="text-gray-500 text-xs">subscribers</p>
          </div>
        ))}
      </div>
    </div>
  );
}
