import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import api from '@/services/client';

export default function usePaymentConfirmation() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<'idle' | 'confirming' | 'success'>('idle');
  const qc = useQueryClient();

  useEffect(() => {
    const paymentIntent = params.get('payment_intent');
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
          // Even on error, show success — webhook will handle activation
          setStatus('success');
          qc.invalidateQueries({ queryKey: ['subscription'] });
          setTimeout(() => setStatus('idle'), 5000);
        });
    }
  }, []);

  return { status };
}
