import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, AlertCircle, Bot, FolderKanban, Loader2, CheckCircle2, Clock, CircleDot } from 'lucide-react';
import { fetchAllClientIssues } from '../api';
import portalApi from '../api';
import {
  SURFACE, Hairline, INPUT, LABEL, PageHeader, Pill, EmptyState, PortalModal,
  BTN_PRIMARY, BTN_GHOST, fmtDate,
} from './ui';

type Status = 'open' | 'in_progress' | 'resolved';
type Filter = 'all' | Status;

const STATUS_META: Record<Status, { label: string; tone: 'red' | 'yellow' | 'green'; rail: string; icon: any }> = {
  open:        { label: 'Open',        tone: 'red',    rail: 'bg-red-400',    icon: CircleDot },
  in_progress: { label: 'In progress', tone: 'yellow', rail: 'bg-yellow-400', icon: Clock },
  resolved:    { label: 'Resolved',    tone: 'green',  rail: 'bg-green-400',  icon: CheckCircle2 },
};

const PRIORITY_TONE: Record<string, 'blue' | 'orange' | 'red'> = {
  low: 'blue', medium: 'orange', high: 'red',
};

interface BotRef { _id: string; name: string; }
interface Props { portalToken: string; bots: BotRef[]; projectName?: string; }

export default function PortalIssues({ portalToken, bots, projectName }: Props) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [botId, setBotId] = useState('');

  // Global issues across all client projects
  const { data: issuesData, isLoading } = useQuery({
    queryKey: ['client-issues-all'],
    queryFn: fetchAllClientIssues,
    // The agency changes status from its dashboard; the client should see
    // it without reloading. Poll gently and refresh when the tab regains focus.
    staleTime: 0,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  // The endpoint returns a plain array; guard against an object body (error
  // payload, proxy page) so the filter/reduce below can't throw.
  const issues: any[] = Array.isArray(issuesData) ? issuesData : [];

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

  const counts = issues.reduce((acc: Record<string, number>, i: any) => {
    acc[i.status] = (acc[i.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const visible = filter === 'all' ? issues : issues.filter((i: any) => i.status === filter);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all',         label: 'All',         count: issues.length },
    { key: 'open',        label: 'Open',        count: counts.open || 0 },
    { key: 'in_progress', label: 'In progress', count: counts.in_progress || 0 },
    { key: 'resolved',    label: 'Resolved',    count: counts.resolved || 0 },
  ];

  const openForm = () => setShowForm(true);

  return (
    <div>
      <PageHeader
        title="Issues"
        subtitle="Report a problem or track the status of anything you've raised across your projects"
        action={(
          <button onClick={openForm} className={BTN_PRIMARY}>
            <Plus size={14} /> Raise an issue
          </button>
        )}
      />

      {/* Status filter */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar -mx-1 px-1 mb-5">
        {filters.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap border transition-all ${
                active
                  ? 'bg-white/[0.08] border-white/[0.14] text-white'
                  : 'border-transparent text-silver hover:text-white hover:bg-white/5'
              }`}
            >
              {f.label}
              <span className={`text-[11px] tabular-nums px-1.5 py-px rounded-full ${active ? 'bg-white/10 text-white' : 'bg-white/[0.05] text-steel'}`}>
                {f.count}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={`${SURFACE} h-24 animate-pulse`} />
          ))}
        </div>
      ) : issues.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          title="No issues yet"
          hint="Something not working as expected? Raise an issue and your provider will pick it up."
          action={<button onClick={openForm} className={BTN_PRIMARY}><Plus size={14} /> Raise an issue</button>}
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={STATUS_META[filter as Status]?.icon || AlertCircle}
          title={`No ${STATUS_META[filter as Status]?.label.toLowerCase() || ''} issues`}
          hint="Try a different status filter."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((issue: any) => {
            const meta = STATUS_META[issue.status as Status] || STATUS_META.open;
            const StatusIcon = meta.icon;
            return (
              <div key={issue._id} className={`${SURFACE} p-5 pl-6`}>
                <Hairline />
                <span aria-hidden className={`absolute left-0 top-4 bottom-4 w-[3px] rounded-r-full ${meta.rail}`} />

                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-[15px] font-semibold leading-snug">{issue.title}</p>
                    {issue.description && (
                      <p className="text-silver text-sm mt-1.5 leading-relaxed">{issue.description}</p>
                    )}
                  </div>
                  <Pill tone={meta.tone} className="shrink-0 gap-1.5">
                    <StatusIcon size={11} /> {meta.label}
                  </Pill>
                </div>

                <div className="flex items-center gap-x-4 gap-y-2 mt-4 pt-3.5 border-t border-white/[0.06] flex-wrap text-xs">
                  <Pill tone={PRIORITY_TONE[issue.priority] || 'blue'}>{issue.priority} priority</Pill>
                  {issue.projectName && (
                    <span className="inline-flex items-center gap-1.5 text-silver">
                      <FolderKanban size={12} className="text-steel" /> {issue.projectName}
                    </span>
                  )}
                  {issue.botName && (
                    <span className="inline-flex items-center gap-1.5 text-silver">
                      <Bot size={12} className="text-steel" /> {issue.botName}
                    </span>
                  )}
                  <span className="text-steel ml-auto tabular-nums">Raised {fmtDate(issue.createdAt)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Raise issue modal */}
      <PortalModal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Raise an issue"
        subtitle={projectName ? `${projectName} · your provider will be notified` : 'Your provider will be notified'}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => { e.preventDefault(); if (title.trim() && !raise.isPending) raise.mutate(); }}
        >
          {bots.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className={LABEL}>Related bot</label>
              <select value={botId} onChange={e => setBotId(e.target.value)} className={INPUT}>
                <option value="">Not specific to a bot</option>
                {bots.map(b => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className={LABEL}>Title <span className="text-accent-text normal-case tracking-normal">*</span></label>
            <input maxLength={150}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Brief description of the issue"
              className={INPUT}
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className={LABEL}>Description</label>
            <textarea maxLength={2000}
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={4}
              placeholder="More details, steps to reproduce, expected vs actual behaviour…"
              className={`${INPUT} resize-none`}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className={LABEL}>Priority</label>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as const).map((p) => {
                const active = priority === p;
                return (
                  <button
                    type="button"
                    key={p}
                    onClick={() => setPriority(p)}
                    className={`py-2.5 rounded-xl text-sm font-medium capitalize border transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574] border-transparent text-white shadow-[0_6px_20px_-8px_rgba(99,94,242,0.6)]'
                        : 'bg-input-bg border-input-border text-silver hover:text-white hover:border-[#7B6FFF]/40'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          {raise.isError && (
            <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              {(raise.error as any)?.response?.data?.message || "Couldn't raise the issue. Please try again."}
            </p>
          )}

          <div className="flex justify-end gap-2 mt-1">
            <button type="button" onClick={() => setShowForm(false)} className={BTN_GHOST}>Cancel</button>
            <button type="submit" disabled={!title.trim() || raise.isPending} className={`${BTN_PRIMARY} px-6`}>
              {raise.isPending && <Loader2 size={14} className="animate-spin" />}
              {raise.isPending ? 'Raising…' : 'Raise issue'}
            </button>
          </div>
        </form>
      </PortalModal>
    </div>
  );
}
