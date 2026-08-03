import { useState, useRef, useEffect } from 'react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import {
  Zap, MessageSquare, Users, ThumbsUp, ThumbsDown, Clock, DollarSign, TrendingUp, HelpCircle,
  Download, ChevronDown,
} from 'lucide-react';
import {
  useBotAnalyticsOverview,
  useBotUsageOverTime,
  useBotSessionsBreakdown,
  useBotFeedbackStats,
  useBotTopQuestions,
} from '@/hooks/queries';
import { fmtTokens, fmtCredits, fmtCost, fmtDuration } from '@/utils/formatters';
import { CHART_COLORS, RANGE_OPTIONS } from '@/constants/analytics';
import { useAuthStore } from '@/store/authStore';
import api from '@/services/client';

function StatCard({ label, value, sub, icon: Icon, color }: {
  label: string; value: string; sub?: string; icon: any; color: string;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-muted text-xs font-medium uppercase tracking-wider">{label}</span>
        <Icon size={15} className={color} />
      </div>
      <p className="text-white text-xl font-bold">{value}</p>
      {sub && <p className="text-muted text-xs mt-1">{sub}</p>}
    </div>
  );
}

function ChartCard({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-card border border-border rounded-xl p-5 ${className}`}>
      <h3 className="text-white text-sm font-semibold mb-4">{title}</h3>
      {children}
    </div>
  );
}

function downloadFile(url: string, filename: string) {
  const token = useAuthStore.getState().token;
  fetch(`${api.defaults.baseURL}${url}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
    .then(r => r.blob())
    .then(blob => {
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(blobUrl);
    });
}

function ExportDropdown({ botId, days }: { botId: string; days: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const items = [
    { label: 'Download Sessions CSV', action: () => downloadFile(`/exports/bots/${botId}/sessions.csv?days=${days}`, `sessions-${botId}.csv`) },
    { label: 'Download Leads CSV', action: () => downloadFile(`/exports/bots/${botId}/leads.csv`, `leads-${botId}.csv`) },
    { label: 'Download Analytics CSV', action: () => downloadFile(`/exports/bots/${botId}/analytics.csv?days=${days}`, `analytics-${botId}.csv`) },
    { label: 'Download Report JSON', action: () => downloadFile(`/exports/bots/${botId}/report.json?days=${days}`, `report-${botId}.json`) },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-card border border-border text-muted hover:text-white transition-colors"
      >
        <Download size={13} />
        Export
        <ChevronDown size={12} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-xl py-1 min-w-[200px]">
          {items.map((item, i) => (
            <button
              key={i}
              onClick={() => { item.action(); setOpen(false); }}
              className="w-full text-left px-3 py-2 text-xs text-muted hover:text-white hover:bg-white/5 transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AnalyticsTab({ botId }: { botId: string }) {
  const [days, setDays] = useState(30);

  const { data: overview, isLoading: overviewLoading, error: overviewError } = useBotAnalyticsOverview(botId, days);
  const { data: usageData } = useBotUsageOverTime(botId, days);
  const { data: breakdown } = useBotSessionsBreakdown(botId, days);
  const { data: feedbackData } = useBotFeedbackStats(botId, days);
  const { data: topQuestions } = useBotTopQuestions(botId, days);

  if (overviewLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-24 bg-card border border-border rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // Plan-gate 402 → clear "upgrade" state instead of a blank tab.
  const errStatus = (overviewError as any)?.response?.status;
  if (errStatus === 402) {
    return (
      <div className="bg-card border border-border rounded-xl p-10 text-center">
        <TrendingUp size={40} className="text-accent mx-auto mb-4" />
        <h3 className="text-white text-lg font-semibold mb-2">Analytics is a paid feature</h3>
        <p className="text-muted text-sm mb-5">
          Upgrade your plan to see conversation trends, top questions, sentiment, and usage costs.
        </p>
        <a href="/billing" className="inline-flex items-center gap-2 bg-accent hover:bg-accent/90 text-white px-5 py-2 rounded-lg text-sm">
          View plans
        </a>
      </div>
    );
  }

  // Any other error — show a plain error state so the tab isn't blank.
  if (overviewError) {
    return (
      <div className="bg-card border border-border rounded-xl p-8 text-center">
        <p className="text-red-400 text-sm mb-2">Couldn't load analytics</p>
        <p className="text-muted text-xs">{(overviewError as any)?.response?.data?.message || (overviewError as any)?.message || 'Unknown error'}</p>
      </div>
    );
  }

  const feedbackTotal = (overview?.feedback?.thumbsUp || 0) + (overview?.feedback?.thumbsDown || 0);
  const csatRate = feedbackTotal > 0
    ? Math.round((overview.feedback.thumbsUp / feedbackTotal) * 100)
    : 0;

  // Format pie data for source breakdown
  const sourceData = breakdown?.bySource?.map((s: any) => ({
    name: s.source.charAt(0).toUpperCase() + s.source.slice(1),
    value: s.count,
  })) || [];

  const deviceData = breakdown?.byDevice?.map((d: any) => ({
    name: d.device.charAt(0).toUpperCase() + d.device.slice(1),
    value: d.count,
  })) || [];

  return (
    <div className="space-y-6">
      {/* Date range selector + export */}
      <div className="flex items-center gap-2">
        <span className="text-muted text-xs">Period:</span>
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
        <div className="ml-auto">
          <ExportDropdown botId={botId} days={days} />
        </div>
      </div>

      {/* Top-level stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Sessions"
          value={String(overview?.sessions?.total || 0)}
          sub={`${overview?.sessions?.uniqueVisitors || 0} unique visitors`}
          icon={Users}
          color="text-purple-400"
        />
        <StatCard
          label="Credits Used"
          value={fmtCredits(overview?.tokens?.total || 0)}
          sub={`${overview?.tokens?.requests || 0} requests`}
          icon={Zap}
          color="text-orange-400"
        />
        <StatCard
          label="Est. Cost"
          value={fmtCost(overview?.tokens?.cost || 0)}
          sub={`${fmtCost(overview?.tokens?.total ? (overview.tokens.cost / (overview.sessions.total || 1)) : 0)}/conversation`}
          icon={DollarSign}
          color="text-emerald-400"
        />
        <StatCard
          label="Avg Latency"
          value={`${overview?.avgLatencyMs || 0}ms`}
          sub="response time"
          icon={Clock}
          color="text-blue-400"
        />
        <StatCard
          label="CSAT Score"
          value={`${csatRate}%`}
          sub={`${feedbackTotal} ratings total`}
          icon={ThumbsUp}
          color="text-green-400"
        />
        <StatCard
          label="Negative Feedback"
          value={String(overview?.feedback?.thumbsDown || 0)}
          sub="thumbs down"
          icon={ThumbsDown}
          color="text-red-400"
        />
        <StatCard
          label="Avg Messages"
          value={String(overview?.sessions?.avgMessages || 0)}
          sub="per conversation"
          icon={MessageSquare}
          color="text-indigo-400"
        />
        <StatCard
          label="Leads Captured"
          value={String(overview?.leads || 0)}
          sub={`${overview?.sessions?.total ? Math.round((overview.leads / overview.sessions.total) * 100) : 0}% capture rate`}
          icon={TrendingUp}
          color="text-amber-400"
        />
      </div>

      {/* Charts row 1: Usage over time */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Credit Usage Over Time">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={usageData || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(v) => fmtCredits(Number(v))} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
                formatter={((v: any, name: any) => [fmtCredits(Number(v)), name]) as any}
              />
              <Area type="monotone" dataKey="inputTokens" stackId="1" stroke="#7B6FFF" fill="#7B6FFF" fillOpacity={0.4} name="Input" />
              <Area type="monotone" dataKey="outputTokens" stackId="1" stroke="#3ECF8E" fill="#3ECF8E" fillOpacity={0.4} name="Output" />
              <Legend />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Sessions Over Time">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={usageData || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
              />
              <Bar dataKey="sessions" fill="#7B6FFF" radius={[4, 4, 0, 0]} name="Sessions" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts row 2: Cost + Feedback over time */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Estimated Cost Over Time">
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={usageData || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
                formatter={((v: any) => [fmtCost(Number(v)), 'Cost']) as any}
              />
              <Area type="monotone" dataKey="cost" stroke="#3ECF8E" fill="#3ECF8E" fillOpacity={0.3} name="Cost" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Feedback Over Time">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={feedbackData?.overTime || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="date" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(d) => d?.slice(5)} />
              <YAxis tick={{ fill: '#888', fontSize: 11 }} />
              <Tooltip
                contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }}
                labelStyle={{ color: '#fff' }}
              />
              <Bar dataKey="thumbsUp" fill="#3ECF8E" name="Positive" radius={[4, 4, 0, 0]} />
              <Bar dataKey="thumbsDown" fill="#EF4444" name="Negative" radius={[4, 4, 0, 0]} />
              <Legend />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts row 3: Session breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard title="Sessions by Source">
          {sourceData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={sourceData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={4} dataKey="value">
                  {sourceData.map((_: any, i: number) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-muted text-xs text-center py-10">No data yet</p>
          )}
        </ChartCard>

        <ChartCard title="Sessions by Device">
          {deviceData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={deviceData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={4} dataKey="value">
                  {deviceData.map((_: any, i: number) => (
                    <Cell key={i} fill={CHART_COLORS[(i + 3) % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', borderRadius: 8 }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-muted text-xs text-center py-10">No data yet</p>
          )}
        </ChartCard>

        <ChartCard title="Top Countries">
          {breakdown?.byCountry?.length > 0 ? (
            <div className="space-y-2 max-h-[200px] overflow-y-auto">
              {breakdown.byCountry.map((c: any, i: number) => {
                const maxCount = breakdown.byCountry[0]?.count || 1;
                return (
                  <div key={i} className="flex items-center gap-3">
                    <span className="text-xs text-muted w-8 shrink-0">{c.country}</span>
                    <div className="flex-1 h-5 bg-white/5 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(c.count / maxCount) * 100}%`, backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                      />
                    </div>
                    <span className="text-xs text-white w-8 text-right">{c.count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-muted text-xs text-center py-10">No data yet</p>
          )}
        </ChartCard>
      </div>

      {/* Row 4: Top pages + Top questions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Top Pages">
          {breakdown?.byPage?.length > 0 ? (
            <div className="space-y-2.5 max-h-[300px] overflow-y-auto">
              {breakdown.byPage.map((p: any, i: number) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-xs text-muted flex-1 truncate" title={p.page}>{p.page}</span>
                  <span className="text-xs text-white font-mono shrink-0">{p.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted text-xs text-center py-10">No data yet</p>
          )}
        </ChartCard>

        <ChartCard title="Top Questions Asked">
          {topQuestions?.length > 0 ? (
            <div className="space-y-2.5 max-h-[300px] overflow-y-auto">
              {topQuestions.map((q: any, i: number) => (
                <div key={i} className="flex items-start gap-3">
                  <HelpCircle size={13} className="text-accent mt-0.5 shrink-0" />
                  <span className="text-xs text-muted flex-1">{q.question}</span>
                  <span className="text-xs text-white font-mono shrink-0">{q.count}x</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted text-xs text-center py-10">No data yet</p>
          )}
        </ChartCard>
      </div>

      {/* Row 5: Recent negative feedback */}
      {feedbackData?.recentNegative?.length > 0 && (
        <ChartCard title="Recent Negative Feedback">
          <div className="space-y-3 max-h-[300px] overflow-y-auto">
            {feedbackData.recentNegative.map((m: any, i: number) => (
              <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-lg p-3">
                <p className="text-xs text-muted leading-relaxed">{m.content}</p>
                <div className="flex items-center gap-3 mt-2">
                  <span className="text-[10px] text-muted">Session: {m.sessionId?.slice(0, 12)}...</span>
                  <span className="text-[10px] text-muted">{new Date(m.date).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        </ChartCard>
      )}
    </div>
  );
}
