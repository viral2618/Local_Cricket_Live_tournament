import { createBrowserClient } from '@supabase/ssr';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// createBrowserClient stores PKCE code verifier in cookies (not localStorage)
// so it survives cross-origin redirects from Google -> Supabase -> your app
export const supabase =
  supabaseUrl && supabaseAnonKey
    ? createBrowserClient(supabaseUrl, supabaseAnonKey)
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
