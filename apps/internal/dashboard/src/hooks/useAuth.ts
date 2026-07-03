import { create } from 'zustand';

interface AuthState {
  token: string | null;
  admin: { id: string; name: string; username: string } | null;
  login: (token: string, admin: AuthState['admin']) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  token: localStorage.getItem('internal-token'),
  admin: null,
  login: (token, admin) => {
    localStorage.setItem('internal-token', token);
    set({ token, admin });
  },
  logout: () => {
    localStorage.removeItem('internal-token');
    set({ token: null, admin: null });
  },
}));
