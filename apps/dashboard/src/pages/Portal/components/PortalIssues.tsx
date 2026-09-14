import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X, AlertCircle } from 'lucide-react';
import { fetchPortalIssues } from '../api';
import portalApi from '../api';

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-red-500/20 text-red-400',
  in_progress: 'bg-yellow-500/20 text-yellow-400',
  resolved:    'bg-green-500/20 text-green-400',
};

const PRIORITY_COLORS: Record<string, string> = {
  low:    'bg-blue-500/20 text-blue-400',
  medium: 'bg-orange-500/20 text-orange-400',
  high:   'bg-red-500/20 text-red-400',
};

interface Props { portalToken: string; }

export default function PortalIssues({ portalToken }: Props) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');

  const { data: issues = [], isLoading } = useQuery({
    queryKey: ['portal-issues', portalToken],
    queryFn: () => fetchPortalIssues(portalToken),
  });

  const raise = useMutation({
    mutationFn: () => portalApi.post(`/portal/${portalToken}/issues`, { title, description, priority }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-issues', portalToken] });
      setShowForm(false); setTitle(''); setDescription(''); setPriority('medium');
    },
  });

  const inp = 'w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-purple-500/50 placeholder:text-white/30 transition-colors';

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-white font-semibold">Issues</h2>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors">
          <Plus size={14} /> Raise Issue
        </button>
      </div>

      {isLoading ? (
        <div className="text-white/40 text-sm">Loading...</div>
      ) : issues.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-white/10 rounded-xl">
          <AlertCircle size={24} className="mx-auto text-white/20 mb-2" />
          <p className="text-white/40 text-sm">No issues raised yet</p>
          <p className="text-white/20 text-xs mt-1">Use the button above to report something</p>
        </div>
      ) : (
        <div className="space-y-3">
          {issues.map((issue: any) => (
            <div key={issue._id} className="bg-white/5 border border-white/10 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-medium">{issue.title}</p>
                  {issue.description && <p className="text-white/50 text-xs mt-1">{issue.description}</p>}
                  <div className="flex items-center gap-2 mt-2">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${STATUS_COLORS[issue.status]}`}>{issue.status.replace('_', ' ')}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${PRIORITY_COLORS[issue.priority]}`}>{issue.priority}</span>
                    <span className="text-white/30 text-xs">{new Date(issue.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-[#111122] border border-white/10 rounded-2xl w-full max-w-[440px] p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-white font-semibold">Raise an Issue</h3>
              <button onClick={() => setShowForm(false)} className="text-white/40 hover:text-white"><X size={16} /></button>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Title *</label>
                <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Brief description of the issue" className={inp} />
              </div>
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} rows={4} placeholder="More details, steps to reproduce, expected vs actual behaviour..." className={inp + ' resize-none'} />
              </div>
              <div>
                <label className="text-white/50 text-xs block mb-1.5">Priority</label>
                <select value={priority} onChange={e => setPriority(e.target.value)} className={inp}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="flex justify-end gap-3 mt-2">
                <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-white/50 hover:text-white transition-colors">Cancel</button>
                <button
                  onClick={() => raise.mutate()}
                  disabled={!title.trim() || raise.isPending}
                  className="bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-sm font-semibold px-6 py-2 rounded-xl transition-colors"
                >
                  {raise.isPending ? 'Raising...' : 'Raise Issue'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
