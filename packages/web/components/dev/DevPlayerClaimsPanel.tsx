'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { DevPanel } from './DevPanel';

interface TeamRow {
  id: string;
  name: string;
}

interface PlayerRow {
  id: string;
  name: string;
  user_id: string | null;
  team_id?: string | null;
}

interface DisputeRow {
  id: number;
  player_id: string;
  user_id: string;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected';
}

interface PaymentFlagRow {
  id: number;
  player_id: string;
  reason: string;
  resolved: boolean;
}

interface PendingClaimRequest {
  userId?: string;
  email?: string;
  name: string;
  slug: string;
  note?: string;
  status?: string;
  requestedAt?: string;
}

interface PendingUnlockRequest {
  id: string;
  email?: string;
  playerName?: string;
  slug?: string;
  cardStyle?: string;
  amountInr?: number;
  utr?: string;
  requestedAt?: string;
}

export function DevPlayerClaimsPanel({
  authToken,
  devToken,
}: { authToken?: string; devToken?: string } = {}) {
  const storeToken = useAuthStore((s) => s.token);
  const apiToken = authToken || storeToken || '';
  const devHeaders: Record<string, string> | undefined = devToken
    ? { 'X-Dev-Token': devToken }
    : undefined;

  // 1) Profile Scorecard Claim & Card Unlock Requests (API / Redis queue)
  const [apiLoading, setApiLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [claimRequests, setClaimRequests] = useState<PendingClaimRequest[]>([]);
  const [unlockRequests, setUnlockRequests] = useState<PendingUnlockRequest[]>([]);

  // 2) Supabase Google Verification, 1-Time Invite Links & Disputes queue
  const [checking, setChecking] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [flags, setFlags] = useState<PaymentFlagRow[]>([]);
  const [query, setQuery] = useState('');
  const [inviteUrls, setInviteUrls] = useState<Record<string, string>>({});
  const [copiedPlayerId, setCopiedPlayerId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkCopied, setBulkCopied] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadApiRequests = useCallback(async () => {
    setApiLoading(true);
    setApiError('');
    if (!apiToken) {
      setClaimRequests([]);
      setUnlockRequests([]);
      setApiLoading(false);
      return;
    }
    try {
      const [claimRes, unlockRes] = await Promise.all([
        apiFetch('/api/growth/claim-requests', { cache: 'no-store', headers: devHeaders }, apiToken).catch((e) => ({
          __err: e?.message || 'Failed to load scorecard claim requests.',
        })),
        apiFetch('/api/growth/card-unlock-requests', { cache: 'no-store', headers: devHeaders }, apiToken).catch((e) => ({
          __err: e?.message || 'Failed to load card unlock requests.',
        })),
      ]);

      const errs: string[] = [];
      if ((claimRes as any)?.__err) errs.push((claimRes as any).__err);
      else setClaimRequests(Array.isArray(claimRes?.requests) ? claimRes.requests : []);

      if ((unlockRes as any)?.__err) errs.push((unlockRes as any).__err);
      else setUnlockRequests(Array.isArray(unlockRes?.requests) ? unlockRes.requests : []);

      if (errs.length > 0) setApiError(errs.join(' · '));
    } catch (e: any) {
      setApiError(e?.message || 'Could not load pending requests.');
    } finally {
      setApiLoading(false);
    }
  }, [apiToken, devToken]);

  const loadSupabaseData = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData?.user || null;
      setAuthEmail(user?.email || null);
      if (!user) {
        setIsSuperAdmin(false);
        return;
      }

      const { data: superOk, error: rpcErr } = await supabase.rpc('is_super_admin');
      if (rpcErr) {
        const msg = String(rpcErr.message || '');
        setError(
          /schema cache|PGRST20[25]|does not exist/i.test(msg)
            ? 'Run packages/api/migrations/20261227_player_claims_and_verification.sql in Supabase SQL Editor, then refresh.'
            : msg || 'Could not verify super_admin status.'
        );
        setIsSuperAdmin(false);
        return;
      }

      const allowed = Boolean(superOk);
      setIsSuperAdmin(allowed);
      if (!allowed) return;

      const [pRes, tRes, dRes, fRes] = await Promise.all([
        supabase.from('players').select('id, name, user_id, team_id').order('name', { ascending: true }).limit(300),
        supabase.from('teams').select('id, name').order('name', { ascending: true }).limit(100),
        supabase.from('disputes').select('id, player_id, user_id, note, status').order('id', { ascending: false }).limit(100),
        supabase.from('payment_flags').select('id, player_id, reason, resolved').order('id', { ascending: false }).limit(100),
      ]);

      const queryErrors: string[] = [];
      if (pRes.error) queryErrors.push(`players: ${pRes.error.message}`);
      if (dRes.error) queryErrors.push(`disputes: ${dRes.error.message}`);
      if (fRes.error) queryErrors.push(`payment_flags: ${fRes.error.message}`);
      if (queryErrors.length > 0) setError(queryErrors.join(' · '));

      if (Array.isArray(pRes.data)) setPlayers(pRes.data as PlayerRow[]);
      if (!tRes.error && Array.isArray(tRes.data)) setTeams(tRes.data as TeamRow[]);
      if (Array.isArray(dRes.data)) setDisputes(dRes.data as DisputeRow[]);
      if (Array.isArray(fRes.data)) setFlags(fRes.data as PaymentFlagRow[]);
    } catch (err: any) {
      setError(err?.message || 'Supabase claims load failed.');
    } finally {
      setChecking(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadApiRequests(), loadSupabaseData()]);
  }, [loadApiRequests, loadSupabaseData]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleReviewClaim = async (req: PendingClaimRequest, action: 'approve' | 'reject') => {
    setBusyKey(`claim:${req.slug}`);
    setApiError('');
    setNotice('');
    try {
      await apiFetch(
        `/api/growth/claim-requests/${encodeURIComponent(req.slug)}/review`,
        { method: 'POST', headers: devHeaders, body: JSON.stringify({ action }) },
        apiToken
      );
      setNotice(
        action === 'approve'
          ? `Approved player claim for "${req.name}".`
          : `Rejected player claim for "${req.name}".`
      );
      await loadApiRequests();
    } catch (err: any) {
      setApiError(err?.message || 'Could not review player claim.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkGenerateInvites = async () => {
    const targets = filteredPlayers.filter((p) => !p.user_id && !inviteUrls[p.id]);
    const alreadyReady = filteredPlayers.filter((p) => !p.user_id && inviteUrls[p.id]).length;
    if (targets.length === 0) {
      if (alreadyReady > 0) {
        setNotice(`All ${alreadyReady} unclaimed invite links in this selection are already ready below.`);
      } else {
        setNotice('No unclaimed players left in this selection.');
      }
      return;
    }

    setBulkBusy(true);
    setBulkProgress({ done: 0, total: targets.length });
    setError('');
    setNotice('');
    const created: Record<string, string> = {};
    const failed: string[] = [];
    let done = 0;

    try {
      const origin = window.location.origin;
      const BATCH_SIZE = 5;
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        const batch = targets.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (player) => {
            try {
              const { data: rawToken, error: err } = await supabase.rpc('create_invite', {
                p_player: player.id,
              });
              if (err || !rawToken) {
                failed.push(player.name);
              } else {
                created[player.id] = `${origin}/claim/${rawToken}`;
              }
            } catch {
              failed.push(player.name);
            } finally {
              done += 1;
              setBulkProgress({ done, total: targets.length });
            }
          })
        );
      }

      if (Object.keys(created).length > 0) {
        setInviteUrls((prev) => ({ ...prev, ...created }));
      }

      const okCount = Object.keys(created).length;
      if (failed.length > 0) {
        setError(`Could not generate links for ${failed.length} player(s): ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}`);
      }
      if (okCount > 0) {
        setNotice(`Generated ${okCount} 1-time invite link${okCount === 1 ? '' : 's'}! Copy or share on WhatsApp below.`);
      }
    } finally {
      setBulkBusy(false);
      setBulkProgress(null);
    }
  };

  const copyText = async (text: string, onSuccess?: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess?.();
    } catch {
      setError('Clipboard blocked — please select and copy the text manually.');
    }
  };

  const handleReviewUnlock = async (req: PendingUnlockRequest, action: 'approve' | 'reject') => {
    setBusyKey(`unlock:${req.id}`);
    setApiError('');
    setNotice('');
    try {
      await apiFetch(
        '/api/growth/card-unlock-requests/review',
        { method: 'POST', headers: devHeaders, body: JSON.stringify({ id: req.id, action }) },
        apiToken
      );
      setNotice(
        action === 'approve'
          ? `Approved ₹${req.amountInr ?? ''} card unlock for "${req.playerName || req.slug}".`
          : `Rejected card unlock for "${req.playerName || req.slug}".`
      );
      await loadApiRequests();
    } catch (err: any) {
      setApiError(err?.message || 'Could not review card unlock.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleGoogleLogin = async () => {
    if (typeof window === 'undefined') return;
    setError('');
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/dev')}`;
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (err) setError(err.message);
  };

  const handleCreateInvite = async (player: PlayerRow) => {
    setBusyKey(`inv:${player.id}`);
    setError('');
    setNotice('');
    try {
      const { data: rawToken, error: err } = await supabase.rpc('create_invite', {
        p_player: player.id,
      });
      if (err || !rawToken) {
        setError(err?.message || 'Failed to generate invite link.');
        return;
      }
      const url = `${window.location.origin}/claim/${rawToken}`;
      setInviteUrls((prev) => ({ ...prev, [player.id]: url }));
      try {
        await navigator.clipboard.writeText(url);
        setCopiedPlayerId(player.id);
        setNotice(`1-time invite link copied for ${player.name} (valid 3 days).`);
        window.setTimeout(() => setCopiedPlayerId((cur) => (cur === player.id ? null : cur)), 2500);
      } catch {
        setNotice(`Invite link ready for ${player.name} — copy it below.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Invite link error.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleResolveDispute = async (id: number, approve: boolean) => {
    setBusyKey(`dispute:${id}`);
    setError('');
    setNotice('');
    try {
      const { error: err } = await supabase.rpc('resolve_dispute', {
        p_id: id,
        p_approve: approve,
      });
      if (err) {
        setError(err.message || 'Could not resolve dispute.');
        return;
      }
      setNotice(approve ? 'Dispute approved and card transferred.' : 'Dispute rejected.');
      await loadSupabaseData();
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve dispute.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleResolveFlag = async (id: number) => {
    setBusyKey(`flag:${id}`);
    setError('');
    setNotice('');
    try {
      const { error: err } = await supabase
        .from('payment_flags')
        .update({ resolved: true })
        .eq('id', id);
      if (err) {
        setError(err.message || 'Could not resolve payment flag.');
        return;
      }
      setNotice('Payment flag marked resolved.');
      await loadSupabaseData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update flag.');
    } finally {
      setBusyKey(null);
    }
  };

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const teamMap = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);
  const hasUnassignedPlayers = useMemo(
    () => players.some((p) => !p.team_id || !teamMap.has(p.team_id)),
    [players, teamMap]
  );

  const filteredPlayers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) => {
      if (selectedTeamId === '__unassigned__') {
        if (p.team_id && teamMap.has(p.team_id)) return false;
      } else if (selectedTeamId !== 'all') {
        if (p.team_id !== selectedTeamId) return false;
      }
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [players, query, selectedTeamId, teamMap]);

  const unclaimedInScope = useMemo(
    () => filteredPlayers.filter((p) => !p.user_id),
    [filteredPlayers]
  );
  const readyInScope = useMemo(
    () => unclaimedInScope.filter((p) => Boolean(inviteUrls[p.id])),
    [unclaimedInScope, inviteUrls]
  );
  const missingInScopeCount = unclaimedInScope.length - readyInScope.length;

  const formatTeamLines = useCallback(
    (rows: PlayerRow[]) => {
      const counts = new Map<string, number>();
      for (const r of rows) {
        const key = r.name.trim().toLowerCase();
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      const seen = new Map<string, number>();
      return rows.map((r) => {
        const key = r.name.trim().toLowerCase();
        const total = counts.get(key) || 0;
        let label = r.name;
        if (total > 1) {
          const n = (seen.get(key) || 0) + 1;
          seen.set(key, n);
          label = `${r.name} #${n}`;
        }
        return `• ${label}: ${inviteUrls[r.id]}`;
      });
    },
    [inviteUrls]
  );

  const { bulkWhatsappMessage, perTeamWhatsappMessages } = useMemo(() => {
    if (readyInScope.length === 0) {
      return { bulkWhatsappMessage: '', perTeamWhatsappMessages: [] as Array<{ key: string; teamName: string; count: number; text: string; waHref: string }> };
    }

    const grouped = new Map<string, { teamName: string; rows: PlayerRow[] }>();
    for (const p of readyInScope) {
      const key = p.team_id && teamMap.has(p.team_id) ? p.team_id : '__other__';
      const teamName = key === '__other__' ? 'Players' : (teamMap.get(key) || 'Players');
      const existing = grouped.get(key);
      if (existing) existing.rows.push(p);
      else grouped.set(key, { teamName, rows: [p] });
    }

    const header =
      '🏏 *Claim Your GullyCast Player Card!*\n' +
      'Apne naam ke aage wale link par click karke Google se sign in karo & apna verified card claim karo (1-time link, 3 days valid):';

    const groups = Array.from(grouped.entries()).sort((a, b) => a[1].teamName.localeCompare(b[1].teamName));
    const sections: string[] = [];
    const perTeam: Array<{ key: string; teamName: string; count: number; text: string; waHref: string }> = [];

    for (const [key, g] of groups) {
      const lines = formatTeamLines(g.rows);
      const section = `*${g.teamName}*\n${lines.join('\n')}`;
      sections.push(section);
      const teamMsg = `${header}\n\n${section}`;
      perTeam.push({
        key,
        teamName: g.teamName,
        count: g.rows.length,
        text: teamMsg,
        waHref: `https://wa.me/?text=${encodeURIComponent(teamMsg)}`,
      });
    }

    return {
      bulkWhatsappMessage: `${header}\n\n${sections.join('\n\n')}`,
      perTeamWhatsappMessages: perTeam,
    };
  }, [readyInScope, teamMap, formatTeamLines]);

  const bulkWaDirectSafe = bulkWhatsappMessage.length > 0 && bulkWhatsappMessage.length <= 2800;
  const pendingDisputes = disputes.filter((d) => d.status === 'pending');
  const openFlags = flags.filter((f) => !f.resolved);
  const totalPending = claimRequests.length + unlockRequests.length + pendingDisputes.length;

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {/* ── Panel 1: Scorecard Claim Requests & Card Unlock Payments (from /profile) ── */}
      <DevPanel
        kicker="API Queue · /profile Requests"
        title="Pending Verification & Unlock Requests"
        meta={`${totalPending} pending`}
        metaTone={totalPending > 0 ? 'amber' : 'emerald'}
        rightSlot={
          <button
            type="button"
            onClick={() => void loadAll()}
            className="cursor-pointer rounded-md border border-white/[0.12] bg-[#131319] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-white/[0.22]"
          >
            Refresh All
          </button>
        }
      >
        {apiError && (
          <div className="mb-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {apiError}
          </div>
        )}

        {apiLoading ? (
          <p className="py-5 text-center text-xs text-zinc-400">Loading pending requests…</p>
        ) : (
          <div className="space-y-5">
            {/* Scorecard Name Claims */}
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Scorecard Player Claims ({claimRequests.length})
              </h4>
              {claimRequests.length === 0 ? (
                <p className="rounded-lg border border-dashed border-white/[0.1] bg-[#07080b] px-4 py-4 text-xs text-zinc-500">
                  No pending scorecard name claims right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {claimRequests.map((req) => (
                    <div
                      key={req.slug}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#07080b] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100">{req.name}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {req.email || req.userId || 'Unknown user'}
                          {req.requestedAt ? ` · ${new Date(req.requestedAt).toLocaleString()}` : ''}
                        </p>
                        {req.note && <p className="mt-0.5 text-[11px] text-zinc-500">{req.note}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={busyKey === `claim:${req.slug}`}
                          onClick={() => handleReviewClaim(req, 'approve')}
                          className="cursor-pointer rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `claim:${req.slug}`}
                          onClick={() => handleReviewClaim(req, 'reject')}
                          className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-300 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card Unlock UTR Payments */}
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Card Unlock Payments ({unlockRequests.length})
              </h4>
              {unlockRequests.length === 0 ? (
                <p className="rounded-lg border border-dashed border-white/[0.1] bg-[#07080b] px-4 py-4 text-xs text-zinc-500">
                  No pending card unlock payments right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {unlockRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#07080b] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100">
                          {req.playerName || req.slug} · {req.cardStyle} · ₹{req.amountInr ?? 0}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          UTR: <span className="font-mono text-zinc-200">{req.utr || '—'}</span>
                          {req.email ? ` · ${req.email}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={busyKey === `unlock:${req.id}`}
                          onClick={() => handleReviewUnlock(req, 'approve')}
                          className="cursor-pointer rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `unlock:${req.id}`}
                          onClick={() => handleReviewUnlock(req, 'reject')}
                          className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-300 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DevPanel>

      {/* ── Panel 2: Supabase Super Admin — Google Verification, Invites & Disputes ── */}
      <DevPanel
        kicker="Supabase · Super Admin"
        title="1-Time Invite Links & Card Disputes"
        meta={isSuperAdmin ? 'Unlocked' : 'Locked'}
        metaTone={isSuperAdmin ? 'emerald' : 'amber'}
        rightSlot={
          <button
            type="button"
            onClick={() => void loadSupabaseData()}
            className="cursor-pointer rounded-md border border-white/[0.12] bg-[#131319] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-white/[0.22]"
          >
            Refresh
          </button>
        }
      >
        {error && (
          <div className="mb-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {checking ? (
          <p className="py-6 text-center text-xs text-zinc-400">Checking Supabase super-admin session…</p>
        ) : !authEmail ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#07080b] p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-zinc-100">Sign in with your Google super-admin account</p>
              <p className="mt-0.5 text-xs text-zinc-400">
                Unlocks Supabase 1-time invite link generator and disputes review queue.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="cursor-pointer rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300"
            >
              Sign in with Google
            </button>
          </div>
        ) : !isSuperAdmin ? (
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            <p className="font-semibold">
              Signed in as {authEmail}, but this account is not yet in <code>private.super_admins</code>.
            </p>
            <p className="text-amber-100/80">Run this once in Supabase SQL Editor:</p>
            <pre className="overflow-x-auto rounded bg-black/50 p-2.5 font-mono text-[11px] text-zinc-100">
{`insert into private.super_admins
select id from auth.users where email = '${authEmail}';`}
            </pre>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Disputes Queue */}
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Pending Disputes ({pendingDisputes.length})
              </h4>
              {pendingDisputes.length === 0 ? (
                <p className="rounded-lg border border-dashed border-white/[0.1] bg-[#07080b] px-4 py-4 text-xs text-zinc-500">
                  No pending disputes right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {pendingDisputes.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#07080b] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100">
                          {playerMap.get(d.player_id) || d.player_id}
                        </p>
                        {d.note && <p className="mt-0.5 text-[11px] text-zinc-400">{d.note}</p>}
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-600">user: {d.user_id}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={busyKey === `dispute:${d.id}`}
                          onClick={() => handleResolveDispute(d.id, true)}
                          className="cursor-pointer rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `dispute:${d.id}`}
                          onClick={() => handleResolveDispute(d.id, false)}
                          className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-300 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Flags */}
            {openFlags.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Open Payment Flags ({openFlags.length})
                </h4>
                <div className="space-y-2">
                  {openFlags.map((f) => (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100">
                          {playerMap.get(f.player_id) || f.player_id}
                        </p>
                        <p className="text-[11px] text-amber-200/80">{f.reason}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey === `flag:${f.id}`}
                        onClick={() => handleResolveFlag(f.id)}
                        className="cursor-pointer rounded-md border border-white/[0.15] bg-[#131319] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 disabled:opacity-50"
                      >
                        Mark Resolved
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Players & 1-Time Invite Generator */}
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Players &amp; 1-Time Invite Links ({filteredPlayers.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  {teams.length > 0 && (
                    <select
                      aria-label="Filter players by team"
                      value={selectedTeamId}
                      onChange={(e) => setSelectedTeamId(e.target.value)}
                      className="h-8 rounded-md border border-white/[0.12] bg-[#07080b] px-2.5 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
                    >
                      <option value="all">
                        All Teams ({players.filter((p) => !p.user_id).length} unclaimed)
                      </option>
                      {teams.map((t) => {
                        const cnt = players.filter((p) => p.team_id === t.id && !p.user_id).length;
                        return (
                          <option key={t.id} value={t.id}>
                            {t.name} ({cnt} unclaimed)
                          </option>
                        );
                      })}
                      {hasUnassignedPlayers && (
                        <option value="__unassigned__">
                          Other / No Team ({players.filter((p) => (!p.team_id || !teamMap.has(p.team_id)) && !p.user_id).length} unclaimed)
                        </option>
                      )}
                    </select>
                  )}
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search player…"
                    className="h-8 rounded-md border border-white/[0.12] bg-[#07080b] px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Bulk WhatsApp Invite Action Bar */}
              {unclaimedInScope.length > 0 && (
                <div className="mb-3 space-y-3 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-300">
                        Bulk WhatsApp Invite Links
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {readyInScope.length}/{unclaimedInScope.length} unclaimed links ready
                        {missingInScopeCount > 0 ? ` · ${missingInScopeCount} remaining` : ' · Ready to send'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={bulkBusy || missingInScopeCount === 0}
                      onClick={() => void handleBulkGenerateInvites()}
                      className="cursor-pointer rounded-md bg-emerald-500 px-3.5 py-2 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {bulkBusy && bulkProgress
                        ? `Generating ${bulkProgress.done}/${bulkProgress.total}…`
                        : missingInScopeCount === 0
                        ? 'All Links Generated'
                        : `Generate All Links (${missingInScopeCount})`}
                    </button>
                  </div>

                  {bulkWhatsappMessage && (
                    <div className="space-y-2 border-t border-white/[0.08] pt-2.5">
                      <textarea
                        readOnly
                        rows={Math.min(10, Math.max(4, readyInScope.length + perTeamWhatsappMessages.length + 3))}
                        value={bulkWhatsappMessage}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full rounded-md border border-white/[0.1] bg-black/60 p-2.5 font-mono text-[10.5px] leading-relaxed text-zinc-200 focus:border-emerald-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(bulkWhatsappMessage, () => {
                              setBulkCopied(true);
                              setNotice(`WhatsApp message copied for ${readyInScope.length} player(s)! Paste in your group.`);
                              window.setTimeout(() => setBulkCopied(false), 2500);
                            })
                          }
                          className="cursor-pointer rounded-md border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/25"
                        >
                          {bulkCopied ? 'Copied!' : 'Copy Full Message'}
                        </button>
                        {bulkWaDirectSafe ? (
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(bulkWhatsappMessage)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center rounded-md bg-[#25D366] px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:brightness-110"
                          >
                            Send on WhatsApp
                          </a>
                        ) : (
                          <span className="text-[10.5px] text-amber-200/80">
                            Message is long for 1 WhatsApp tap — use Copy Full Message or send team-wise below:
                          </span>
                        )}
                      </div>

                      {perTeamWhatsappMessages.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {perTeamWhatsappMessages.map((tm) => (
                            <a
                              key={tm.key}
                              href={tm.waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded-md border border-[#25D366]/35 bg-[#25D366]/10 px-2.5 py-1 text-[10.5px] font-semibold text-[#5eeea0] hover:bg-[#25D366]/20"
                            >
                              WA · {tm.teamName} ({tm.count})
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {filteredPlayers.length === 0 ? (
                <p className="rounded-lg border border-dashed border-white/[0.1] bg-[#07080b] px-4 py-4 text-xs text-zinc-500">
                  No matching players found.
                </p>
              ) : (
                <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
                  {filteredPlayers.map((p) => {
                    const url = inviteUrls[p.id];
                    const teamLabel = p.team_id ? teamMap.get(p.team_id) : undefined;
                    const singleWaMsg = url
                      ? `🏏 Hi ${p.name}, click this 1-time link to sign in with Google & claim your verified GullyCast player card (valid 3 days):\n${url}`
                      : '';
                    return (
                      <div
                        key={p.id}
                        className="flex flex-col gap-2 rounded-lg border border-white/[0.08] bg-[#07080b] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="truncate text-xs font-semibold text-zinc-100">{p.name}</span>
                            {teamLabel && (
                              <span className="truncate rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                                {teamLabel}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                p.user_id
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-zinc-800 text-zinc-400'
                              }`}
                            >
                              {p.user_id ? 'Claimed' : 'Unclaimed'}
                            </span>
                          </div>
                          {!p.user_id && (
                            <button
                              type="button"
                              disabled={busyKey === `inv:${p.id}` || bulkBusy}
                              onClick={() => handleCreateInvite(p)}
                              className="cursor-pointer rounded-md border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/25 disabled:opacity-50"
                            >
                              {busyKey === `inv:${p.id}`
                                ? 'Creating…'
                                : copiedPlayerId === p.id
                                ? 'Copied!'
                                : url
                                ? 'Regenerate'
                                : 'Generate Invite Link'}
                            </button>
                          )}
                        </div>
                        {url && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={url}
                              onFocus={(e) => e.currentTarget.select()}
                              className="h-8 min-w-[180px] flex-1 rounded border border-white/[0.1] bg-black/50 px-2.5 font-mono text-[10.5px] text-zinc-300"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(url, () => {
                                  setCopiedPlayerId(p.id);
                                  window.setTimeout(() => setCopiedPlayerId((cur) => (cur === p.id ? null : cur)), 2000);
                                })
                              }
                              className="cursor-pointer rounded border border-white/[0.12] bg-[#131319] px-2.5 py-1.5 text-[10.5px] font-semibold text-zinc-200 hover:border-white/[0.25]"
                            >
                              {copiedPlayerId === p.id ? 'Copied' : 'Copy'}
                            </button>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(singleWaMsg)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center rounded bg-[#25D366]/15 px-2.5 py-1.5 text-[10.5px] font-bold text-[#5eeea0] hover:bg-[#25D366]/25"
                            >
                              WA
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </DevPanel>
    </div>
  );
}
