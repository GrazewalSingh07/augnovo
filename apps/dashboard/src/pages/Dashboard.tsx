import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Bot, FileText, MessageSquare, Settings, Zap } from 'lucide-react';
import api from '@/api/client';
import { useAuthStore } from '@/store/authStore';
import type { Bot as BotType } from '@/types/bot';

function BotCard({ bot }: { bot: BotType }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 flex flex-col gap-4 hover:border-accent/40 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: bot.theme?.primaryColor + '22' }}>
            <Bot size={20} style={{ color: bot.theme?.primaryColor || '#7B6FFF' }} />
          </div>
          <div>
            <h3 className="text-white font-semibold">{bot.name}</h3>
            <p className="text-muted text-xs">{bot.description || 'No description'}</p>
          </div>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full ${bot.isActive ? 'bg-green-500/15 text-green-400' : 'bg-white/5 text-muted'}`}>
          {bot.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>
      <div className="flex items-center gap-1 pt-1 border-t border-border">
        {[
          { to: `/bots/${bot._id}/documents`, icon: FileText, label: 'Docs' },
          { to: `/bots/${bot._id}/preview`,   icon: MessageSquare, label: 'Preview' },
          { to: `/bots/${bot._id}/settings`,  icon: Settings, label: 'Settings' },
        ].map(({ to, icon: Icon, label }) => (
          <Link key={to} to={to} className="flex items-center gap-1.5 text-xs text-muted hover:text-white transition-colors px-2 py-1.5 rounded-md hover:bg-white/5">
            <Icon size={13} /> {label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const user = useAuthStore(s => s.user);
  const { data: bots = [], isLoading } = useQuery<BotType[]>({
    queryKey: ['bots'],
    queryFn: () => api.get('/bots').then(r => r.data),
  });

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-white text-2xl font-semibold">Your Bots</h1>
          <p className="text-muted text-sm mt-1">Welcome back, {user?.name}</p>
        </div>
        <Link to="/bots/new" className="flex items-center gap-2 bg-accent hover:bg-accent-dim text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
          <Plus size={16} /> New Bot
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <div key={i} className="h-40 bg-card border border-border rounded-xl animate-pulse" />)}
        </div>
      ) : bots.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-2xl bg-accent/10 flex items-center justify-center mb-4">
            <Zap size={28} className="text-accent" />
          </div>
          <h2 className="text-white text-lg font-semibold mb-2">Create your first bot</h2>
          <p className="text-muted text-sm mb-6 max-w-xs">Upload documents and deploy a smart chatbot in minutes.</p>
          <Link to="/bots/new" className="flex items-center gap-2 bg-accent hover:bg-accent-dim text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors">
            <Plus size={16} /> Create Bot
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {bots.map(bot => <BotCard key={bot._id} bot={bot} />)}
        </div>
      )}
    </div>
  );
}
