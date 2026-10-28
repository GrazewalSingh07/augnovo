import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/client';

export const usePlans = () =>
  useQuery({
    queryKey: ['plans'],
    queryFn: () => api.get('/billing/plans').then((r) => r.data),
  });

export const useSubscription = () =>
  useQuery({
    queryKey: ['subscription'],
    queryFn: () => api.get('/billing/subscription').then((r) => r.data),
  });

export const usePayments = () =>
  useQuery({
    queryKey: ['payments'],
    queryFn: () => api.get('/billing/payments').then((r) => r.data),
  });

export const usePaymentMethods = () =>
  useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => api.get('/billing/payment-methods').then((r) => r.data),
  });

export const useCheckout = () =>
  useMutation({
    mutationFn: ({ planId, interval }: { planId: string; interval: string }) =>
      api.post('/billing/checkout', { planId, interval }).then((r) => r.data),
  });

export const useCancelSubscription = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/billing/cancel').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription'] }),
  });
};

export const useResumeSubscription = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/billing/resume').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription'] }),
  });
};

export const useTokenUsage = () =>
  useQuery({
    queryKey: ['token-usage'],
    queryFn: () => api.get('/billing/token-usage').then((r) => r.data),
  });

export const usePortal = () =>
  useMutation({
    mutationFn: () => api.get('/billing/portal').then((r) => r.data),
    onSuccess: (data) => {
      if (data.url) window.location.href = data.url;
    },
  });

export const useReactivateSubscription = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/billing/reactivate').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription'] }),
  });
};

export const useRetryPayment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/billing/retry-payment').then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['subscription'] });
      // Saved card declined — open Stripe's hosted invoice page (any card works)
      if (!data.paid && data.hostedInvoiceUrl) window.open(data.hostedInvoiceUrl, '_blank');
    },
  });
};

export const useCancelPlanChange = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/billing/cancel-plan-change').then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription'] }),
  });
};

export const useBuyCredits = () =>
  useMutation({
    mutationFn: ({ couponCode, amount }: { couponCode?: string; amount: number }) =>
      api.post('/billing/buy-credits', { couponCode, amount }).then((r) => r.data),
    onSuccess: (data) => { if (data.url) window.location.href = data.url; },
  });

export const useValidateCreditCoupon = () =>
  useMutation({
    mutationFn: ({ code, amount }: { code: string; amount: number }) =>
      api.post('/billing/validate-credit-coupon', { code, amount }).then((r) => r.data),
  });

export const useMarkOnboarded = () =>
  useMutation({
    mutationFn: () => api.post('/auth/onboarding-complete').then((r) => r.data),
  });

// ── Add-ons ──────────────────────────────────────────────────────────────────
export interface AddonState {
  key: string;                       // the record actually sold (may be a £1 test clone)
  featureKey: 'connectors' | 'docsConnector' | 'customDomain';  // what it grants — match on this, not `key`
  isTest: boolean;
  freeForAll: boolean;             // Heimdall made it free for every account — nothing to buy
  name: string;
  description: string;
  scope: 'account' | 'project';
  requiresPlan: 'business' | null; // custom domain rides on the client portal
  available: boolean;              // false when the current plan is below requiresPlan
  price: number;            // GBP per month (per project for project scope)
  pricePerInterval: number; // price × 12 on yearly subscriptions
  status: 'none' | 'active' | 'cancelling';
  quantity: number;
  endsAt: string | null;
  startedAt: string | null;
  pendingPayment: boolean;  // charge not collected yet — grants nothing until paid
  payUrl: string | null;    // Stripe hosted page to finish paying
  /** How this HELD add-on is discounted (from the coupon it was claimed with) */
  discount?: {
    code: string;
    percentOff: number | null;
    duration: 'once' | 'repeating' | 'forever';
    freeMonths: number | null;
    freeUntil: string | null;
    free: boolean;
  } | null;
  /** A live offer the customer can still claim on this add-on */
  promo?: {
    code: string;
    percentOff: number;
    freeMonths: number | null;
    duration: 'once' | 'repeating' | 'forever';
    claimBy: string | null;
    claimsLeft: number | null;
  } | null;
}
export interface AddonProject {
  _id: string; name: string; clientName?: string;
  status: 'active' | 'cancelling'; endsAt: string | null; startedAt: string | null;
  pendingPayment?: boolean; payUrl?: string | null;
}
export interface AddonsResponse {
  planSlug: string;
  eligible: boolean;   // has a paid Stripe subscription
  pastDue: boolean;
  interval: 'monthly' | 'yearly';
  renewsAt: string | null;
  addons: AddonState[];
  freeFeatures?: string[];
  projects: AddonProject[];
}
export const hereForReturn = () => (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/billing');

export interface AddonPreview {
  amountDueNow: number | null;
  /** price per interval WITH any recurring discount applied */
  perInterval: number;
  /** undiscounted price — what it costs once a free trial ends */
  fullPerInterval?: number;
  /** months free on a 100% repeating coupon, else null */
  freeMonths?: number | null;
  interval: 'monthly' | 'yearly';
  renewsAt: string | null;
  reactivation: boolean;
  coupon?: { code: string; type: 'percentage' | 'fixed'; value: number; duration: 'once' | 'repeating' | 'forever'; freeMonths?: number | null } | null;
  hasCard?: boolean;          // a payment method is on file
  setupUrl?: string | null;   // Stripe card-setup page when there is none
}

export const useAddons = (enabled = true) =>
  useQuery<AddonsResponse>({
    queryKey: ['addons'],
    queryFn: () => api.get('/billing/addons').then((r) => r.data),
    enabled,
  });

const invalidateAddonState = (qc: ReturnType<typeof useQueryClient>) => {
  // 'all': the modals hold a disabled observer on the same key; refetch
  // regardless of which observer is currently enabled.
  qc.invalidateQueries({ queryKey: ['addons'], refetchType: 'all' });
  qc.invalidateQueries({ queryKey: ['subscription'] });
  qc.invalidateQueries({ queryKey: ['auth', 'me'] });
  qc.invalidateQueries({ queryKey: ['portal-links'] });
};

export const usePreviewAddon = () =>
  useMutation({
    mutationFn: ({ key, projectId, couponCode, returnTo }: { key: string; projectId?: string | null; couponCode?: string; returnTo?: string }) =>
      api.post<AddonPreview>(`/billing/addons/${key}/preview`, { projectId, returnTo: returnTo || hereForReturn(), ...(couponCode ? { couponCode } : {}) }).then((r) => r.data),
  });

export const useAddAddon = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, projectId, couponCode, returnTo }: { key: string; projectId?: string | null; couponCode?: string; returnTo?: string }) =>
      api.post(`/billing/addons/${key}`, { projectId, returnTo: returnTo || hereForReturn(), ...(couponCode ? { couponCode } : {}) }).then((r) => r.data),
    onSuccess: () => invalidateAddonState(qc),
  });
};

export const useRemoveAddon = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, projectId }: { key: string; projectId?: string | null }) =>
      api.delete(`/billing/addons/${key}`, { data: { projectId } }).then((r) => r.data),
    onSuccess: () => invalidateAddonState(qc),
  });
};
