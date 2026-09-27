import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { X } from 'lucide-react';

// ── Client portal design primitives ──────────────────────────────────────────
//
// The portal is the agency's client-facing surface, so it follows the same
// dark-surface rules as the dashboard (elevation = slightly lighter surface +
// 1px light border + top hairline; saturated purple reserved for the brand
// gradient on primary actions, active nav, and the hover rim). Secondary text
// uses the portal neutrals: `silver` (#A3A3AE) and `steel` (#85858F).

export const GRADIENT = 'bg-gradient-to-r from-[#635EF2] via-[#4540A5] to-[#221574]';
export const GRADIENT_BR = 'bg-gradient-to-br from-[#635EF2] via-[#4540A5] to-[#221574]';
export const GRADIENT_SHADOW = 'shadow-[0_6px_20px_-8px_rgba(99,94,242,0.6)]';

export const SURFACE =
  'relative overflow-hidden rounded-2xl border border-white/[0.08] bg-card ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]';

export const SURFACE_HOVER =
  'transition-all duration-200 hover:bg-card-hover hover:border-[#7B6FFF]/40 ' +
  'hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(123,111,255,0.12),0_16px_40px_-24px_rgba(123,111,255,0.6)]';

export const INPUT =
  'w-full bg-input-bg border border-input-border rounded-xl px-4 py-3 text-white text-sm outline-none ' +
  'focus:border-[#7B6FFF] focus:ring-2 focus:ring-[#7B6FFF]/20 transition-colors placeholder:text-steel';

export const LABEL = 'text-steel text-[10px] font-semibold uppercase tracking-[0.14em]';

export function Hairline() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#7B6FFF]/50 to-transparent"
    />
  );
}

export function Card({ children, className = '', hairline = true }: { children: ReactNode; className?: string; hairline?: boolean }) {
  return (
    <div className={`${SURFACE} ${className}`}>
      {hairline && <Hairline />}
      {children}
    </div>
  );
}

