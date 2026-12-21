export type SplashTheme = 'dusk' | 'daylight';

export const SPLASH_THEME_KEY = 'gc-splash-theme';

export function readSplashTheme(): SplashTheme {
  if (typeof window === 'undefined') return 'dusk';
  try {
    const saved = localStorage.getItem(SPLASH_THEME_KEY);
    if (saved === 'daylight' || saved === 'dusk') return saved;
  } catch { /* ignore storage errors */ }
  return 'dusk';
}

export function applySplashTheme(theme: SplashTheme): void {
  try {
    localStorage.setItem(SPLASH_THEME_KEY, theme);
    window.dispatchEvent(new CustomEvent('gc-splash-theme-change', { detail: theme }));
  } catch { /* ignore storage errors */ }
}

export function previewSplashScreen(theme?: SplashTheme): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gc-splash-preview', { detail: theme ?? readSplashTheme() }));
}

export async function fetchPublicSplashTheme(): Promise<SplashTheme | null> {
  try {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const res = await fetch(`${API}/api/admin/settings/public`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.splash_theme === 'daylight' || data?.splash_theme === 'dusk') {
      applySplashTheme(data.splash_theme);
      return data.splash_theme;
    }
  } catch { /* offline / API unreachable */ }
  return null;
}
