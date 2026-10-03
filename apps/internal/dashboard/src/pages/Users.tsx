import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Search, CheckCircle } from 'lucide-react';
import api from '@/services/api';

const PLAN_TABS = [
  { label: 'All', value: '' },
  { label: 'Free', value: 'free' },
  { label: 'Starter', value: 'starter' },
  { label: 'Pro', value: 'pro' },
  { label: 'Business', value: 'business' },
  { label: 'Deactivated', value: 'deactivated' },
  { label: 'Deleted', value: 'deleted' },
];
const STATUS_FILTERS = new Set(['deleted', 'deactivated']);

const PLAN_COLORS: Record<string, string> = {
  free: 'bg-gray-500/20 text-gray-400',
  starter: 'bg-blue-500/20 text-blue-400',
  pro: 'bg-indigo-500/20 text-indigo-400',
  business: 'bg-purple-500/20 text-purple-400',
  test: 'bg-yellow-500/20 text-yellow-400',
};

export default function Users() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [planFilter, setPlanFilter] = useState('');
  const nav = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['users', search, page, planFilter],
    queryFn: () => api.get('/users', { params: { search, page, plan: planFilter && !STATUS_FILTERS.has(planFilter) ? planFilter : undefined, status: STATUS_FILTERS.has(planFilter) ? planFilter : undefined } }).then((r) => r.data),
  });

  const handlePlanTab = (val: string) => {
    setPlanFilter(val);
    setPage(1);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-white text-2xl font-bold">Users</h1>
        <div className="flex items-center gap-2 bg-[#111122] border border-white/10 rounded-lg px-3 py-2">
          <Search size={14} className="text-gray-500" />
          <input maxLength={200}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search users..."
            className="bg-transparent text-white text-sm outline-none w-48"
          />
        </div>
      </div>

      {/* Plan filter tabs */}
      <div className="flex items-center gap-1 mb-4 bg-[#0d0d1a] border border-white/10 rounded-xl p-1 w-fit">
        {PLAN_TABS.map(tab => (
          <button
            key={tab.value}
            onClick={() => handlePlanTab(tab.value)}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              planFilter === tab.value
                ? 'bg-indigo-600 text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Name</th>
              <th className="text-left px-5 py-3">Email</th>
              <th className="text-left px-5 py-3">Plan</th>
              <th className="text-left px-5 py-3">Bots</th>
              <th className="text-left px-5 py-3">Joined</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : data?.data?.length === 0 ? (
              <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-500">No users found</td></tr>
            ) : (
              data?.data?.map((user: any) => {
                const planSlug = user.subscription?.plan?.slug || 'free';
                const planName = user.subscription?.plan?.name || 'Free';
                const isPaid = !!user.subscription;
                return (
                  <tr
                    key={user._id}
                    onClick={() => nav(`/users/${user._id}`)}
                    className="border-b border-white/5 hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3 text-white text-sm font-medium">
                      <span className={user.deletedAt ? 'text-gray-500 line-through' : ''}>{user.name}</span>
                      {user.deletedAt && <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 font-medium">Deleted {new Date(user.deletedAt).toLocaleDateString()}</span>}
                      {!user.deletedAt && user.deactivatedAt && <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 font-medium">Deactivated {new Date(user.deactivatedAt).toLocaleDateString()}</span>}
                    </td>
                    <td className="px-5 py-3 text-gray-400 text-sm">{user.email}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        {isPaid && <CheckCircle size={13} className="text-green-400 shrink-0" />}
                        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${PLAN_COLORS[planSlug] || 'bg-gray-500/20 text-gray-400'}`}>
                          {planName}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-gray-400 text-sm">{user.botCount}</td>
                    <td className="px-5 py-3 text-gray-500 text-sm">{new Date(user.createdAt).toLocaleDateString()}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          {Array.from({ length: data.pages }, (_, i) => (
            <button
              key={i}
              onClick={() => setPage(i + 1)}
              className={`w-8 h-8 rounded text-sm ${page === i + 1 ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:text-white'}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
