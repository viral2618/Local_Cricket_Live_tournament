'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export default function AuthCallbackPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [error, setError] = useState('');

  useEffect(() => {
    async function handleCallback() {
      // Try exchangeCodeForSession first (PKCE flow)
      const code = new URLSearchParams(window.location.search).get('code');
      if (code) {
        const { data, error: codeError } = await supabase.auth.exchangeCodeForSession(code);
        if (!codeError && data.session?.access_token) {
          return finishLogin(data.session.access_token);
        }
      }

      // Fallback: hash fragment flow (#access_token=...)
      const hash = window.location.hash;
      if (hash) {
        // Let Supabase parse the hash
        await new Promise((r) => setTimeout(r, 500));
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token) {
        return finishLogin(session.access_token);
      }

      setError('OAuth failed. No session found.');
    }

    async function finishLogin(access_token: string) {
      try {
        const { token, user } = await apiFetch('/api/auth/oauth/google', {
          method: 'POST',
          body: JSON.stringify({ access_token }),
        });
        setAuth(token, user);
        router.push('/');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'OAuth login failed');
      }
    }

    handleCallback();
  }, [router, setAuth]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950">
      <div className="text-center">
        {error ? (
          <>
            <p className="text-red-400 mb-4">{error}</p>
            <button onClick={() => router.push('/login')} className="text-green-400 hover:underline text-sm">
              Back to Sign In
            </button>
          </>
        ) : (
          <p className="text-zinc-400 animate-pulse">Completing sign in...</p>
        )}
      </div>
    </div>
  );
}
