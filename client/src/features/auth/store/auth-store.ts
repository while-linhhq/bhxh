import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { disconnectSocket } from '@/services/socket';

export interface AuthUser {
  id: string;
  username: string;
  role: string;
}

interface AuthState {
  /** false until persist đọc xong localStorage — tránh Navigate sai lúc đầu. */
  _hydrated: boolean;
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setAuth: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  logout: () => void;
  isAuthenticated: () => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      _hydrated: false,
      user: null,
      accessToken: null,
      refreshToken: null,

      setAuth: (user, accessToken, refreshToken) => {
        localStorage.setItem('access_token', accessToken);
        localStorage.setItem('refresh_token', refreshToken);
        set({ user, accessToken, refreshToken });
      },

      logout: () => {
        disconnectSocket();
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        set({ user: null, accessToken: null, refreshToken: null });
        window.location.href = '/login';
      },

      isAuthenticated: () => !!get().user && !!get().accessToken,
    }),
    {
      name: 'bhxh-auth',
      partialize: (s) => ({ user: s.user, accessToken: s.accessToken, refreshToken: s.refreshToken }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          console.error('[auth persist]', error);
        }
        // persist có thể gọi callback đồng bộ trong lúc `create()` chưa gán xong `useAuthStore` → TDZ.
        queueMicrotask(() => {
          useAuthStore.setState({ _hydrated: true });
        });
      },
    },
  ),
);
