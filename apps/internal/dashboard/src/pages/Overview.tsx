import { useQuery } from '@tanstack/react-query';
import { Users, Bot, CreditCard, MessageSquare, DollarSign, TrendingUp } from 'lucide-react';
import api from '@/services/api';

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
    { label: 'Monthly Revenue', value: `$${(data.monthlyRevenue / 100).toFixed(2)}`, icon: DollarSign, color: 'text-yellow-400' },
    { label: 'Total Revenue', value: `$${(data.totalRevenue / 100).toFixed(2)}`, icon: TrendingUp, color: 'text-emerald-400' },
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

      {/* Plans breakdown */}
      <h2 className="text-white text-lg font-semibold mb-4">Plans</h2>
      <div className="grid grid-cols-4 gap-4">
        {data.plans?.map((plan: any) => (
          <div key={plan._id} className="bg-[#111122] border border-white/10 rounded-xl p-5">
            <p className="text-white font-semibold mb-1">{plan.name}</p>
            <p className="text-gray-400 text-sm mb-3">{plan.isFree ? 'Free' : `$${plan.price}/mo`}</p>
            <p className="text-indigo-400 text-2xl font-bold">{plan.subscriberCount}</p>
            <p className="text-gray-500 text-xs">subscribers</p>
          </div>
        ))}
      </div>
    </div>
  );
}
