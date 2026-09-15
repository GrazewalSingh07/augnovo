import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Bot, FileText, MessageSquare, Users, Zap, Globe, Smartphone } from 'lucide-react';
import api from '@/services/api';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

function Stat({ label, value, color = 'text-white' }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="bg-[#0d0d1f] border border-white/10 rounded-xl p-4">
      <p className="text-gray-500 text-xs mb-1">{label}</p>
      <p className={`text-xl font-bold font-mono ${color}`}>{value}</p>
    </div>
  );
}

export default function BotDetail() {
  const { userId, botId } = useParams();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['bot-detail', userId, botId],
    queryFn: () => api.get(`/users/${userId}/bots/${botId}`).then(r => r.data),
    enabled: !!userId && !!botId,
  });

  if (isLoading) return <div className="text-gray-500 text-sm">Loading...</div>;
  if (!data) return <div className="text-gray-500 text-sm">Bot not found</div>;

  const { bot, docs, recentSessions, recentLeads, tokenUsage } = data;

  return (
    <div>
      {/* Back */}
      <button onClick={() => navigate(`/users/${userId}`)} className="flex items-center gap-2 text-gray-500 hover:text-white text-sm mb-5 transition-colors">
        <ArrowLeft size={14} /> Back to user
      </button>

      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <div className="w-12 h-12 rounded-xl bg-indigo-600/20 flex items-center justify-center">
          <Bot size={22} className="text-indigo-400" />
        </div>
        <div>
          <h1 className="text-white text-2xl font-bold">{bot.name}</h1>
          <div className="flex items-center gap-3 mt-1">
            {bot.project && <span className="text-gray-500 text-xs">Project: {bot.project.name}</span>}
            <span className={`text-xs px-2 py-0.5 rounded-full ${bot.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
              {bot.isActive ? 'Active' : 'Inactive'}
            </span>
            {bot.type && <span className="text-xs text-gray-500 capitalize">{bot.type}</span>}
            {bot.deploymentMode === 'pwa' && <span className="text-xs text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">PWA</span>}
          </div>
        </div>
        <div className="ml-auto text-right">
          <p className="text-gray-500 text-xs font-mono">{bot._id}</p>
          <p className="text-gray-600 text-xs mt-0.5">Created {new Date(bot.createdAt).toLocaleDateString()}</p>
        </div>
      </div>

      {/* Token stats */}
      <h2 className="text-white font-semibold mb-3 flex items-center gap-2"><Zap size={14} className="text-orange-400" /> Token Usage</h2>
      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="bg-[#111122] border border-white/10 rounded-xl p-4">
          <p className="text-gray-500 text-xs mb-3">This Month</p>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Total" value={fmtTokens(tokenUsage.month.total)} color="text-orange-400" />
            <Stat label="Requests" value={tokenUsage.month.requests} color="text-white" />
            <Stat label="Est. Cost" value={`£${(tokenUsage.month.cost || 0).toFixed(4)}`} color="text-yellow-400" />
          </div>
        </div>
        <div className="bg-[#111122] border border-white/10 rounded-xl p-4">
          <p className="text-gray-500 text-xs mb-3">All Time</p>
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Total" value={fmtTokens(tokenUsage.allTime.total)} color="text-orange-400" />
            <Stat label="Requests" value={tokenUsage.allTime.requests} color="text-white" />
            <Stat label="Est. Cost" value={`£${(tokenUsage.allTime.cost || 0).toFixed(4)}`} color="text-yellow-400" />
          </div>
        </div>
      </div>

      {/* Bot config */}
      {(bot.customInstructions || bot.theme) && (
        <>
          <h2 className="text-white font-semibold mb-3">Configuration</h2>
          <div className="bg-[#111122] border border-white/10 rounded-xl p-5 mb-6 space-y-3 text-sm">
            {bot.theme?.botName && <div className="flex gap-3"><span className="text-gray-500 w-36 shrink-0">Display name</span><span className="text-white">{bot.theme.botName}</span></div>}
            {bot.theme?.primaryColor && <div className="flex items-center gap-3"><span className="text-gray-500 w-36 shrink-0">Primary color</span><span className="w-4 h-4 rounded-full border border-white/20" style={{ backgroundColor: bot.theme.primaryColor }} /><span className="text-white font-mono text-xs">{bot.theme.primaryColor}</span></div>}
            {bot.customInstructions && (
              <div>
                <p className="text-gray-500 mb-1">Custom instructions</p>
                <p className="text-white/80 text-xs bg-white/5 rounded-lg px-3 py-2 whitespace-pre-wrap leading-relaxed">{bot.customInstructions}</p>
              </div>
            )}
            {bot.allowedDomains?.length > 0 && (
              <div className="flex gap-3"><span className="text-gray-500 w-36 shrink-0">Allowed domains</span><span className="text-white text-xs">{bot.allowedDomains.join(', ')}</span></div>
            )}
          </div>
        </>
      )}

      {/* Knowledge base */}
      <h2 className="text-white font-semibold mb-3 flex items-center gap-2"><FileText size={14} className="text-blue-400" /> Knowledge Base ({docs.length})</h2>
      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden mb-6">
        {docs.length === 0 ? (
          <p className="px-5 py-6 text-gray-500 text-sm">No documents</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
                <th className="text-left px-5 py-3">Name</th>
                <th className="text-left px-5 py-3">Type</th>
                <th className="text-left px-5 py-3">Status</th>
                <th className="text-left px-5 py-3">Added</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d: any) => (
                <tr key={d._id} className="border-b border-white/5">
                  <td className="px-5 py-3 text-white text-sm max-w-[240px] truncate">{d.name || '—'}</td>
                  <td className="px-5 py-3 text-gray-400 text-xs capitalize">{d.type}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${d.status === 'ready' ? 'bg-green-500/20 text-green-400' : d.status === 'processing' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-red-500/20 text-red-400'}`}>{d.status}</span>
                  </td>
                  <td className="px-5 py-3 text-gray-500 text-xs">{new Date(d.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Recent sessions */}
      <h2 className="text-white font-semibold mb-3 flex items-center gap-2"><MessageSquare size={14} className="text-green-400" /> Recent Sessions ({recentSessions.length})</h2>
      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden mb-6">
        {recentSessions.length === 0 ? (
          <p className="px-5 py-6 text-gray-500 text-sm">No sessions yet</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
                <th className="text-left px-5 py-3">Summary</th>
                <th className="text-left px-5 py-3">Msgs</th>
                <th className="text-left px-5 py-3">Source</th>
                <th className="text-left px-5 py-3">Device</th>
                <th className="text-left px-5 py-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {recentSessions.map((s: any) => (
                <tr key={s._id} className="border-b border-white/5">
                  <td className="px-5 py-3 text-white text-sm max-w-[280px] truncate">{s.summary || <span className="text-gray-600">No summary</span>}</td>
                  <td className="px-5 py-3 text-gray-400 text-sm">{s.messageCount}</td>
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-1 text-xs text-gray-400">
                      {s.source === 'widget' ? <Globe size={11} /> : <Smartphone size={11} />}
                      {s.source}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-gray-500 text-xs capitalize">{s.deviceType || '—'}</td>
                  <td className="px-5 py-3 text-gray-500 text-xs">{new Date(s.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Recent leads */}
      <h2 className="text-white font-semibold mb-3 flex items-center gap-2"><Users size={14} className="text-purple-400" /> Recent Leads ({recentLeads.length})</h2>
      <div className="bg-[#111122] border border-white/10 rounded-xl overflow-hidden">
        {recentLeads.length === 0 ? (
          <p className="px-5 py-6 text-gray-500 text-sm">No leads yet</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/10 text-gray-500 text-xs uppercase tracking-wider">
                <th className="text-left px-5 py-3">Fields</th>
                <th className="text-left px-5 py-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {recentLeads.map((l: any) => (
                <tr key={l._id} className="border-b border-white/5">
                  <td className="px-5 py-3 text-white text-sm">
                    {Object.entries(l.fields || {}).map(([k, v]: [string, any]) => (
                      <span key={k} className="mr-3 text-xs"><span className="text-gray-500">{k}:</span> {String(v)}</span>
                    ))}
                  </td>
                  <td className="px-5 py-3 text-gray-500 text-xs">{new Date(l.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
