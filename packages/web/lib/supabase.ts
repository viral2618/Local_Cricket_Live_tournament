import { createBrowserClient } from '@supabase/ssr';

const isPlaceholder = (val?: string) =>
  !val || /your-project\.supabase\.co|your-anon-key|placeholder/i.test(val.trim());

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const hasValidConfig =
  !isPlaceholder(supabaseUrl) &&
  !isPlaceholder(supabaseAnonKey) &&
  /^https?:\/\//i.test((supabaseUrl || '').trim());

// createBrowserClient stores PKCE code verifier in cookies (not localStorage)
// so it survives cross-origin redirects from Google -> Supabase -> your app
export const supabase = hasValidConfig
  ? createBrowserClient(supabaseUrl!.trim(), supabaseAnonKey!.trim())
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
