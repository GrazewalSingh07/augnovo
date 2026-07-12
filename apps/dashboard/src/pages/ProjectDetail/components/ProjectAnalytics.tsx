import { useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { Zap, MessageSquare, DollarSign, Users } from 'lucide-react';
import { useProjectAnalyticsOverview, useProjectUsageOverTime } from '@/hooks/queries';
import { fmtCredits, fmtCost } from '@/utils/formatters';
import { RANGE_OPTIONS } from '@/constants/analytics';

export default function ProjectAnalytics({ projectId }: { projectId: string }) {
  const [days, setDays] = useState(30);

  const { data: overview } = useProjectAnalyticsOverview(projectId, days);
  const { data: usageData } = useProjectUsageOverTime(projectId, days);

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

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-white text-sm font-semibold mb-4">Credit Usage Over Time</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={usageData || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(v) => fmtCredits(Number(v))} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
                formatter={((v: any) => [fmtCredits(Number(v)), 'Credits']) as any}
              />
              <Area type="monotone" dataKey="tokens" stroke="#7B6FFF" fill="#7B6FFF" fillOpacity={0.3} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-white text-sm font-semibold mb-4">Sessions Over Time</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={usageData || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
              />
              <Bar dataKey="sessions" fill="#3ECF8E" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-bot breakdown table */}
      {overview.perBot.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-white text-sm font-semibold mb-4">Usage by Bot</h3>
          <table className="w-full">
            <thead>
              <tr className="text-left text-muted text-xs border-b border-border">
                <th className="pb-2 font-medium">Bot</th>
                <th className="pb-2 font-medium text-right">Sessions</th>
                <th className="pb-2 font-medium text-right">Credits</th>
                <th className="pb-2 font-medium text-right">Cost</th>
                <th className="pb-2 font-medium text-right">Requests</th>
                <th className="pb-2 font-medium text-right">Avg Latency</th>
              </tr>
            </thead>
            <tbody>
              {overview.perBot.map((b: any) => (
                <tr key={b.botId} className="text-sm border-b border-border/50">
                  <td className="py-2.5 text-white font-medium">{b.botName}</td>
                  <td className="py-2.5 text-muted text-right">{b.sessions}</td>
                  <td className="py-2.5 text-muted text-right font-mono">{fmtCredits(b.tokens)}</td>
                  <td className="py-2.5 text-muted text-right font-mono">{fmtCost(b.cost)}</td>
                  <td className="py-2.5 text-muted text-right">{b.requests}</td>
                  <td className="py-2.5 text-muted text-right">{b.avgLatency}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
