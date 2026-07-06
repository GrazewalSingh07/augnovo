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

      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-accent/15 flex items-center justify-center">
            <Zap size={20} className="text-accent" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">{bot.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-muted text-sm">ID: {shortId}</span>
              <button onClick={copyId} className="text-muted hover:text-white transition-colors">
                {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={onClone} title="Clone Bot">
            <CopyPlus size={14} />
            Clone
          </Button>
          <Button variant="outline" onClick={onTestBot}>
            <Play size={14} />
            Test Bot
          </Button>
          <Button>
            <Zap size={14} />
            Deploy Changes
          </Button>
        </div>
      </div>
    </div>
  );
}
