import { createBrowserClient } from '@supabase/ssr';

// createBrowserClient stores PKCE code verifier in cookies (not localStorage)
// so it survives cross-origin redirects from Google → Supabase → your app
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export function getSupabase() {
  return supabase;
}
