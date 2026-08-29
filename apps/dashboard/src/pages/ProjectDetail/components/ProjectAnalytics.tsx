import { useState } from 'react';
import { Zap, MessageSquare, DollarSign, Users } from 'lucide-react';
import { useProjectAnalyticsOverview } from '@/hooks/queries';
import { fmtCredits, fmtCost } from '@/utils/formatters';
import { RANGE_OPTIONS } from '@/constants/analytics';

export default function ProjectAnalytics({ projectId }: { projectId: string }) {
  const [days, setDays] = useState(30);

  const { data: overview } = useProjectAnalyticsOverview(projectId, days);

  if (!overview) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-bold">Analytics</h2>
          <div className="w-8 h-0.5 bg-accent rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          {RANGE_OPTIONS.map(opt => (
            <button
              key={opt.days}
              onClick={() => setDays(opt.days)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                days === opt.days
                  ? 'bg-accent text-white'
                  : 'bg-card border border-border text-muted hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-muted text-xs font-medium">Sessions</span>
            <Users size={14} className="text-purple-400" />
          </div>
          <p className="text-white text-xl font-bold">{overview.totals.sessions}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-muted text-xs font-medium">Credits</span>
            <Zap size={14} className="text-orange-400" />
          </div>
          <p className="text-white text-xl font-bold">{fmtCredits(overview.totals.tokens)}</p>
          <p className="text-muted text-xs mt-1">{overview.totals.requests} requests</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-muted text-xs font-medium">Est. Cost</span>
            <DollarSign size={14} className="text-emerald-400" />
          </div>
          <p className="text-white text-xl font-bold">{fmtCost(overview.totals.cost)}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-muted text-xs font-medium">Feedback</span>
            <MessageSquare size={14} className="text-green-400" />
          </div>
          <p className="text-white text-xl font-bold">
            {overview.totals.feedback.thumbsUp + overview.totals.feedback.thumbsDown > 0
              ? `${Math.round((overview.totals.feedback.thumbsUp / (overview.totals.feedback.thumbsUp + overview.totals.feedback.thumbsDown)) * 100)}%`
              : 'N/A'}
          </p>
          <p className="text-muted text-xs mt-1">CSAT rate</p>
        </div>
      </div>

      {/* Per-bot breakdown — most actionable data, shown first */}
      {overview.perBot.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-white text-sm font-semibold mb-4">Usage by Bot</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs border-b border-border">
                  <th className="pb-2 font-medium">Bot</th>
                  <th className="pb-2 font-medium text-right">Sessions</th>
                  <th className="pb-2 font-medium text-right">Credits used</th>
                  <th className="pb-2 font-medium text-right">Est. cost</th>
                  <th className="pb-2 font-medium text-right hidden md:table-cell">Requests</th>
                  <th className="pb-2 font-medium text-right hidden md:table-cell">Avg response</th>
                </tr>
              </thead>
              <tbody>
                {overview.perBot.map((b: any) => (
                  <tr key={b.botId} className="border-b border-border/50 hover:bg-white/[0.02]">
                    <td className="py-3 text-white font-medium">{b.botName}</td>
                    <td className="py-3 text-muted text-right">{b.sessions}</td>
                    <td className="py-3 text-muted text-right font-mono">{fmtCredits(b.tokens)}</td>
                    <td className="py-3 text-emerald-400 text-right font-mono">{fmtCost(b.cost)}</td>
                    <td className="py-3 text-muted text-right hidden md:table-cell">{b.requests}</td>
                    <td className="py-3 text-muted text-right hidden md:table-cell">{b.avgLatency}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
