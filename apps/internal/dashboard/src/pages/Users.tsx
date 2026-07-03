import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import api from '@/services/api';

export default function Users() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const nav = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['users', search, page],
    queryFn: () => api.get('/users', { params: { search, page } }).then((r) => r.data),
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-white text-2xl font-bold">Users</h1>
        <div className="flex items-center gap-2 bg-[#111122] border border-white/10 rounded-lg px-3 py-2">
          <Search size={14} className="text-gray-500" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search users..."
            className="bg-transparent text-white text-sm outline-none w-48"
          />
        </div>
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
              data?.data?.map((user: any) => (
                <tr
                  key={user._id}
                  onClick={() => nav(`/users/${user._id}`)}
                  className="border-b border-white/5 hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <td className="px-5 py-3 text-white text-sm">{user.name}</td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{user.email}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full ${user.subscription ? 'bg-indigo-500/20 text-indigo-400' : 'bg-gray-500/20 text-gray-400'}`}>
                      {user.subscription?.plan?.name || 'No plan'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{user.botCount}</td>
                  <td className="px-5 py-3 text-gray-500 text-sm">{new Date(user.createdAt).toLocaleDateString()}</td>
                </tr>
              ))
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
