'use client';

import { useEffect, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';

const resultCache = new Map<string, boolean>();
const inflightCache = new Map<string, Promise<boolean>>();

function checkDeveloperAccess(token: string): Promise<boolean> {
  if (resultCache.has(token)) {
    return Promise.resolve(Boolean(resultCache.get(token)));
  }
  const existing = inflightCache.get(token);
  if (existing) return existing;

  const promise = apiFetch('/api/dev/access', { cache: 'no-store' }, token)
    .then((res) => {
      const ok = Boolean(res?.isDeveloper === true);
      if (resultCache.size > 20) resultCache.clear();
      resultCache.set(token, ok);
      return ok;
    })
    .catch(() => false)
    .finally(() => {
      inflightCache.delete(token);
    });

  inflightCache.set(token, promise);
  return promise;
}

export function useIsDeveloper(): boolean {
  const token = useAuthStore((s) => s.token);
  const tokenExpiry = useAuthStore((s) => s.tokenExpiry);
  const hydrated = useAuthStore((s) => s._hasHydrated);
  const [isDev, setIsDev] = useState(false);

  useEffect(() => {
    if (!hydrated || !token || !tokenExpiry || Date.now() > tokenExpiry) {
      setIsDev(false);
      return;
    }

    const cached = resultCache.get(token);
    if (cached !== undefined) {
      setIsDev(cached);
      return;
    }

    let cancelled = false;
    setIsDev(false);
    void checkDeveloperAccess(token).then((ok) => {
      if (!cancelled) setIsDev(ok);
    });

    return () => {
      cancelled = true;
    };
  }, [hydrated, token, tokenExpiry]);

  return isDev;
}
