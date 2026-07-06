import { useState } from 'react';
import { useCancelSubscription } from '@/hooks/queries';

export function useSubscriptionCancel() {
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelNote, setCancelNote] = useState('');
  const cancelSub = useCancelSubscription();

  const handleCancel = () => {
    cancelSub.mutate(undefined, {
      onSuccess: () => {
        setShowCancelModal(false);
        setCancelReason('');
        setCancelNote('');
      },
    });
  };

  return {
    showCancelModal,
    setShowCancelModal,
    cancelReason,
    setCancelReason,
    cancelNote,
    setCancelNote,
    handleCancel,
    isPending: cancelSub.isPending,
  };
}
