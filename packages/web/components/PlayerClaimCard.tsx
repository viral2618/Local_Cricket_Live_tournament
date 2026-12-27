'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface ClaimablePlayer {
  id: string;
  name: string;
  user_id: string | null;
}

export default function PlayerClaimCard() {
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState<ClaimablePlayer | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Dispute state
  const [showDispute, setShowDispute] = useState(false);
  const [playersList, setPlayersList] = useState<ClaimablePlayer[]>([]);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [disputeNote, setDisputeNote] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase.auth.getUser();
      const user = data?.user || null;
      if (!user) {
        setAuthUserId(null);
        setAuthEmail(null);
        setClaimed(null);
        return;
      }
      setAuthUserId(user.id);
      setAuthEmail(user.email || null);

      const { data: rows } = await supabase
        .from('players')
        .select('id, name, user_id')
        .eq('user_id', user.id)
        .limit(1);

      setClaimed(Array.isArray(rows) && rows.length > 0 ? (rows[0] as ClaimablePlayer) : null);
    } catch {
      // Supabase may not be configured in local preview
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleGoogleSignIn = async () => {
    if (typeof window === 'undefined') return;
    setErrorMsg('');
    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(window.location.pathname)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) setErrorMsg(error.message || 'Could not start Google sign-in.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoClaim = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setBusy(true);
    try {
      const { data: playerId, error } = await supabase.rpc('claim_by_email');
      if (error) {
        setErrorMsg(error.message || 'Could not verify card automatically.');
        return;
      }
      if (!playerId) {
        setStatusMsg(
          'No roster card matched your Google email yet. Ask the organiser for a 1-time invite link, or file a dispute below.'
        );
        return;
      }
      setStatusMsg('Player card verified automatically with your Google email.');
      await loadState();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const openDisputeForm = async () => {
    setShowDispute((v) => !v);
    setErrorMsg('');
    setStatusMsg('');
    if (playersList.length === 0) {
      try {
        const { data } = await supabase
          .from('players')
          .select('id, name, user_id')
          .order('name', { ascending: true })
          .limit(200);
        if (Array.isArray(data)) setPlayersList(data as ClaimablePlayer[]);
      } catch {
        // leave empty
      }
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayerId || submittingDispute) return;
    setSubmittingDispute(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const { error } = await supabase.rpc('file_dispute', {
        p_player: selectedPlayerId,
        p_note: disputeNote.trim() || 'Requesting card ownership review.',
      });
      if (error) {
        setErrorMsg(
          error.message?.includes('duplicate')
            ? 'You already filed a dispute for this player card.'
            : error.message || 'Could not submit dispute.'
        );
        return;
      }
      setStatusMsg('Dispute sent to the developer review queue.');
      setDisputeNote('');
      setSelectedPlayerId('');
      setShowDispute(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not submit dispute.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  if (loading) {
    return (
      <div className="mt-4 h-16 animate-pulse rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)]" />
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-[var(--gc-text)]">
            Verified Player Card (Google)
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--gc-text-3)]">
            {claimed
              ? `Verified as ${claimed.name}`
              : authEmail
              ? `Signed in: ${authEmail}`
              : 'Auto-verify with your Google email — 1 account, 1 card.'}
          </p>
        </div>
        {claimed && (
          <span className="shrink-0 rounded-full border border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--gc-green-ink)]">
            Verified
          </span>
        )}
      </div>

      {errorMsg && (
        <p className="mt-2.5 rounded-lg border border-[var(--gc-live)]/35 bg-[var(--gc-live-tint)] px-2.5 py-2 text-[11.5px] text-[var(--gc-live-ink)]" role="alert">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p className="mt-2.5 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-2.5 py-2 text-[11.5px] text-[var(--gc-text-2)]" role="status">
          {statusMsg}
        </p>
      )}

      {!authUserId ? (
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="mt-3 inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-[var(--gc-brand)] px-4 text-xs font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? 'Opening Google…' : 'Continue with Google to Verify'}
        </button>
      ) : !claimed ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleAutoClaim}
            disabled={busy}
            className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-xl bg-[var(--gc-brand)] px-3.5 text-xs font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? 'Checking roster…' : 'Auto-Verify with Google Email'}
          </button>
          <button
            type="button"
            onClick={openDisputeForm}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
          >
            {showDispute ? 'Close' : 'Dispute'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openDisputeForm}
          className="mt-2.5 cursor-pointer text-[11px] font-medium text-[var(--gc-text-3)] underline hover:text-[var(--gc-text)]"
        >
          {showDispute ? 'Cancel dispute' : 'Wrong card? File a dispute'}
        </button>
      )}

      {showDispute && authUserId && (
        <form onSubmit={handleSubmitDispute} className="mt-3 space-y-2.5 border-t border-[var(--gc-border)] pt-3">
          <select
            value={selectedPlayerId}
            onChange={(e) => setSelectedPlayerId(e.target.value)}
            required
            className="h-10 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-3 text-xs text-[var(--gc-text)] focus:border-[var(--gc-brand)] focus:outline-none"
          >
            <option value="">Select player card…</option>
            {playersList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.user_id ? '(Claimed)' : '(Unclaimed)'}
              </option>
            ))}
          </select>
          <textarea
            value={disputeNote}
            onChange={(e) => setDisputeNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Short note (e.g. team name, match date)"
            className="w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-3 py-2 text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!selectedPlayerId || submittingDispute}
            className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] text-xs font-bold text-[var(--gc-text)] disabled:opacity-45"
          >
            {submittingDispute ? 'Submitting…' : 'Send to Dev Review'}
          </button>
        </form>
      )}
    </div>
  );
}
