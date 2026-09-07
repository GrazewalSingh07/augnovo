import { useNavigate } from 'react-router-dom';
import { Lock, ArrowRight, CheckCircle } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useUpgradeModal } from '@/store/upgradeModalStore';

const FEATURE_LABEL: Record<string, string> = {
  analytics: 'Analytics',
  customBranding: 'Custom branding',
  customDomain: 'Custom domain',
  clientPortal: 'Client portal',
  teamEnabled: 'Team members',
  slaGuarantee: 'SLA guarantee',
};

const RESOURCE_LABEL: Record<string, string> = {
  projects: 'projects',
  bots: 'bots',
  storageMB: 'MB of storage',
  teamMembers: 'team members',
  pagesPerCrawl: 'pages per crawl',
};

const PLAN_HIGHLIGHTS: Record<string, string[]> = {
  starter: ['3 projects, 3 bots', '100 pages per crawl', '50 MB storage', 'Basic analytics', 'Team collaboration'],
  pro: ['10 projects, 10 bots', '500 pages per crawl', '500 MB storage', 'Advanced analytics', 'Custom domain', 'Client portal', 'Sonnet model'],
  business: ['30 projects, 50 bots', '1000 pages per crawl', '5 GB storage', 'Everything in Pro', 'Dedicated support'],
};

export default function UpgradeModal() {
  const { open, reason, closeModal } = useUpgradeModal();
  const navigate = useNavigate();

  if (!open || !reason) return null;

  const label = reason.feature
    ? FEATURE_LABEL[reason.feature] || reason.feature
    : RESOURCE_LABEL[reason.resource || ''] || reason.resource;
  const target = reason.requiredPlan || 'starter';
  const highlights = PLAN_HIGHLIGHTS[target] || [];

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
                ? `${label} isn't available on the ${reason.currentPlan} plan`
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
            if (reason?.feature) sessionStorage.setItem(`upgrade-dismissed:${reason.feature}`, '1');
            if (reason?.resource) sessionStorage.setItem(`upgrade-dismissed:${reason.resource}`, '1');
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
