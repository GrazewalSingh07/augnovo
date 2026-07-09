import { create } from 'zustand';
import type { PlanLimitError } from '@/types/entitlements';

interface UpgradeModalState {
  open: boolean;
  reason: PlanLimitError | null;
  openModal: (reason: PlanLimitError) => void;
  closeModal: () => void;
}

export const useUpgradeModal = create<UpgradeModalState>((set) => ({
  open: false,
  reason: null,
  openModal: (reason) => set({ open: true, reason }),
  closeModal: () => set({ open: false, reason: null }),
}));
