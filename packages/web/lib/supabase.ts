import { createBrowserClient } from '@supabase/ssr';

const isPlaceholder = (val?: string) =>
  !val || /your-project\.supabase\.co|your-anon-key|placeholder/i.test(val.trim());

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const hasValidConfig =
  !isPlaceholder(supabaseUrl) &&
  !isPlaceholder(supabaseAnonKey) &&
  /^https?:\/\//i.test((supabaseUrl || '').trim());

const isHttps =
  typeof window !== 'undefined' ? window.location.protocol === 'https:' : true;

// createBrowserClient stores PKCE code verifier in cookies (not localStorage)
// so it survives cross-origin redirects from Google -> Supabase -> our app.
// Use unpartitioned SameSite=None; Secure on HTTPS so the iframe and OAuth popup
// share the same PKCE cookie jar.
export const supabase = hasValidConfig
  ? createBrowserClient(supabaseUrl!.trim(), supabaseAnonKey!.trim(), {
      cookieOptions: {
        path: '/',
        sameSite: isHttps ? 'none' : 'lax',
        secure: isHttps,
      },
    })
  : ({
        auth: {
          signInWithOAuth: async () => ({
            data: { provider: 'google', url: '' },
            error: new Error('Supabase is not configured'),
          }),
          getUser: async () => ({ data: { user: null }, error: null }),
          exchangeCodeForSession: async () => ({
            data: { session: null, user: null },
            error: new Error('Supabase is not configured'),
          }),
        },
      } as any);

export function getSupabase() {
  return supabase;
}
