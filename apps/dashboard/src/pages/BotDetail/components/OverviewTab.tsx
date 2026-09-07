import { Shield, FileText, MessageSquare, Zap } from 'lucide-react';
import { useBotAnalyticsOverview } from '@/hooks/queries';
import { fmtCredits } from '@/utils/formatters';
import type { OverviewTabProps } from '../types';

export default function OverviewTab({ bot, docCount, messageCount }: OverviewTabProps) {
  const { data: analyticsOverview } = useBotAnalyticsOverview(bot._id, 30);

  const botTokens = analyticsOverview?.tokens?.total || 0;
  const botRequests = analyticsOverview?.tokens?.requests || 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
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
            <span className="text-muted text-xs font-medium">Credits (This Bot)</span>
            <Zap size={16} className="text-orange-400" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-orange-400 text-2xl font-bold font-mono">{fmtCredits(botTokens)}</span>
          </div>
          <p className="text-muted text-xs mt-1">{botRequests} requests (last 30d)</p>
        </div>
      </div>

    </div>
  );
}
