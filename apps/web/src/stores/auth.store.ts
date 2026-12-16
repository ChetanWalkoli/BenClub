import { create } from 'zustand';
import type { User } from '../types/api';
import * as authService from '../features/auth/services/auth.service';
import { ApiClientError } from '../lib/api-client';

interface AuthState {
  user: User | null;
  status: 'idle' | 'loading' | 'authenticated' | 'unauthenticated';
  initialize: () => Promise<void>;
  setUser: (user: User | null) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: 'idle',
  initialize: async () => {
    set({ status: 'loading' });
    try {
      const user = await authService.getCurrentUser();
      set({ user, status: 'authenticated' });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        set({ user: null, status: 'unauthenticated' });
        return;
      }
      set({ user: null, status: 'unauthenticated' });
    }
  },
  setUser: (user) => {
    set({ user, status: user ? 'authenticated' : 'unauthenticated' });
  },
  logout: async () => {
    try {
      await authService.logout();
    } finally {
      set({ user: null, status: 'unauthenticated' });
    }
  },
}));
