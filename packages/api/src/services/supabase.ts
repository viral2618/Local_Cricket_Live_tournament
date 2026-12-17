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

let warnedOffline = false;
function warnOfflineOnce(reason: string) {
  if (warnedOffline) return;
  warnedOffline = true;
  console.warn(`[AI Studio] Supabase unreachable (${reason}) — falling back to mock empty responses`);
}

function isNetworkError(err: any): boolean {
  const msg = String(err?.message || err?.details || err || '').toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('socket hang up') ||
    msg.includes('failed to fetch')
  );
}

function wrapBuilder(builder: any, isSingle = false): any {
  return new Proxy(builder, {
    get(target, prop) {
      if (prop === 'then') {
        return (onFulfilled?: any, onRejected?: any) =>
          target.then(
            (res: any) => {
              if (res?.error && isNetworkError(res.error)) {
                warnOfflineOnce(res.error.message || 'network error');
                const fallback = { data: isSingle ? null : [], error: null, count: 0 };
                return onFulfilled ? onFulfilled(fallback) : fallback;
              }
              return onFulfilled ? onFulfilled(res) : res;
            },
            (err: any) => {
              if (isNetworkError(err)) {
                warnOfflineOnce(err?.message || 'network error');
                const fallback = { data: isSingle ? null : [], error: null, count: 0 };
                return onFulfilled ? onFulfilled(fallback) : fallback;
              }
              if (onRejected) return onRejected(err);
              throw err;
            }
          );
      }
      const value = Reflect.get(target, prop, target);
      if (typeof value === 'function') {
        return (...args: any[]) => {
          const next = value.apply(target, args);
          if (next && typeof next === 'object' && typeof next.then === 'function') {
            return wrapBuilder(next, isSingle || prop === 'single' || prop === 'maybeSingle');
          }
          return next;
        };
      }
      return value;
    },
  });
}

function createSafeSupabase(): SupabaseClient {
  if (!supabaseUrl || !supabaseKey || !/^https?:\/\//i.test(supabaseUrl)) {
    return createMockSupabase();
  }
  try {
    const client = createClient(supabaseUrl, supabaseKey);
    return new Proxy(client, {
      get(target, prop) {
        if (prop === 'from') {
          return (table: string) => wrapBuilder(target.from(table), false);
        }
        if (prop === 'rpc') {
          return (...args: any[]) => wrapBuilder((target.rpc as any)(...args), false);
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as SupabaseClient;
  } catch {
    return createMockSupabase();
  }
}

export const supabase: SupabaseClient = createSafeSupabase();
