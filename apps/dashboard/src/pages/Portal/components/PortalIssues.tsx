import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X, AlertCircle, Bot, FolderKanban } from 'lucide-react';
import { fetchAllClientIssues } from '../api';
import portalApi from '../api';

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-red-500/15 text-red-400 border-red-500/20',
  in_progress: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/20',
  resolved:    'bg-green-500/15 text-green-400 border-green-500/20',
};

const PRIORITY_COLORS: Record<string, string> = {
  low:    'bg-blue-500/15 text-blue-400 border-blue-500/20',
  medium: 'bg-orange-500/15 text-orange-400 border-orange-500/20',
  high:   'bg-red-500/15 text-red-400 border-red-500/20',
};

const inp = 'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none focus:border-accent transition-colors placeholder:text-dim';

interface Bot { _id: string; name: string; }
interface Props { portalToken: string; bots: Bot[]; projectName?: string; }

export default function PortalIssues({ portalToken, bots, projectName }: Props) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [botId, setBotId] = useState('');

  // Global issues across all client projects
  const { data: issues = [], isLoading } = useQuery({
    queryKey: ['client-issues-all'],
    queryFn: fetchAllClientIssues,
  });

  const raise = useMutation({
    mutationFn: () => portalApi.post(`/portal/${portalToken}/issues`, {
      title, description, priority,
      ...(botId ? { botId } : {}),
    }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['client-issues-all'] });
      setShowForm(false); setTitle(''); setDescription(''); setPriority('medium'); setBotId('');
    },
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-white font-semibold text-base">All Issues</h2>
          <p className="text-muted text-sm mt-0.5">Issues across all your projects</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 text-white text-sm font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          <Plus size={14} /> Raise Issue
        </button>
      </div>

      {isLoading ? (
        <div className="text-muted text-sm">Loading...</div>
      ) : issues.length === 0 ? (
        <div className="text-center py-16 border border-dashed border-border rounded-xl">
          <div className="w-12 h-12 rounded-full bg-card border border-border flex items-center justify-center mx-auto mb-3">
            <AlertCircle size={20} className="text-dim" />
          </div>
          <p className="text-white font-medium text-sm">No issues yet</p>
          <p className="text-muted text-sm mt-1">Use the button above to report something</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {issues.map((issue: any) => (
            <div key={issue._id} className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold">{issue.title}</p>
                  {issue.description && (
                    <p className="text-muted text-sm mt-1 leading-relaxed">{issue.description}</p>
                  )}

                  {/* Project + Bot links */}
                  <div className="flex items-center gap-3 mt-2.5 flex-wrap">
                    {issue.projectName && (
                      <span className="flex items-center gap-1 text-dim text-xs">
                        <FolderKanban size={11} /> {issue.projectName}
                      </span>
                    )}
                    {issue.botName && (
                      <span className="flex items-center gap-1 text-dim text-xs">
                        <Bot size={11} /> {issue.botName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full border capitalize font-medium ${STATUS_COLORS[issue.status]}`}>
                      {issue.status.replace('_', ' ')}
                    </span>
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full border capitalize font-medium ${PRIORITY_COLORS[issue.priority]}`}>
                      {issue.priority}
                    </span>
                    <span className="text-dim text-xs">{new Date(issue.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Raise issue modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-[460px] p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-white font-semibold text-base">Raise an Issue</h3>
                {projectName && <p className="text-muted text-xs mt-0.5">{projectName}</p>}
              </div>
              <button onClick={() => setShowForm(false)} className="text-muted hover:text-white transition-colors">
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              {/* Bot selector — only shown when project has multiple bots */}
              {bots.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-muted text-xs font-medium">Related Bot</label>
                  <select value={botId} onChange={e => setBotId(e.target.value)} className={inp}>
                    <option value="">— Not specific to a bot —</option>
                    {bots.map(b => (
                      <option key={b._id} value={b._id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-muted text-xs font-medium">Title *</label>
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Brief description of the issue"
                  className={inp}
                  autoFocus
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-muted text-xs font-medium">Description</label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={4}
                  placeholder="More details, steps to reproduce, expected vs actual behaviour..."
                  className={`${inp} resize-none`}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-muted text-xs font-medium">Priority</label>
                <select value={priority} onChange={e => setPriority(e.target.value)} className={inp}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 mt-1">
                <button onClick={() => setShowForm(false)} className="px-4 py-2.5 text-sm text-muted hover:text-white transition-colors">
                  Cancel
                </button>
                <button
                  onClick={() => raise.mutate()}
                  disabled={!title.trim() || raise.isPending}
                  className="bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] hover:opacity-90 disabled:opacity-40 text-white text-sm font-semibold px-6 py-2.5 rounded-xl transition-colors"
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
