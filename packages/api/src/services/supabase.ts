import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function isPlaceholder(val?: string | null): boolean {
  if (!val) return true;
  const v = val.trim();
  if (!v) return true;
  return /your-project\.supabase\.co|your-service-role-key|your-anon-key|your-api\.up\.railway\.app|yourdomain\.com|^<.*>$/i.test(v);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

const urlInvalid = isPlaceholder(supabaseUrl) || !/^https?:\/\//i.test((supabaseUrl || '').trim());
const keyInvalid = isPlaceholder(supabaseKey);

export const isSupabaseConfigured = !urlInvalid && !keyInvalid;
export const supabaseConfigIssue = isSupabaseConfigured
  ? null
  : [
      urlInvalid ? 'SUPABASE_URL is missing or still a placeholder' : null,
      keyInvalid ? 'SUPABASE_SERVICE_KEY is missing or still a placeholder' : null,
    ].filter(Boolean).join('; ');

function createMockSupabase(): any {
  console.warn(`[DB] Supabase not configured (${supabaseConfigIssue || 'missing env vars'}) — using safe empty fallback client`);
  const makeBuilder = (isSingle = false): any => {
    const result = { data: isSingle ? null : [], error: null, count: 0 };
    const builder: any = new Proxy(
      () => {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (v: any) => void) => resolve(result);
          }
          if (prop === 'single' || prop === 'maybeSingle') {
            return () => makeBuilder(true);
          }
          return () => builder;
        },
      }
    );
    return builder;
  };

  return {
    from: () => makeBuilder(false),
    rpc: async () => ({ data: null, error: null }),
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: { message: 'Supabase storage not configured' } }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
    },
  };
}

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl!.trim(), supabaseKey!.trim())
  : createMockSupabase();
