import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/authStore';
import { useUpgradeModal } from '@/store/upgradeModalStore';
import { queryKeys } from './queries/keys';
import api from '@/services/client';
import type { FeatureName, QuotaResource, Entitlements } from '@/types/entitlements';

/**
 * Access the current user's plan entitlements + convenience helpers.
 *
 *   const { can, hasQuotaFor, remainingQuota, promptUpgrade } = useEntitlements();
 *   if (!can('customDomain')) promptUpgrade({ feature: 'customDomain' });
 *
 * Everything here reads from cache — the axios interceptor keeps the store
 * fresh after any 402 response.
 */
export function useEntitlements() {
  const token = useAuthStore((s) => s.token);
  const { data: meData } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => api.get<{ entitlements?: Entitlements }>('/auth/me').then((r) => r.data),
    enabled: !!token,
    staleTime: 10_000,
  });
  const ent = meData?.entitlements ?? null;
  const openModal = useUpgradeModal((s) => s.openModal);

  return useMemo(() => {
    // Both helpers default to "allow" while entitlements are still loading —
    // preemptively blocking with unknown limits produces the "(undefined/undefined)"
    // modal. If the action really isn't allowed, the backend returns a 402 with
    // a properly filled reason and the axios interceptor opens the modal with
    // real current/limit values.
    const can = (feature: FeatureName): boolean => {
      if (!ent) return true;
      const v = (ent.features as any)[feature];
      if (feature === 'analytics') return v && v !== 'none';
      return v === true;
    };

    const hasQuotaFor = (resource: QuotaResource, delta = 1): boolean => {
      if (!ent) return true;
      const limit = (ent.limits as any)[resource];
      const used = (ent.usage as any)?.[resource] ?? 0;
      if (limit == null) return true;
      return used + delta <= limit;
    };

    const remainingQuota = (resource: QuotaResource): number => {
      if (!ent) return 0;
      const limit = (ent.limits as any)[resource];
      const used = (ent.usage as any)?.[resource] ?? 0;
      if (limit == null) return Infinity;
      return Math.max(0, limit - used);
    };

    // Proactive click-path check — opens the upgrade modal with a synthetic
    // PlanLimitError payload so the modal renders the right context.
    const promptUpgrade = (opts: { feature?: FeatureName; resource?: QuotaResource }): void => {
      // Hard quota limits always show — only suppress optional feature nudges
      if (opts.feature) {
        const key = `upgrade-dismissed:${opts.feature}`;
        if (localStorage.getItem(key) === '1') return;
      }
      openModal({
        code: 'PLAN_LIMIT_EXCEEDED',
        message: opts.feature
          ? `Upgrade to unlock ${opts.feature}.`
          : `You've reached your plan's limit for ${opts.resource}.`,
        feature: opts.feature,
        resource: opts.resource,
        currentPlan: ent?.plan.slug || 'free',
        requiredPlan: 'starter',
        current: opts.resource ? (ent?.usage as any)?.[opts.resource] : undefined,
        limit: opts.resource ? (ent?.limits as any)?.[opts.resource] : undefined,
        upgradeUrl: '/billing',
      });
    };

    return {
      entitlements: ent as Entitlements | null,
      loaded: !!ent,
      plan: ent?.plan,
      limits: ent?.limits,
      features: ent?.features,
      usage: ent?.usage,
      can,
      hasQuotaFor,
      remainingQuota,
      promptUpgrade,
    };
  }, [ent, openModal]);
}
