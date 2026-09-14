import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface ClientAuth {
  token: string | null;
  client: { id: string; name: string; email: string; projects: string[] } | null;
  login: (token: string, client: any) => void;
  logout: () => void;
}

export const useClientAuthStore = create<ClientAuth>()(
  persist(
    (set) => ({
      token: null,
      client: null,
      login: (token, client) => set({ token, client }),
      logout: () => set({ token: null, client: null }),
    }),
    { name: 'client-auth' }
  )
);
