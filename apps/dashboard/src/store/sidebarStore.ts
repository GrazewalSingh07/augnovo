import { create } from 'zustand';

// Owns the mobile-drawer state for the sidebar. Any component (TopBar hamburger,
// backdrop overlay, individual NavLink onClick to auto-close) can subscribe.
interface SidebarState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

export const useSidebar = create<SidebarState>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((s) => ({ isOpen: !s.isOpen })),
}));
