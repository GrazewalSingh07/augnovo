import { ArrowLeft, Play, Zap, Copy, Check, CopyPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import Button from '@/components/ui/Button';
import type { BotHeaderProps } from '../types';

export default function BotHeader({ bot, onTestBot, onClone }: BotHeaderProps) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const shortId = `bot_prod_${bot._id.slice(-5)}`;

  const copyId = () => {
    navigator.clipboard.writeText(bot._id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div>
      <button onClick={() => navigate(-1)} className="text-muted hover:text-white mb-4 transition-colors">
        <ArrowLeft size={18} />
      </button>

      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="flex items-center gap-3 md:gap-4 min-w-0">
          <div className="w-11 h-11 md:w-12 md:h-12 rounded-xl bg-accent/15 flex items-center justify-center shrink-0">
            <Zap size={20} className="text-accent" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl font-bold text-white truncate">{bot.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-muted text-sm truncate">ID: {shortId}</span>
              <button onClick={copyId} className="text-muted hover:text-white transition-colors shrink-0">
                {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-3 flex-wrap md:flex-nowrap">
          <Button variant="ghost" onClick={onClone} title="Clone Bot">
            <CopyPlus size={14} />
            <span className="hidden sm:inline">Clone</span>
          </Button>
          <Button variant="outline" onClick={onTestBot}>
            <Play size={14} />
            Test Bot
          </Button>
          <Button>
            <Zap size={14} />
            <span className="hidden sm:inline">Deploy Changes</span>
            <span className="sm:hidden">Deploy</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
