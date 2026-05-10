'use client';
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import CricketLogo from '@/components/CricketLogo';

function AuthCompleteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);

  useEffect(() => {
    const token = searchParams.get('token');
    const userRaw = searchParams.get('user');

    if (token && userRaw) {
      try {
        const user = JSON.parse(decodeURIComponent(userRaw));
        setAuth(token, user);
        router.replace('/');
      } catch {
        router.replace('/login?oauth_error=Invalid+session+data');
      }
    } else {
      router.replace('/login?oauth_error=Missing+token');
    }
  }, [searchParams, setAuth, router]);

  return (
    <div className="bg-white/5 border border-white/[0.08] rounded-2xl p-8 flex flex-col gap-4 text-center w-full">
      <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto">
        <svg className="animate-spin text-green-400" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
        </svg>
      </div>
      <p className="text-white font-semibold text-lg">Signing you in...</p>
      <p className="text-zinc-500 text-sm">Just a moment...</p>
    </div>
  );
}

export default function AuthCompletePage() {
  return (
    <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center p-6">
      <div className="w-full max-w-md flex flex-col gap-6 items-center">
        <div className="flex items-center gap-3">
          <CricketLogo size={44} />
          <span className="text-white font-bold text-xl tracking-tight">CricketLive</span>
        </div>
        <Suspense fallback={
          <div className="bg-white/5 border border-white/[0.08] rounded-2xl p-8 flex flex-col gap-4 text-center w-full">
            <div className="w-16 h-16 rounded-full bg-green-500/10 border border-green-500/20 flex items-center justify-center mx-auto">
              <svg className="animate-spin text-green-400" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
              </svg>
            </div>
            <p className="text-white font-semibold text-lg">Signing you in...</p>
          </div>
        }>
          <AuthCompleteInner />
        </Suspense>
      </div>
    </div>
  );
}
