import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import api from '@/services/client';

export default function usePaymentConfirmation() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<'idle' | 'confirming' | 'success' | 'pending'>('idle');
  const qc = useQueryClient();

  useEffect(() => {
    // Stripe redirects back with ?payment_intent=xxx
    const paymentIntent = params.get('payment_intent');
    // Generic success flag (Razorpay sets this after modal confirm)
    const success = params.get('success');

    if (paymentIntent || success) {
      setParams({}, { replace: true });
      setStatus('confirming');

      const confirm = paymentIntent
        ? api.post('/billing/confirm', { paymentIntentId: paymentIntent })
        : Promise.resolve();

      confirm
        .then(() => {
          setStatus('success');
          qc.invalidateQueries({ queryKey: ['subscription'] });
          setTimeout(() => setStatus('idle'), 5000);
        })
        .catch(() => {
          // Confirm didn't go through — the payment may still settle via
          // webhook, but don't claim success we haven't seen.
          setStatus('pending');
          qc.invalidateQueries({ queryKey: ['subscription'] });
          setTimeout(() => setStatus('idle'), 8000);
        });
    }
  }, []);

  return { status };
}
