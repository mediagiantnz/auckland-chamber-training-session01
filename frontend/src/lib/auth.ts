import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  token: string | null;
  email: string | null;
  expiresAt: string | null;
  login: (token: string, email: string, expiresAt: string) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      email: null,
      expiresAt: null,
      login: (token, email, expiresAt) => set({ token, email, expiresAt }),
      logout: () => set({ token: null, email: null, expiresAt: null }),
    }),
    {
      name: 'contentforge-auth',
    },
  ),
);

export function getAuthToken(): string | null {
  return useAuth.getState().token;
}
