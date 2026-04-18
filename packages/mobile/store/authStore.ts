import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface User { id: string; email: string; role: string; username: string; }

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
      logout: () => set({ token: null, user: null, tokenExpiry: null }),
      isAdmin: () => get().user?.role === 'admin',
      isAuthenticated: () => {
        const { token, tokenExpiry } = get();
        if (!token || !tokenExpiry) return false;
        if (Date.now() > tokenExpiry) {
          set({ token: null, user: null, tokenExpiry: null });
          return false;
        }
        return true;
      },
      setHasHydrated: (val) => set({ _hasHydrated: val }),
    }),
    {
      name: 'cricket-auth',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
