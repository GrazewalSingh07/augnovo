import { create } from 'zustand';

export type AddonKey = 'connectors' | 'customDomain';

interface AddonModalState {
  open: boolean;
  addonKey: AddonKey | null;
  projectId: string | null;
  openAddon: (opts: { key: AddonKey; projectId?: string | null }) => void;
  closeAddon: () => void;
}

// Purchase flow for paid add-ons (Sheets connector, per-project custom
// domain). Opened from any gated click and from the API interceptor on a
// 402 ADDON_REQUIRED, the same way the upgrade modal is.
export const useAddonModal = create<AddonModalState>((set) => ({
  open: false,
  addonKey: null,
  projectId: null,
  openAddon: ({ key, projectId = null }) => set({ open: true, addonKey: key, projectId }),
  closeAddon: () => set({ open: false, addonKey: null, projectId: null }),
}));
