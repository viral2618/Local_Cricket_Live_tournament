import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

function createMockSupabase(): any {
  console.warn('[AI Studio] Supabase env vars not set — using mock client');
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

export const supabase: SupabaseClient =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : createMockSupabase();
