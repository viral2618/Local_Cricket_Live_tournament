'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { supabase } from '@/lib/supabase';

type ClaimState = 'checking' | 'needs-login' | 'claiming' | 'success' | 'error';

export default function ClaimInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [state, setState] = useState<ClaimState>('checking');
  const [message, setMessage] = useState('');
  const [claimedName, setClaimedName] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const redeemToken = useCallback(async () => {
    const cleanToken = (token || '').trim();
    if (!cleanToken) {
      setState('error');
      setMessage('Invite link is missing or malformed.');
      return;
    }

    setState('checking');
    try {
      const { data } = await supabase.auth.getUser();
      const user = data?.user || null;
      if (!user) {
        setState('needs-login');
        return;
      }

      setState('claiming');
      const { data: playerId, error } = await supabase.rpc('claim_invite', {
        p_token: cleanToken,
      });

      if (error) {
        const msg = String(error.message || '');
        setState('error');
        if (/schema cache|PGRST20[25]|does not exist/i.test(msg)) {
          setMessage('Invite verification is not set up in Supabase yet. Please ask the admin to run the player claims SQL migration.');
        } else {
          setMessage(msg || 'This invite link is invalid, expired, or already used.');
        }
        return;
      }

      if (playerId) {
        const { data: playerRow } = await supabase
          .from('players')
          .select('name')
          .eq('id', playerId)
          .maybeSingle();
        if (playerRow?.name) setClaimedName(String(playerRow.name));
      }

      setState('success');
      setMessage('Your player card is now verified and locked to your Google account.');
    } catch (err: any) {
      setState('error');
      setMessage(err?.message || 'Could not redeem invite link.');
    }
  }, [token]);

  useEffect(() => {
    redeemToken();
  }, [redeemToken]);

  const handleGoogleSignIn = async () => {
    if (typeof window === 'undefined') return;
    setAuthBusy(true);
    try {
      const nextPath = `/claim/${encodeURIComponent(token)}`;
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) {
        setState('error');
        setMessage(error.message || 'Could not start Google sign-in.');
        setAuthBusy(false);
      }
    } catch (err: any) {
      setState('error');
      setMessage(err?.message || 'Google sign-in unavailable.');
      setAuthBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto flex min-h-[70vh] w-full max-w-md items-center justify-center px-4 py-12">
        <div className="w-full rounded-3xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-6 text-center shadow-xl sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)]">
            {state === 'success' ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            ) : state === 'error' ? (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--gc-live-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--gc-brand)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2l8 4v6c0 5.25-3.5 9.74-8 11-4.5-1.26-8-5.75-8-11V6l8-4z" />
              </svg>
            )}
          </div>

          <h1 className="mt-4 text-xl font-bold tracking-tight text-[var(--gc-text)]">
            {state === 'success'
              ? claimedName
                ? `${claimedName} Verified`
                : 'Player Card Verified'
              : state === 'error'
              ? 'Could Not Claim Card'
              : state === 'needs-login'
              ? 'Verify with Google'
              : 'Verifying Invite Link…'}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-[var(--gc-text-2)]">
            {state === 'needs-login'
              ? 'Sign in with your Google account to automatically claim this 1-time verified player card invite.'
              : state === 'checking' || state === 'claiming'
              ? 'Checking your invite token and locking the card to your account…'
              : message}
          </p>

          <div className="mt-6 space-y-2.5">
            {state === 'needs-login' && (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-2xl bg-[var(--gc-brand)] px-5 text-sm font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98] disabled:opacity-50"
              >
                {authBusy ? 'Opening Google…' : 'Continue with Google'}
              </button>
            )}

            {state === 'success' && (
              <Link
                href="/profile"
                className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[var(--gc-brand)] px-5 text-sm font-bold text-[var(--gc-brand-on)]"
              >
                Open My Profile
              </Link>
            )}

            {state === 'error' && (
              <button
                type="button"
                onClick={redeemToken}
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-5 text-xs font-bold text-[var(--gc-text)]"
              >
                Try Again
              </button>
            )}

            <Link
              href="/home"
              className="inline-flex h-11 w-full items-center justify-center rounded-2xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
