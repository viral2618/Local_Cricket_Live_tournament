import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface User { id: string; email: string; role: string; }

interface AuthStore {
  token: string | null;
  user: User | null;
  tokenExpiry: number | null;
  _hasHydrated: boolean;
  setAuth: (token: string, user: User) => void;
  logout: () => void;
  isAdmin: () => boolean;
  isAuthenticated: () => boolean;
  setHasHydrated: (val: boolean) => void;
}

const TOKEN_TTL = 10 * 24 * 60 * 60 * 1000;

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      tokenExpiry: null,
      _hasHydrated: false,
      setAuth: (token, user) => set({ token, user, tokenExpiry: Date.now() + TOKEN_TTL }),
      logout: () => {
        // Delete FCM tokens from backend + FCM before clearing auth
        const { token } = get();
        if (token && typeof window !== 'undefined') {
          import('../lib/firebase-messaging').then(({ deleteNotificationToken }) => {
            deleteNotificationToken(token).catch(() => {});
          });
        }
        set({ token: null, user: null, tokenExpiry: null });
      },
      isAdmin: () => get().user?.role === 'admin',
      isAuthenticated: () => {
        const { token, tokenExpiry } = get();
        if (!token || !tokenExpiry) return false;
        return Date.now() <= tokenExpiry;
      },
      setHasHydrated: (val) => set({ _hasHydrated: val }),
    }),
    {
      name: 'cricket-auth',
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
