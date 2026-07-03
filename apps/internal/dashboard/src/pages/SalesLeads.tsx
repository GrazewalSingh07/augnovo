import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-blue-500/20 text-blue-400',
  contacted: 'bg-yellow-500/20 text-yellow-400',
  qualified: 'bg-green-500/20 text-green-400',
  closed: 'bg-gray-500/20 text-gray-400',
};

export default function SalesLeads() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['sales-leads'],
    queryFn: () => api.get('/sales-leads').then((r) => r.data),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.put(`/sales-leads/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales-leads'] }),
  });

  return (
    <div>
      <h1 className="text-white text-2xl font-bold mb-6">Sales Leads</h1>

      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
              <th className="text-left px-5 py-3">Name</th>
              <th className="text-left px-5 py-3">Company</th>
              <th className="text-left px-5 py-3">Contact</th>
              <th className="text-left px-5 py-3">Message</th>
              <th className="text-left px-5 py-3">Status</th>
              <th className="text-left px-5 py-3">Date</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : data?.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-gray-500">No sales leads yet</td></tr>
            ) : (
              data?.map((lead: any) => (
                <tr key={lead._id} className="border-b border-white/5">
                  <td className="px-5 py-3">
                    <p className="text-white text-sm">{lead.name}</p>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{lead.company || '—'}</td>
                  <td className="px-5 py-3">
                    <p className="text-gray-400 text-sm">{lead.email}</p>
                    {lead.phone && <p className="text-gray-500 text-xs">{lead.phone}</p>}
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-sm max-w-[200px] truncate">{lead.message || '—'}</td>
                  <td className="px-5 py-3">
                    <select
                      value={lead.status}
                      onChange={(e) => updateStatus.mutate({ id: lead._id, status: e.target.value })}
                      className={`text-xs px-2 py-1 rounded-full border-0 outline-none cursor-pointer ${STATUS_COLORS[lead.status] || ''}`}
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="qualified">Qualified</option>
                      <option value="closed">Closed</option>
                    </select>
                  </td>
                  <td className="px-5 py-3 text-gray-500 text-sm">{new Date(lead.createdAt).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
