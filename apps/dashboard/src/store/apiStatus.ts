import { create } from 'zustand';

interface ApiStatusState {
  isDown: boolean;
  setDown: (down: boolean) => void;
}

export const useApiStatus = create<ApiStatusState>((set) => ({
  isDown: false,
  setDown: (down) => set({ isDown: down }),
}));
