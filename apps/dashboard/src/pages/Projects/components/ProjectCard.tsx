import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, FileText, Link2, MessagesSquare, MoreHorizontal } from 'lucide-react';
import Avatar from '@/components/ui/Avatar';
import { formatTimeAgo, formatCount } from '@/utils/formatters';
import { useClickOutside } from '@/hooks/useClickOutside';
import type { ProjectCardProps } from '../types';
import { MENU_ITEMS } from '../constants';

// Dark-surface rules used here (see the refs in the commit): elevation is a
// slightly lighter, faintly violet surface + a 1px light border + a top
// hairline — not a colour wash or a drop shadow. Saturated purple is kept
// for the hover rim and the accent stat only.
const SURFACE =
  'relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#1c1b26]/90 backdrop-blur-md ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-200 ' +
  'hover:bg-[#232132] hover:border-[#7B6FFF]/40 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(123,111,255,0.12),0_16px_40px_-24px_rgba(123,111,255,0.6)]';

const HAIRLINE = 'pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#7B6FFF]/50 to-transparent';

function StatusDot({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-green-400 shadow-[0_0_8px_rgba(74,222,128,0.6)]' : 'bg-zinc-500'}`} />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function ProjectCard({ project, view = 'grid', onEdit, onDelete, onShare }: ProjectCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  const handleMenuAction = (action: string) => {
    setMenuOpen(false);
    if (action === 'edit') onEdit(project);
    if (action === 'share') onShare(project);
    if (action === 'delete') onDelete(project);
  };

  const stats = [
    { icon: MessageSquare, value: formatCount(project.botCount), label: 'Chatbots', accent: true },
    { icon: FileText, value: formatCount(project.docCount), label: 'Knowledge' },
    { icon: MessagesSquare, value: formatCount(project.conversationCount), label: 'Conversations' },
    { icon: Link2, value: formatCount(project.tokenUsage || 0), label: 'Tokens' },
  ];

  const menu = (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
        className="text-muted hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition-colors"
        aria-label="Project actions"
      >
        <MoreHorizontal size={18} />
      </button>
      {menuOpen && (
        <div className="absolute right-0 top-9 z-20 w-44 bg-card border border-border rounded-xl shadow-xl overflow-hidden">
          {MENU_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={(e) => { e.stopPropagation(); handleMenuAction(item.id); }}
              className={`flex items-center gap-2.5 w-full px-4 py-2.5 text-sm transition-colors ${
                item.danger ? 'text-red-400 hover:bg-red-500/10' : 'text-muted hover:text-white hover:bg-white/5'
              }`}
            >
              <item.icon size={14} />
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const open = () => navigate(`/projects/${project._id}`);
  const active = project.status === 'active';

  // ── List row: one line, every number visible, no wasted height ──────────
  if (view === 'list') {
    return (
      <div
        onClick={open}
        className="group grid items-center gap-3 px-4 py-3 cursor-pointer border-b border-white/[0.06] last:border-0 hover:bg-white/[0.035] transition-colors
          grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2.2fr)_5.5rem_repeat(4,minmax(0,1fr))_6rem_2.5rem]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={project.name} size="sm" />
          <div className="min-w-0">
            <p className="text-white text-sm font-semibold truncate">{project.name}</p>
            <p className="text-muted text-xs truncate">{project.clientName || project.name}</p>
          </div>
        </div>
        <div className="hidden md:block"><StatusDot active={active} /></div>
        {stats.map((s) => (
          <div key={s.label} className="hidden md:flex items-center gap-1.5 min-w-0" title={s.label}>
            <s.icon size={13} className={`shrink-0 ${s.accent ? 'text-accent' : 'text-dim'}`} />
            <span className="text-white text-sm font-medium tabular-nums truncate">{s.value}</span>
          </div>
        ))}
        <span className="hidden md:block text-muted text-xs tabular-nums truncate">{formatTimeAgo(project.updatedAt)}</span>
        <div className="flex items-center justify-end gap-2">
          <span className="md:hidden text-muted text-xs">{formatCount(project.botCount)} bots</span>
          {menu}
        </div>
      </div>
    );
  }

  // ── Tile ─────────────────────────────────────────────────────────────────
  return (
    <div onClick={open} className={`${SURFACE} group p-5 cursor-pointer flex flex-col`}>
      <div aria-hidden className={HAIRLINE} />

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={project.name} size="lg" />
          <div className="min-w-0">
            <h3 className="text-white text-[15px] font-semibold truncate leading-tight">{project.name}</h3>
            <p className="text-muted text-xs truncate mt-0.5">{project.clientName || project.name}</p>
            <div className="mt-1.5"><StatusDot active={active} /></div>
          </div>
        </div>
        {menu}
      </div>

      <div className="grid grid-cols-4 gap-2 mt-5 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <div className="flex items-center gap-1 text-white">
              <s.icon size={12} className={`shrink-0 ${s.accent ? 'text-accent' : 'text-dim'}`} />
              <span className="text-sm font-semibold tabular-nums truncate">{s.value}</span>
            </div>
            <p className="text-dim text-[10px] uppercase tracking-wider truncate mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between mt-4 text-xs">
        <span className="text-dim">Updated {formatTimeAgo(project.updatedAt)}</span>
        <span className="text-accent opacity-0 group-hover:opacity-100 transition-opacity">Open →</span>
      </div>
    </div>
  );
}
