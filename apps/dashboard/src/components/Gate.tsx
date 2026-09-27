import { Lock, ArrowRight } from 'lucide-react';
import { useEntitlements } from '@/hooks/useEntitlements';
import type { FeatureName, QuotaResource } from '@/types/entitlements';

interface GateProps {
  feature?: FeatureName;
  quota?: QuotaResource;
  quotaDelta?: number;
  // When blocked: 'lock' = render children under a lock overlay with an upgrade
  //               CTA (best for pages/panels users should discover). 'hide' =
  //               render nothing (rare — use for actions that shouldn't exist).
  //               'children' = show the disabled child; caller handles the click.
  mode?: 'lock' | 'hide' | 'children';
  children: React.ReactNode;
  featureLabel?: string;
}

export default function Gate({ feature, quota, quotaDelta = 1, mode = 'lock', children, featureLabel }: GateProps) {
  const { can, hasQuotaFor, promptUpgrade } = useEntitlements();
  // No `loaded` guard — can() and hasQuotaFor() already return `true` while
  // entitlements are loading, so content renders immediately and the lock
  // overlay appears only after the plan is confirmed as insufficient.

  const allowed = feature ? can(feature) : quota ? hasQuotaFor(quota, quotaDelta) : true;
  if (allowed) return <>{children}</>;
  if (mode === 'hide') return null;
  if (mode === 'children') return <>{children}</>;

  // The overlay is absolutely positioned over the child, so the wrapper
  // needs a floor height and its own card: a gated child that renders
  // little or nothing (e.g. analytics with no bots yet) would otherwise
  // collapse and leave the lock floating loose between sections.
  return (
    <div className="relative min-h-[240px] rounded-2xl border border-border bg-card overflow-hidden">
      <div className="pointer-events-none opacity-40 blur-[1px] select-none">
        {children}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/60 backdrop-blur-sm rounded-2xl">
        <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/30 flex items-center justify-center">
          <Lock size={20} className="text-accent" />
        </div>
        <p className="text-white text-sm font-medium text-center px-4">
          {featureLabel || (feature ? feature : quota)} is not available on your plan
        </p>
        <button
          onClick={() => promptUpgrade({ feature, resource: quota })}
          className="text-accent text-xs font-medium flex items-center gap-1 hover:underline"
        >
          Upgrade to unlock <ArrowRight size={12} />
        </button>
      </div>
    </div>
  );
}
