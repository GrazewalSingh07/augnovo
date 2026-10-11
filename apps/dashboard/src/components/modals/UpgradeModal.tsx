import { useNavigate } from 'react-router-dom';
import { Lock, ArrowRight, CheckCircle } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useUpgradeModal } from '@/store/upgradeModalStore';
import { usePlans } from '@/hooks/queries/useBilling';
import { fmtCreditCount } from '@/utils/formatters';

const FEATURE_LABEL: Record<string, string> = {
  analytics: 'Analytics',
  customBranding: 'Custom branding',
  customDomain: 'Custom domain',
  clientPortal: 'Client portal',
  teamEnabled: 'Team members',
  connectors: 'Live data connectors',
  slaGuarantee: 'SLA guarantee',
};

const RESOURCE_LABEL: Record<string, string> = {
  projects: 'projects',
  bots: 'bots',
  storageMB: 'MB of storage',
  teamMembers: 'team members',
  pagesPerCrawl: 'pages per crawl',
  credits: 'monthly credits',
};

// What a plan actually grants, read from the plan record itself — hardcoding
// these drifted from the live plans and promised limits customers didn't get.
const fmtStorage = (mb?: number) => (!mb ? '' : mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB storage` : `${mb} MB storage`);

function planHighlights(plan: any): string[] {
  if (!plan) return [];
  const l = plan.limits || {};
  const f = plan.features || {};
  const unl = (n: number) => (n > 99999 ? 'Unlimited' : n);
  return [
    `${unl(l.projects)} project${l.projects === 1 ? '' : 's'} & ${unl(l.bots)} bot${l.bots === 1 ? '' : 's'}`,
    `${fmtCreditCount(l.creditsPerMonth)} credits/month`,
    fmtStorage(l.storageMB),
    l.pagesPerCrawl ? `${l.pagesPerCrawl} pages per crawl` : '',
    f.analytics && f.analytics !== 'none' ? `${f.analytics.charAt(0).toUpperCase() + f.analytics.slice(1)} analytics` : '',
    f.customBranding ? 'No "Powered by Augnovo" badge' : '',
    f.clientPortal ? 'Client portal' : '',
    f.teamEnabled && l.teamMembers > 1 ? `Team (${unl(l.teamMembers)} members)` : '',
  ].filter(Boolean) as string[];
}

export default function UpgradeModal() {
  const { open, reason, closeModal } = useUpgradeModal();
  const navigate = useNavigate();
  const { data: plans = [] } = usePlans();

  if (!open || !reason) return null;

  const label = reason.featureLabel
    ? reason.featureLabel
    : reason.feature
    ? FEATURE_LABEL[reason.feature] || reason.feature
    : RESOURCE_LABEL[reason.resource || ''] || reason.resource;
  const target = reason.requiredPlan || 'starter';
  const targetPlan = (plans as any[]).find((p) => p.slug === target);
  const targetName = targetPlan?.name || target.charAt(0).toUpperCase() + target.slice(1);
  // "Installable apps are…" vs "Custom branding is…"
  const plural = /[^s]s$/i.test(String(label || ''));
  const highlights = planHighlights(targetPlan);

  const handleUpgrade = () => {
    closeModal();
    navigate('/billing');
  };

  return (
    <Modal open={open} onClose={closeModal} title="Upgrade to continue" size="md">
      <div className="space-y-5 mt-2">
        <div className="flex items-start gap-3 bg-accent/5 border border-accent/20 rounded-xl px-4 py-3">
          <Lock size={18} className="text-accent shrink-0 mt-0.5" />
          <div>
            <p className="text-white text-sm font-medium">
              {reason.feature
                ? `${label} ${plural ? 'are' : 'is'} only available on ${targetName} and above`
                : `You've reached your ${label} limit (${reason.current}/${reason.limit})`}
            </p>
            <p className="text-muted text-xs mt-1">{reason.message}</p>
          </div>
        </div>

        {highlights.length > 0 && (
          <div>
            <p className="text-muted text-xs font-medium mb-2 uppercase tracking-wide">
              What you get with {target}:
            </p>
            <ul className="space-y-2">
              {highlights.map((h, i) => (
                <li key={i} className="flex items-center gap-2 text-white text-sm">
                  <CheckCircle size={14} className="text-green-400 shrink-0" />
                  {h}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => {
            // Only suppress feature nudges — hard quota limits should always re-prompt
            if (reason?.feature) localStorage.setItem(`upgrade-dismissed:${reason.feature}`, '1');
            closeModal();
          }}>Not now</Button>
          <Button onClick={handleUpgrade}>
            Upgrade <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    </Modal>
  );
}
