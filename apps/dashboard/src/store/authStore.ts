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
      version: 2,
      // Only persist data fields — never persist the actions. When persist
      // rehydrates from localStorage, functions can be shadowed to undefined
      // and cause "setX is not a function" runtime errors.
      partialize: (state) => ({
        token: state.token,
        user: state.user,
        entitlements: state.entitlements,
      }),
    }
  )
);
