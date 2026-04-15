'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import CricketLogo from '@/components/CricketLogo';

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
    <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center p-6">
      <div className="w-full max-w-md flex flex-col gap-6 items-center">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center">
            <CricketLogo size={44} />
          </div>
          <span className="text-white font-bold text-xl tracking-tight">CricketLive</span>
        </div>
        <div className="bg-white/5 border border-white/8 rounded-2xl p-8 flex flex-col gap-4 text-center w-full">
          {error ? (
            <>
              <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
              </div>
              <p className="text-red-400 text-sm">{error}</p>
              <button onClick={() => router.push('/login')} className="w-full py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-medium hover:bg-white/10 transition-all">
                Back to Sign In
              </button>
            </>
          ) : (
            <>
              <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto">
                <svg className="animate-spin text-green-400" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
              </div>
              <p className="text-white font-semibold text-lg">Completing sign in...</p>
              <p className="text-zinc-500 text-sm">Please wait a moment...</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
