import type { SourceAction } from './knowledgeSources';

// Recognisable, brand-flavoured icons for the knowledge tiles — simplified
// shapes drawn inline (no external assets), so they render instantly and
// follow the tile's own colour.

const Doc = ({ fill, lines, grid }: { fill: string; lines?: boolean; grid?: boolean }) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill={fill} />
    <path d="M14 2v5h5" fill="rgba(255,255,255,0.35)" />
    {lines && (
      <>
        <rect x="7" y="11" width="10" height="1.6" rx="0.8" fill="white" opacity="0.9" />
        <rect x="7" y="14.2" width="10" height="1.6" rx="0.8" fill="white" opacity="0.9" />
        <rect x="7" y="17.4" width="6" height="1.6" rx="0.8" fill="white" opacity="0.9" />
      </>
    )}
    {grid && (
      <>
        <rect x="7" y="11" width="10" height="8" rx="1" fill="white" opacity="0.92" />
        <rect x="7" y="13.6" width="10" height="0.9" fill={fill} />
        <rect x="7" y="16.2" width="10" height="0.9" fill={fill} />
        <rect x="11.5" y="11" width="0.9" height="8" fill={fill} />
      </>
    )}
  </svg>
);

const icons: Record<SourceAction, JSX.Element> = {
  upload: (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 8H7z" fill="white" opacity="0.95" />
      <path d="M12 20v-7m0 0-2.5 2.5M12 13l2.5 2.5" stroke="#6d5cff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  text: (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" fill="white" opacity="0.95" />
      <rect x="6" y="8" width="12" height="1.8" rx="0.9" fill="#0ea5e9" />
      <rect x="6" y="11.5" width="12" height="1.8" rx="0.9" fill="#0ea5e9" />
      <rect x="6" y="15" width="7" height="1.8" rx="0.9" fill="#0ea5e9" />
    </svg>
  ),
  crawl: (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="white" opacity="0.95" />
      <ellipse cx="12" cy="12" rx="4" ry="9" stroke="#10b981" strokeWidth="1.6" />
      <path d="M3.5 12h17M5 7.5h14M5 16.5h14" stroke="#10b981" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  sheets: <Doc fill="#34a853" grid />,
  docs: <Doc fill="#4285f4" lines />,
  notion: (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" fill="white" />
      <path d="M8 17V7.5l1.8-.2 5.4 8.2V7.3h1.8V17l-1.9.2-5.3-8.1V17H8z" fill="#111" />
    </svg>
  ),
};

// Gradient tile behind each icon + the card's hover glow, per source
export const SOURCE_STYLE: Record<SourceAction, { tile: string; glow: string }> = {
  upload: { tile: 'bg-gradient-to-br from-indigo-500 to-violet-600', glow: 'hover:border-indigo-400/70 hover:shadow-[0_0_0_1px_rgba(129,140,248,0.35),0_12px_40px_-12px_rgba(99,102,241,0.55)]' },
  text:   { tile: 'bg-gradient-to-br from-sky-500 to-cyan-600',      glow: 'hover:border-sky-400/70 hover:shadow-[0_0_0_1px_rgba(56,189,248,0.35),0_12px_40px_-12px_rgba(14,165,233,0.55)]' },
  crawl:  { tile: 'bg-gradient-to-br from-emerald-500 to-teal-600',  glow: 'hover:border-emerald-400/70 hover:shadow-[0_0_0_1px_rgba(52,211,153,0.35),0_12px_40px_-12px_rgba(16,185,129,0.55)]' },
  sheets: { tile: 'bg-gradient-to-br from-green-500/25 to-green-700/25', glow: 'hover:border-green-400/70 hover:shadow-[0_0_0_1px_rgba(74,222,128,0.35),0_12px_40px_-12px_rgba(52,168,83,0.55)]' },
  docs:   { tile: 'bg-gradient-to-br from-blue-500/25 to-blue-700/25',   glow: 'hover:border-blue-400/70 hover:shadow-[0_0_0_1px_rgba(96,165,250,0.35),0_12px_40px_-12px_rgba(66,133,244,0.55)]' },
  notion: { tile: 'bg-gradient-to-br from-zinc-300/20 to-zinc-500/20',   glow: 'hover:border-zinc-300/60 hover:shadow-[0_0_0_1px_rgba(228,228,231,0.3),0_12px_40px_-12px_rgba(228,228,231,0.4)]' },
};

export default function SourceIcon({ id }: { id: SourceAction }) {
  return <span className="flex items-center justify-center">{icons[id]}</span>;
}
