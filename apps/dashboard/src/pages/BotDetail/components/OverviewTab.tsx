import { useQuery } from '@tanstack/react-query';
import { Shield, FileText, MessageSquare, Zap } from 'lucide-react';
import ProgressBar from '@/components/ui/ProgressBar';
import { useSubscription } from '@/hooks/queries';
import api from '@/services/client';
import type { Bot } from '@/types/bot';

function fmtTokens(n: number) {
  if (!n) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

interface OverviewTabProps {
  bot: Bot;
  docCount: number;
  messageCount: number;
}

export default function OverviewTab({ bot, docCount, messageCount }: OverviewTabProps) {
  const { data: tokenUsage } = useQuery({
    queryKey: ['bot-token-usage', bot._id],
    queryFn: () => api.get(`/bots/${bot._id}/token-usage`).then(r => r.data),
  });
  const { data: sub } = useSubscription();

  const botTokens = tokenUsage?.total || 0;
  const tokensLimit = sub?.plan?.limits?.tokensPerMonth || 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Status */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-muted text-xs font-medium">Status</span>
            <Shield size={16} className="text-accent" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-full inline-block mr-1 ${bot.isActive ? 'bg-green-400' : 'bg-red-400'}`} />
            <span className="text-white text-2xl font-bold">{bot.isActive ? 'Active' : 'Inactive'}</span>
          </div>
          <p className="text-muted text-xs mt-1">{bot.isActive ? 'Routing 100% of live traffic.' : 'Bot is currently disabled.'}</p>
        </div>

        {/* Knowledge Sources */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-muted text-xs font-medium">Knowledge Sources</span>
            <FileText size={16} className="text-accent" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-white text-2xl font-bold">{docCount}</span>
            <span className="text-muted text-sm">Files</span>
          </div>
        </div>

        {/* Messages */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-muted text-xs font-medium">Messages</span>
            <MessageSquare size={16} className="text-accent" />
          </div>
          <span className="text-white text-2xl font-bold">{messageCount.toLocaleString()}</span>
        </div>

        {/* Token Usage */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="text-muted text-xs font-medium">Tokens (This Bot)</span>
            <Zap size={16} className="text-orange-400" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-orange-400 text-2xl font-bold font-mono">{fmtTokens(botTokens)}</span>
          </div>
          <p className="text-muted text-xs mt-1">{tokenUsage?.requests || 0} requests this month</p>
        </div>
      </div>

      {/* Account token usage bar */}
      {tokensLimit > 0 && tokensLimit < 999999999 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-white text-sm font-medium">Account Token Usage</span>
            <span className="text-muted text-xs">{fmtTokens(tokensLimit)} limit ({sub?.plan?.name})</span>
          </div>
          <ProgressBar value={Math.min(Math.round((botTokens / tokensLimit) * 100), 100)} max={100} />
          <div className="flex justify-between mt-2">
            <span className="text-muted text-xs">{fmtTokens(botTokens)} used by this bot</span>
            <span className="text-muted text-xs">{fmtTokens(Math.max(0, tokensLimit - botTokens))} remaining</span>
          </div>
        </div>
      )}
    </div>
  );
}
