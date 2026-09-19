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
