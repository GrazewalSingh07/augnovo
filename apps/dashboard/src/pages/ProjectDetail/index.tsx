import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useProject, useProjectBots, useDeleteBot } from '@/hooks/queries';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/Toast';
import { Globe, Copy, Check, Trash2 } from 'lucide-react';
import api from '@/services/client';
import ProjectHeader from './components/ProjectHeader';
import ProjectStatsCards from './components/ProjectStatsCards';
import BotGrid from './components/BotGrid';
import CreateBotModal from '@/components/modals/CreateBotModal';
import Button from '@/components/ui/Button';
import type { Bot } from '@/types/bot';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: project, isLoading: projectLoading } = useProject(id!);
  const { data: bots = [], isLoading: botsLoading } = useProjectBots(id!);
  const [showCreateBot, setShowCreateBot] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [domainSaving, setDomainSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();
  const deleteBot = useDeleteBot();
  const qc = useQueryClient();
  const { toast, confirm } = useToast();

  const handleSetDomain = async () => {
    if (!domainInput.trim()) return;
    setDomainSaving(true);
    try {
      await api.post(`/projects/${id}/domain`, { domain: domainInput.trim() });
      qc.invalidateQueries({ queryKey: ['project', id] });
      toast('Domain added. Configure CNAME in your DNS provider.', 'success');
      setDomainInput('');
    } catch (e: any) {
      toast(e.response?.data?.message || 'Failed to add domain', 'error');
    } finally {
      setDomainSaving(false);
    }
  };

  const handleRemoveDomain = async () => {
    if (!(await confirm('Remove custom domain? Bots will only be accessible via chat.augnovo.com.'))) return;
    try {
      await api.delete(`/projects/${id}/domain`);
      qc.invalidateQueries({ queryKey: ['project', id] });
      toast('Domain removed', 'success');
    } catch {
      toast('Failed to remove domain', 'error');
    }
  };

  const handleEditBot = (bot: Bot) => {
    navigate(`/bots/${bot._id}`);
  };

  const handleDeleteBot = async (bot: Bot) => {
    if (!(await confirm(`Are you sure you want to delete "${bot.name}"? This action cannot be undone.`))) return;
    await deleteBot.mutateAsync(bot._id);
    toast(`"${bot.name}" has been deleted.`, 'success');
  };

  if (projectLoading) {
    return (
      <div className="px-7 py-5">
        <div className="h-8 w-48 bg-card rounded animate-pulse mb-4" />
        <div className="h-24 bg-card rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="px-7 py-5 text-center py-20">
        <p className="text-muted">Project not found.</p>
      </div>
    );
  }

  return (
    <div className="px-7 py-5 flex flex-col gap-8">
      <ProjectHeader
        project={project}
        onCreateBot={() => setShowCreateBot(true)}
      />

      <ProjectStatsCards
        botCount={bots.length}
        docCount={project.docCount || 0}
        conversationCount={project.conversationCount || 0}
      />

      {/* Custom Domain */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Globe size={16} className="text-accent" />
          <h2 className="text-white font-medium">Custom Domain</h2>
        </div>

        {project.customDomain?.domain ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 bg-surface border border-border rounded-lg px-4 py-3">
              <code className="text-accent text-sm font-mono flex-1">{project.customDomain.domain}</code>
              <span className={`text-xs px-2 py-0.5 rounded-full ${project.customDomain.verified ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                {project.customDomain.verified ? 'Verified' : 'Pending'}
              </span>
              <button onClick={handleRemoveDomain} className="text-muted hover:text-red-400 transition-colors">
                <Trash2 size={14} />
              </button>
            </div>
            {!project.customDomain.verified && (
              <div className="bg-surface border border-border rounded-lg p-4">
                <p className="text-muted text-xs mb-2">Add this CNAME record in your DNS provider:</p>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-dim block mb-1">Type</span>
                    <span className="text-white font-mono">CNAME</span>
                  </div>
                  <div>
                    <span className="text-dim block mb-1">Name</span>
                    <span className="text-white font-mono">@</span>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <span className="text-dim block mb-1">Value</span>
                      <span className="text-white font-mono text-[11px] break-all">{project.customDomain.cname}</span>
                    </div>
                    <button
                      onClick={() => { navigator.clipboard.writeText(project.customDomain!.cname); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                      className="text-muted hover:text-white transition-colors shrink-0"
                    >
                      {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            )}
            <p className="text-dim text-xs">
              Your bots will be accessible at <code className="text-muted">{project.customDomain.domain}/{'<bot-slug>'}</code>
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="support.yourcompany.com"
              className="flex-1 bg-input-bg border border-input-border rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-accent/60 transition-colors"
            />
            <Button onClick={handleSetDomain} loading={domainSaving} disabled={!domainInput.trim()}>
              Add Domain
            </Button>
          </div>
        )}
      </div>

      {/* Bots section */}
      <div>
        <div className="flex items-center gap-3 mb-5">
          <h2 className="text-white text-lg font-bold">Bots</h2>
          <div className="w-8 h-0.5 bg-accent rounded-full" />
        </div>

        <BotGrid
          bots={bots}
          projectId={id!}
          isLoading={botsLoading}
          onCreateBot={() => setShowCreateBot(true)}
          onSelectBot={(bot) => navigate(`/bots/${bot._id}`)}
          onEditBot={handleEditBot}
          onDeleteBot={handleDeleteBot}
        />
      </div>

      <CreateBotModal
        open={showCreateBot}
        onClose={() => setShowCreateBot(false)}
        projectId={id}
      />
    </div>
  );
}