/** Square icon tile filled with the brand gradient. */
export function GradientIcon({ icon: Icon, size = 'md', className = '' }: { icon: LucideIcon; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const dims = { sm: 'w-8 h-8 rounded-lg', md: 'w-10 h-10 rounded-xl', lg: 'w-12 h-12 rounded-xl' }[size];
  const px = { sm: 15, md: 18, lg: 22 }[size];
  return (
    <div className={`${dims} ${GRADIENT_BR} ${GRADIENT_SHADOW} flex items-center justify-center shrink-0 text-white ${className}`}>
      <Icon size={px} />
    </div>
  );
}

/** Monogram tile for the project when no logo has been uploaded. */
export function Monogram({ name, className = '' }: { name?: string; className?: string }) {
  return (
    <div className={`${GRADIENT_BR} rounded-xl flex items-center justify-center shrink-0 text-white font-bold ${className}`}>
      {name?.[0]?.toUpperCase() || 'P'}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-white text-xl md:text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-silver text-sm mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function SectionTitle({ title, count, hint }: { title: string; count?: number; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-4">
      <h2 className="text-white font-semibold">{title}</h2>
      {count != null && count > 0 && (
        <span className="text-silver text-xs bg-white/[0.06] border border-white/[0.08] rounded-full px-2 py-0.5 tabular-nums">{count}</span>
      )}
      {hint && <span className="text-steel text-xs hidden sm:inline">· {hint}</span>}
    </div>
  );
}

export function KpiTile({ label, value, icon: Icon, sub }: { label: string; value: string | number; icon: LucideIcon; sub?: string }) {
  return (
    <Card className="p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className={LABEL}>{label}</p>
        <div className="w-8 h-8 rounded-lg bg-[#7B6FFF]/10 border border-[#7B6FFF]/20 flex items-center justify-center shrink-0">
          <Icon size={14} className="text-accent-text" />
        </div>
      </div>
      <p className="text-white text-2xl md:text-[28px] font-bold leading-none mt-3 tabular-nums">{value}</p>
      {sub && <p className="text-steel text-xs mt-2">{sub}</p>}
    </Card>
  );
}

export function StatusPill({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
      active ? 'bg-green-500/10 border-green-500/20 text-green-400' : 'bg-white/[0.04] border-white/[0.08] text-silver'
    }`}>
      <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-green-400 shadow-[0_0_8px_rgba(74,222,128,0.6)]' : 'bg-zinc-500'}`} />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

type Tone = 'green' | 'yellow' | 'red' | 'blue' | 'orange' | 'gray';
const TONES: Record<Tone, string> = {
  green:  'bg-green-500/10 border-green-500/20 text-green-400',
  yellow: 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400',
  red:    'bg-red-500/10 border-red-500/20 text-red-400',
  blue:   'bg-blue-500/10 border-blue-500/20 text-blue-400',
  orange: 'bg-orange-500/10 border-orange-500/20 text-orange-400',
  gray:   'bg-white/[0.04] border-white/[0.08] text-silver',
};

export function Pill({ tone = 'gray', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full border capitalize ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** Pill-style segmented control with the brand gradient on the active tab. */
export function SegmentedTabs<T extends string>({ tabs, active, onChange }: {
  tabs: { key: T; label: string; icon?: LucideIcon }[];
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto no-scrollbar gap-1 p-1 rounded-xl border border-white/[0.08] bg-white/[0.03]">
      {tabs.map(({ key, label, icon: Icon }) => {
        const isActive = key === active;
        return (
          <button
            key={key}
            onClick={() => onChange(key)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              isActive ? `${GRADIENT} text-white ${GRADIENT_SHADOW}` : 'text-silver hover:text-white hover:bg-white/5'
            }`}
          >
            {Icon && <Icon size={14} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}

// ── Tables ───────────────────────────────────────────────────────────────────

export const TH = 'text-left px-5 py-3 text-steel text-[10px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap';
export const TD = 'px-5 py-3.5 text-sm border-b border-white/[0.06]';

export function TableShell({ children, minWidth = 520 }: { children: ReactNode; minWidth?: number }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full" style={{ minWidth }}>{children}</table>
    </Card>
  );
}

export function EmptyRow({ cols, icon: Icon, title, hint }: { cols: number; icon: LucideIcon; title: string; hint?: string }) {
  return (
    <tr>
      <td colSpan={cols} className="px-5 py-14 text-center">
        <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-3">
          <Icon size={18} className="text-steel" />
        </div>
        <p className="text-white text-sm font-medium">{title}</p>
        {hint && <p className="text-steel text-xs mt-1">{hint}</p>}
      </td>
    </tr>
  );
}

export function EmptyState({ icon: Icon, title, hint, action }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[0.12] py-14 text-center">
      <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-3">
        <Icon size={20} className="text-steel" />
      </div>
      <p className="text-white text-sm font-medium">{title}</p>
      {hint && <p className="text-silver text-sm mt-1 max-w-xs mx-auto">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ── Modal ────────────────────────────────────────────────────────────────────

export function PortalModal({ open, onClose, title, subtitle, children, size = 'md' }: {
  open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; size?: 'md' | 'lg';
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    if (open) document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={`${SURFACE} w-full ${size === 'lg' ? 'max-w-[600px]' : 'max-w-[480px]'} max-h-[90vh] flex flex-col shadow-2xl`}>
        <Hairline />
        <div className="flex items-start justify-between gap-3 px-5 md:px-6 pt-5 pb-4 border-b border-white/[0.06] shrink-0">
          <div className="min-w-0">
            <h3 className="text-white font-semibold text-base truncate">{title}</h3>
            {subtitle && <p className="text-silver text-xs mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-silver hover:text-white p-1.5 -mr-1.5 -mt-1 rounded-lg hover:bg-white/5 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 md:px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

// ── Buttons ──────────────────────────────────────────────────────────────────

export const BTN_PRIMARY =
  `inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${GRADIENT} ${GRADIENT_SHADOW} ` +
  'hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-silver ' +
  'border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.06] hover:text-white hover:border-[#7B6FFF]/40 transition-all';

export const BTN_GHOST =
  'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-silver hover:text-white hover:bg-white/5 transition-colors';

export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const fmtDateTime = (d: string | Date) =>
  new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const fmtTime = (d: string | Date) =>
  new Date(d).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
