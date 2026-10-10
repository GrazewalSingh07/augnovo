import { create } from 'zustand';

// The FEATURE a click is about. Which add-on record fulfils it (the real one
// or its £1 test clone) is resolved from the catalog at render time.
export type AddonKey = 'connectors' | 'docsConnector' | 'customDomain';

interface AddonModalState {
  open: boolean;
  addonKey: AddonKey | null;
  projectId: string | null;
  couponCode: string | null;
  openAddon: (opts: { key: AddonKey; projectId?: string | null; couponCode?: string | null }) => void;
  closeAddon: () => void;
}

// Purchase flow for paid add-ons (Sheets connector, per-project custom
// domain). Opened from any gated click and from the API interceptor on a
// 402 ADDON_REQUIRED, the same way the upgrade modal is.
export const useAddonModal = create<AddonModalState>((set) => ({
  open: false,
  addonKey: null,
  projectId: null,
  couponCode: null,
  openAddon: ({ key, projectId = null, couponCode = null }) => set({ open: true, addonKey: key, projectId, couponCode }),
  closeAddon: () => set({ open: false, addonKey: null, projectId: null, couponCode: null }),
}));
