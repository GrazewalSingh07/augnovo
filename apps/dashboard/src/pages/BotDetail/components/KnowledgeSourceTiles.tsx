import { useState } from 'react';
import { Lock, Zap } from 'lucide-react';
import { useEntitlements } from '@/hooks/useEntitlements';
import { KNOWLEDGE_SOURCES } from './knowledgeSources';
import SourceIcon, { SOURCE_STYLE } from './SourceIcon';
import type { KnowledgeSource, SourceAction } from './knowledgeSources';

interface Props {
  onAction: (action: SourceAction) => void;
  onDropFiles: (files: FileList) => void;
  uploading?: boolean;
}

/**
 * "Add knowledge" as a grid of tiles — one per source type. Each tile is the
 * whole click target; the upload tile also accepts dropped files. Plan-gated
 * sources show a lock and open the upgrade prompt instead of their modal.
 */
export default function KnowledgeSourceTiles({ onAction, onDropFiles, uploading }: Props) {
  const { can, promptUpgrade } = useEntitlements();
  const [dragOver, setDragOver] = useState(false);

  const activate = (src: KnowledgeSource) => {
    if (src.comingSoon) return;
    if (src.feature && !can(src.feature)) return promptUpgrade({ feature: src.feature });
    onAction(src.id);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-4">
      {KNOWLEDGE_SOURCES.map((src) => {
        const style = SOURCE_STYLE[src.id];
        const locked = !!src.feature && !can(src.feature) && !src.comingSoon;
        const isUpload = src.id === 'upload';
        const disabled = !!src.comingSoon;
        return (
          <button
            key={src.id}
            type="button"
            onClick={() => activate(src)}
            disabled={disabled}
            aria-label={src.title}
            onDragOver={isUpload ? (e) => { e.preventDefault(); setDragOver(true); } : undefined}
            onDragLeave={isUpload ? () => setDragOver(false) : undefined}
            onDrop={isUpload ? (e) => { e.preventDefault(); setDragOver(false); onDropFiles(e.dataTransfer.files); } : undefined}
            className={[
              'group relative flex flex-col text-left rounded-2xl border p-5 transition-all',
              disabled
                ? 'border-border bg-card/60 cursor-default opacity-60'
                : `border-border bg-card hover:bg-white/[0.03] cursor-pointer ${style.glow}`,
              isUpload && dragOver ? 'border-accent bg-accent/5 border-dashed' : '',
              isUpload && uploading ? 'border-accent/60 ring-2 ring-accent/30 animate-pulse' : '',
            ].join(' ')}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-inner ${style.tile}`}>
                <SourceIcon id={src.id} />
              </div>
              <div className="flex items-center gap-1.5">
                {src.live && !src.comingSoon && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-green-400/90 bg-green-500/10 rounded-full px-2 py-0.5">
                    <Zap size={10} /> Live
                  </span>
                )}
                {src.comingSoon && (
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted bg-white/5 rounded-full px-2 py-0.5">Soon</span>
                )}
                {locked && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-yellow-400/90 bg-yellow-500/10 rounded-full px-2 py-0.5">
                    <Lock size={10} /> {src.feature === 'connectors' ? 'Add-on' : 'Upgrade'}
                  </span>
                )}
              </div>
            </div>

            <p className="text-white text-sm font-semibold">{src.title}</p>
            <p className="text-muted text-xs mt-1 leading-relaxed flex-1">{src.description}</p>
            <p className="text-dim text-[11px] mt-3">{isUpload && uploading ? 'Uploading… progress is shown just below' : src.hint}</p>

            {!disabled && (
              <span className="mt-4 inline-flex items-center text-xs font-medium text-accent group-hover:underline">
                {src.cta} →
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
