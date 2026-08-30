import { ArrowLeft, Zap, Copy, Check, CopyPlus, Rocket } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import Button from '@/components/ui/Button';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { useDeployBot } from '@/hooks/queries';
import { useToast } from '@/components/ui/Toast';
import type { BotHeaderProps } from '../types';

export default function BotHeader({ bot, onClone }: BotHeaderProps) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const deployBot = useDeployBot();
  const { toast } = useToast();

  const shortId = `bot_prod_${bot._id.slice(-5)}`;

  const copyId = () => {
    navigator.clipboard.writeText(bot._id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hasUndeployedChanges =
    !bot.publishedAt || new Date(bot.updatedAt) > new Date(bot.publishedAt);

  const handleDeploy = async () => {
    setConfirmOpen(false);
    try {
      await deployBot.mutateAsync(bot._id);
      toast('Changes deployed — your bot is live', 'success');
    } catch {
      toast('Deploy failed — please try again', 'error');
    }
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

          <div className="relative">
            <Button
              onClick={() => setConfirmOpen(true)}
              loading={deployBot.isPending}
              className={hasUndeployedChanges ? 'ring-2 ring-yellow-400/60' : ''}
            >
              <Rocket size={14} />
              <span className="hidden sm:inline">Deploy Changes</span>
              <span className="sm:hidden">Deploy</span>
            </Button>
            {hasUndeployedChanges && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-yellow-400 border-2 border-card" />
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDeploy}
        title="Deploy changes?"
        message="This will push your current bot settings — appearance, welcome message, and lead form — live to your embedded widget and direct chat link. Visitors will see the changes immediately."
        note={!bot.publishedAt ? 'This is your first deploy. Until you deploy, your bot shows default settings to visitors.' : undefined}
        confirmLabel="Deploy"
        loading={deployBot.isPending}
      />
    </div>
  );
}
