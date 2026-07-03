import { useEffect, useState } from 'react';
import { CheckCircle, Loader2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import CurrentPlanCard from './components/CurrentPlanCard';
import AvailablePlans from './components/AvailablePlans';
import CompareFeatures from './components/CompareFeatures';
import CustomSolutionCTA from './components/CustomSolutionCTA';
import api from '@/services/client';

export default function Billing() {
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
          setStatus('success');
          qc.invalidateQueries({ queryKey: ['subscription'] });
          setTimeout(() => setStatus('idle'), 5000);
        });
    }
  }, []);

  return (
    <div className="px-7 py-5 flex flex-col gap-10">
      {/* Confirming banner */}
      {status === 'confirming' && (
        <div className="bg-accent/10 border border-accent/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <Loader2 size={20} className="text-accent animate-spin shrink-0" />
          <div>
            <p className="text-accent font-semibold text-sm">Confirming your payment...</p>
            <p className="text-accent/60 text-xs">This will only take a moment.</p>
          </div>
        </div>
      )}

      {/* Success banner */}
      {status === 'success' && (
        <div className="bg-green-500/10 border border-green-500/20 rounded-xl px-6 py-4 flex items-center gap-3">
          <CheckCircle size={20} className="text-green-400 shrink-0" />
          <div>
            <p className="text-green-400 font-semibold text-sm">Payment successful!</p>
            <p className="text-green-400/70 text-xs">Your subscription is now active. Enjoy your new plan.</p>
          </div>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Billing & Plans</h1>
        <p className="text-muted text-sm mt-1 max-w-lg">
          Manage your subscription, view current usage, and upgrade your plan to unlock higher limits and advanced enterprise features.
        </p>
      </div>

      <CurrentPlanCard />
      <AvailablePlans />
      <CompareFeatures />
      <CustomSolutionCTA />

      <div className="text-center pb-4">
        <p className="text-dim text-xs">
          Need to cancel? Go to <a href="/settings" className="text-muted hover:text-white underline">Settings</a> to manage your subscription.
        </p>
      </div>
    </div>
  );
}
