import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthState, User } from '@/types/auth';
import type { Entitlements } from '@/types/entitlements';

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      entitlements: null,
      setAuth: (token: string, user: User) => set({ token, user }),
      setUser: (user: User) => set({ user }),
      setEntitlements: (entitlements: Entitlements | null) => set({ entitlements }),
      logout: () => set({ token: null, user: null, entitlements: null }),
    }),
    {
      name: 'augnovo-auth',
      // Bump when the persisted shape changes — mismatching versions cause
      // Zustand to reset to initial state, which is what we want after the
      // action-serialization bug we just fixed.
      version: 3,
      // Only persist the token — user and entitlements are re-fetched fresh
      // by useMe on every page load. Persisting them caused Zustand's replace-mode
      // rehydration to wipe all action functions from the store.
      partialize: (state) => ({
        token: state.token,
      }),
    }
  )
);
