import { Monitor, Smartphone, RefreshCw } from 'lucide-react';
import { useChatSessions } from '@/hooks/queries';
import type { Bot } from '@/types/bot';

function DeviceIcon({ label }: { label: string }) {
  const isMobile = /iPhone|iPad|Android/i.test(label);
  return isMobile ? <Smartphone size={14} className="text-muted" /> : <Monitor size={14} className="text-muted" />;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function AppUsersTab({ bot }: { bot: Bot }) {
  const { data: sessions = [], isLoading, refetch, isFetching } = useChatSessions(bot._id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-white text-xl font-bold">App Users</h2>
          <p className="text-muted text-sm mt-1">Users currently logged in to the installable app. Sessions expire after 24h.</p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="flex items-center gap-2 text-muted hover:text-white text-sm transition-colors disabled:opacity-40"
        >
          <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                <div className="w-8 h-8 rounded-full bg-white/5 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-40 bg-white/5 rounded" />
                  <div className="h-2.5 w-24 bg-white/5 rounded" />
                </div>
                <div className="h-2.5 w-16 bg-white/5 rounded" />
              </div>
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-4">
              <Smartphone size={20} className="text-muted" />
            </div>
            <p className="text-white text-sm font-medium mb-1">No active users</p>
            <p className="text-muted text-xs">Users will appear here once they sign in to the app.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {sessions.map((s, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-4">
                <div className="w-8 h-8 rounded-full bg-accent/10 flex items-center justify-center shrink-0 text-accent text-xs font-semibold">
                  {s.email[0]?.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-medium truncate">{s.email}</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <DeviceIcon label={s.deviceLabel} />
                    <span className="text-dim text-xs">{s.deviceLabel}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-muted text-xs">{timeAgo(s.loggedInAt)}</p>
                  <div className="inline-flex items-center gap-1 mt-0.5 bg-green-500/10 border border-green-500/20 rounded-full px-2 py-0.5">
                    <div className="w-1.5 h-1.5 rounded-full bg-green-400" />
                    <span className="text-green-400 text-[10px] font-medium">Active</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="text-dim text-xs">
        Showing {sessions.length} active session{sessions.length !== 1 ? 's' : ''}. Auto-refreshes every 30 seconds.
      </div>
    </div>
  );
}
