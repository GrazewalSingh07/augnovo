import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';

export default function usePaymentConfirmation() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<'idle' | 'confirming' | 'success'>('idle');
  const qc = useQueryClient();

  useEffect(() => {
    // Razorpay verify-then-redirect flow lands here with ?success=true
    const success = params.get('success');
    if (success === 'true') {
      setParams({}, { replace: true });
      setStatus('confirming');
      // Give the backend a moment to fully commit the subscription
      const t = setTimeout(() => {
        setStatus('success');
        qc.invalidateQueries({ queryKey: ['subscription'] });
        setTimeout(() => setStatus('idle'), 5000);
      }, 1200);
      return () => clearTimeout(t);
    }
  }, []);

  return { status };
}
