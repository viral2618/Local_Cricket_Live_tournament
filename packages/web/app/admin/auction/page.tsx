'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import { useAdminGuard } from '@/components/AdminShared';
import {
  AUCTION_TEAM_COLORS,
  formatAuctionSchedule,
  formatCompactCount,
  getYouTubeThumbUrl,
  parseYouTubeVideoId,
  toDateTimeLocalValue,
  type AuctionStream,
  type AuctionStreamStatus,
  type AuctionTeam,
} from '@/lib/auction';

const STATUS_OPTIONS: { value: AuctionStreamStatus; label: string; hint: string }[] = [
  { value: 'live', label: 'Live Now', hint: 'Show on /home & broadcast live' },
  { value: 'upcoming', label: 'Upcoming', hint: 'Schedule before starting' },
  { value: 'ended', label: 'Replay', hint: 'Show finale & final player cards' },
];

type FilterTab = 'all' | AuctionStreamStatus;

function deriveShortCode(name: string): string {
  const words = name.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).slice(0, 2);
  return (words[0] || 'TM').slice(0, 2);
}

function StreamTeamsManager({
  stream,
  token,
  onStreamUpdated,
  onError,
}: {
  stream: AuctionStream;
  token: string;
  onStreamUpdated: (updated: AuctionStream) => void;
  onError: (msg: string) => void;
}) {
  const [teamName, setTeamName] = useState('');
  const [teamColor, setTeamColor] = useState<string>(AUCTION_TEAM_COLORS[0]);
  const [addingTeam, setAddingTeam] = useState(false);
  const [playerDrafts, setPlayerDrafts] = useState<Record<string, string>>({});
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editingTeamName, setEditingTeamName] = useState('');
  const [confirmRemoveTeamId, setConfirmRemoveTeamId] = useState<string | null>(null);
  const playerInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const teams: AuctionTeam[] = Array.isArray(stream.teams) ? stream.teams : [];
  const totalPlayers = teams.reduce((sum, t) => sum + (t.players?.length || 0), 0);

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = teamName.trim();
    if (!name || addingTeam) return;
    setAddingTeam(true);
    onError('');
    try {
      const res = await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(stream.id)}/teams`,
        { method: 'POST', body: JSON.stringify({ name, color: teamColor }) },
        token
      );
      if (res?.stream) onStreamUpdated(res.stream);
      setTeamName('');
      const nextIdx = (teams.length + 1) % AUCTION_TEAM_COLORS.length;
      setTeamColor(AUCTION_TEAM_COLORS[nextIdx]);
      invalidateCache('/api/auctions');
    } catch (err: any) {
      onError(err?.message || 'Could not add team.');
    } finally {
      setAddingTeam(false);
    }
  };

  const handleSaveTeamName = async (teamId: string) => {
    const clean = editingTeamName.trim();
    if (!clean) return;
    setBusyTeamId(teamId);
    onError('');
    try {
      const res = await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(stream.id)}/teams/${encodeURIComponent(teamId)}`,
        { method: 'PATCH', body: JSON.stringify({ name: clean }) },
        token
      );
      if (res?.stream) onStreamUpdated(res.stream);
      setEditingTeamId(null);
      setEditingTeamName('');
      invalidateCache('/api/auctions');
    } catch (err: any) {
      onError(err?.message || 'Could not rename team.');
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    setBusyTeamId(teamId);
    onError('');
    try {
      const res = await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(stream.id)}/teams/${encodeURIComponent(teamId)}`,
        { method: 'DELETE' },
        token
      );
      if (res?.stream) onStreamUpdated(res.stream);
      setConfirmRemoveTeamId(null);
      invalidateCache('/api/auctions');
    } catch (err: any) {
      onError(err?.message || 'Could not delete team.');
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleAddPlayer = async (e: React.FormEvent, teamId: string) => {
    e.preventDefault();
    const name = (playerDrafts[teamId] || '').trim();
    if (!name) return;
    setBusyTeamId(teamId);
    onError('');
    try {
      const res = await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(stream.id)}/teams/${encodeURIComponent(teamId)}/players`,
        { method: 'POST', body: JSON.stringify({ name }) },
        token
      );
      if (res?.stream) onStreamUpdated(res.stream);
      setPlayerDrafts((prev) => ({ ...prev, [teamId]: '' }));
      invalidateCache('/api/auctions');
      // Keep cursor ready so co-admin can rapidly add players during live auction
      window.setTimeout(() => {
        playerInputRefs.current[teamId]?.focus();
      }, 30);
    } catch (err: any) {
      onError(err?.message || 'Could not add player.');
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleRemovePlayer = async (teamId: string, playerId: string) => {
    setBusyTeamId(teamId);
    onError('');
    try {
      const res = await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(stream.id)}/teams/${encodeURIComponent(teamId)}/players/${encodeURIComponent(playerId)}`,
        { method: 'DELETE' },
        token
      );
      if (res?.stream) onStreamUpdated(res.stream);
      invalidateCache('/api/auctions');
    } catch (err: any) {
      onError(err?.message || 'Could not remove player.');
    } finally {
      setBusyTeamId(null);
    }
  };

  return (
    <div className="mt-4 space-y-4 border-t border-[var(--gc-border)] pt-4">
      {/* Add Team Composer with live crest preview */}
      <form
        onSubmit={handleAddTeam}
        className="space-y-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[var(--gc-text)]">
            Add Team to Squad Board
          </p>
          <span className="text-[11px] font-medium tabular-nums text-[var(--gc-text-3)]">
            {teams.length} {teams.length === 1 ? 'team' : 'teams'} · {totalPlayers} players
          </span>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black text-[#181614] shadow-sm transition-colors"
              style={{ backgroundColor: teamColor }}
              aria-hidden="true"
            >
              {deriveShortCode(teamName)}
            </span>
            <input
              type="text"
              maxLength={60}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Team name (e.g. Royal Strikers)"
              className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-3 text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={addingTeam || !teamName.trim()}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--gc-brand)] px-4 text-xs font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            {addingTeam ? 'Adding…' : '+ Add Team'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-[var(--gc-text-3)]">Color:</span>
          {AUCTION_TEAM_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setTeamColor(hex)}
              aria-label={`Select color ${hex}`}
              className={`h-5 w-5 cursor-pointer rounded-full transition-transform ${
                teamColor === hex
                  ? 'scale-110 ring-2 ring-[var(--gc-text)] ring-offset-2 ring-offset-[var(--gc-sunken)]'
                  : 'opacity-70 hover:opacity-100'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </form>

      {/* Team & Player Cards Grid */}
      {teams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-4 py-6 text-center text-xs text-[var(--gc-text-2)]">
          No teams added yet. Create your first team above — it syncs live to viewers and shows as player cards on the auction page.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {teams.map((t) => {
            const busy = busyTeamId === t.id;
            const isEditing = editingTeamId === t.id;
            const players = Array.isArray(t.players) ? t.players : [];

            return (
              <div
                key={t.id}
                className="overflow-hidden rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)]"
                style={{ borderLeftWidth: 4, borderLeftColor: t.color }}
              >
                {/* Team Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gc-border)] px-3.5 py-2.5">
                  {isEditing ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={editingTeamName}
                        onChange={(e) => setEditingTeamName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveTeamName(t.id);
                          }
                        }}
                        autoFocus
                        className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] focus:border-[var(--gc-brand)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveTeamName(t.id)}
                        className="h-8 cursor-pointer rounded-lg bg-[var(--gc-brand)] px-3 text-[11px] font-bold text-[var(--gc-brand-on)]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTeamId(null)}
                        className="h-8 cursor-pointer rounded-lg border border-[var(--gc-border)] px-2.5 text-[11px] text-[var(--gc-text-2)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-black text-[#181614]"
                          style={{ backgroundColor: t.color }}
                        >
                          {t.shortCode.slice(0, 2)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold leading-tight text-[var(--gc-text)]">
                            {t.name}
                          </p>
                          <p className="text-[10.5px] tabular-nums text-[var(--gc-text-3)]">
                            {players.length} {players.length === 1 ? 'player card' : 'player cards'}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTeamId(t.id);
                            setEditingTeamName(t.name);
                          }}
                          className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)]"
                        >
                          Rename
                        </button>
                        {confirmRemoveTeamId === t.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteTeam(t.id)}
                              className="cursor-pointer rounded-lg bg-[var(--gc-live)] px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveTeamId(null)}
                              className="cursor-pointer rounded-lg px-2 py-1.5 text-[11px] text-[var(--gc-text-2)]"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRemoveTeamId(t.id)}
                            className="cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] disabled:opacity-50"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Live Player Cards inside Team */}
                <div className="space-y-3 p-3.5">
                  {players.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {players.map((p, idx) => (
                        <div
                          key={p.id}
                          className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10.5px] font-black text-[#181614]"
                              style={{ backgroundColor: t.color }}
                            >
                              {p.name.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold leading-tight text-[var(--gc-text)]">
                                {p.name}
                              </p>
                              <p className="text-[10px] tabular-nums text-[var(--gc-text-3)]">
                                Pick #{String(idx + 1).padStart(2, '0')} · {t.shortCode}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Remove ${p.name}`}
                            onClick={() => handleRemovePlayer(t.id, p.id)}
                            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sm text-[var(--gc-text-3)] transition-colors hover:bg-[var(--gc-live-tint)] hover:text-[var(--gc-live-ink)] disabled:opacity-50"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={(e) => handleAddPlayer(e, t.id)} className="flex gap-2">
                    <input
                      ref={(el) => {
                        playerInputRefs.current[t.id] = el;
                      }}
                      type="text"
                      maxLength={60}
                      value={playerDrafts[t.id] || ''}
                      onChange={(e) => setPlayerDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="Type player name & press Enter…"
                      className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || !(playerDrafts[t.id] || '').trim()}
                      className="h-9 shrink-0 cursor-pointer rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3.5 text-xs font-bold text-[var(--gc-text)] transition-transform active:scale-[0.98] disabled:opacity-45"
                    >
                      + Player
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminAuctionPage() {
  const { token, _hasHydrated, isAdmin } = useAdminGuard();

  const [streams, setStreams] = useState<AuctionStream[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openTeamsIds, setOpenTeamsIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Simple stream form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [status, setStatus] = useState<AuctionStreamStatus>('live');
  const [scheduledAt, setScheduledAt] = useState('');

  const parsedVideoId = parseYouTubeVideoId(youtubeUrl);

  const loadStreams = useCallback(async () => {
    if (!token) return;
    try {
      setErr('');
      const res = await apiFetch('/api/admin/auctions', { cache: 'no-store' }, token);
      const list = Array.isArray(res?.streams) ? (res.streams as AuctionStream[]) : [];
      setStreams(list);
      // Automatically open teams manager for the live stream (or latest stream if only 1)
      const autoOpen = list.find((s) => s.status === 'live') || (list.length === 1 ? list[0] : null);
      if (autoOpen) {
        setOpenTeamsIds((prev) => (prev[autoOpen.id] === undefined ? { ...prev, [autoOpen.id]: true } : prev));
      }
    } catch (e: any) {
      setErr(e?.message || 'Failed to load auction streams');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!_hasHydrated || !isAdmin || !token) return;
    loadStreams();
  }, [_hasHydrated, isAdmin, token, loadStreams]);

  // Real-time multi-admin sync: Admin 1 and Admin 2 see each other's updates instantly
  useEffect(() => {
    if (!_hasHydrated || !isAdmin || !token) return;
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);

    const joinLobby = () => socket.emit('auction:lobby:join');
    const onListUpdate = (payload?: { reason?: string; stream?: AuctionStream; id?: string }) => {
      if (payload?.reason === 'updated' && payload.stream) {
        const s = payload.stream;
        setStreams((prev) => {
          const exists = prev.some((x) => x.id === s.id);
          return exists ? prev.map((x) => (x.id === s.id ? s : x)) : [s, ...prev];
        });
      } else if (payload?.reason === 'deleted' && payload.id) {
        setStreams((prev) => prev.filter((x) => x.id !== payload.id));
      } else {
        loadStreams();
      }
    };

    socket.on('connect', joinLobby);
    socket.on('auction:list:update', onListUpdate);
    if (socket.connected) joinLobby();

    return () => {
      socket.emit('auction:lobby:leave');
      socket.disconnect();
    };
  }, [_hasHydrated, isAdmin, token, loadStreams]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const stats = useMemo(() => {
    const liveCount = streams.filter((s) => s.status === 'live').length;
    const totalViewers = streams.reduce(
      (sum, s) => sum + (s.status === 'live' && typeof s.viewerCount === 'number' ? s.viewerCount : 0),
      0
    );
    const totalTeams = streams.reduce((sum, s) => sum + (s.teams?.length || 0), 0);
    const totalPlayers = streams.reduce(
      (sum, s) => sum + (s.teams || []).reduce((ps, t) => ps + (t.players?.length || 0), 0),
      0
    );
    return { liveCount, totalViewers, totalTeams, totalPlayers };
  }, [streams]);

  const filteredStreams = useMemo(() => {
    if (filterTab === 'all') return streams;
    return streams.filter((s) => s.status === filterTab);
  }, [streams, filterTab]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSubtitle('');
    setYoutubeUrl('');
    setStatus('live');
    setScheduledAt('');
    setErr('');
  };

  const startEdit = (s: AuctionStream) => {
    setEditingId(s.id);
    setTitle(s.title);
    setSubtitle(s.subtitle || '');
    setYoutubeUrl(s.youtubeVideoId);
    setStatus(s.status);
    setScheduledAt(toDateTimeLocalValue(s.scheduledAt));
    setMsg('');
    setErr('');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErr('');
    setMsg('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErr('Please enter a stream title.');
      return;
    }
    if (!parsedVideoId) {
      setErr('Paste a valid YouTube Live URL or 11-character video ID.');
      return;
    }

    const payload = {
      title: cleanTitle,
      subtitle: subtitle.trim() || null,
      youtubeUrl: parsedVideoId,
      status,
      scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
    };

    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(
          `/api/admin/auctions/${encodeURIComponent(editingId)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        );
        setMsg('Stream updated and synced live.');
      } else {
        const res = await apiFetch(
          '/api/admin/auctions',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        if (res?.stream?.id) {
          setOpenTeamsIds((prev) => ({ ...prev, [res.stream.id]: true }));
        }
        setMsg('Auction stream saved! You can add teams & player cards on the right.');
      }
      invalidateCache('/api/auctions');
      resetForm();
      await loadStreams();
    } catch (e: any) {
      setErr(e?.message || 'Could not save stream.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (s: AuctionStream, nextStatus: AuctionStreamStatus) => {
    if (!token || s.status === nextStatus) return;
    setBusyId(s.id);
    setErr('');
    setMsg('');
    try {
      await apiFetch(
        `/api/admin/auctions/${encodeURIComponent(s.id)}`,
        { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
        token
      );
      invalidateCache('/api/auctions');
      setMsg(
        nextStatus === 'live'
          ? `"${s.title}" is now LIVE on /home and /auction.`
          : nextStatus === 'ended'
          ? `"${s.title}" ended — finale animation & final player cards are now live for viewers.`
          : `"${s.title}" set to upcoming.`
      );
      await loadStreams();
    } catch (e: any) {
      setErr(e?.message || 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    setBusyId(id);
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/admin/auctions/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
      invalidateCache('/api/auctions');
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
      setMsg('Stream deleted.');
      await loadStreams();
    } catch (e: any) {
      setErr(e?.message || 'Failed to delete stream.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (id: string) => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/auction/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setErr(`Copy link manually: ${shareUrl}`);
    }
  };

  const patchLocalStream = (updated: AuctionStream) => {
    setStreams((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
  };

  if (!_hasHydrated || !isAdmin) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-[var(--gc-text-2)]">
        Checking admin access…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 sm:py-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--gc-brand)]">
            Multi-Admin Live Desk
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[var(--gc-text)] sm:text-[28px]">
            Auction Broadcast &amp; Squads
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--gc-text-2)]">
            Control the YouTube Live feed, trigger the ending finale, and build teams &amp; player cards live with co-admins.
          </p>
        </div>
        <Link
          href="/auction"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-4 text-sm font-bold text-[var(--gc-text)] transition-colors hover:border-[var(--gc-brand)] hover:text-[var(--gc-brand)]"
        >
          <span>Open Live Page</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />
          </svg>
        </Link>
      </div>

      {/* Live Overview Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">Live Now</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--gc-live-ink)]">{stats.liveCount}</p>
        </div>
        <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">Watching</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--gc-text)]">
            {formatCompactCount(stats.totalViewers)}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">Teams</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--gc-brand)]">{stats.totalTeams}</p>
        </div>
        <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">Player Cards</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--gc-green-ink)]">{stats.totalPlayers}</p>
        </div>
      </div>

      {err && (
        <div
          role="alert"
          className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] px-4 py-3 text-sm text-[var(--gc-live-ink)]"
        >
          <span>{err}</span>
          <button
            type="button"
            onClick={() => setErr('')}
            aria-label="Dismiss error"
            className="shrink-0 cursor-pointer text-base leading-none opacity-80 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
      {msg && (
        <div
          role="status"
          className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)] px-4 py-3 text-sm text-[var(--gc-green-ink)]"
        >
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg('')}
            aria-label="Dismiss notice"
            className="shrink-0 cursor-pointer text-base leading-none opacity-80 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Stream Setup Form (sticky on desktop) */}
        <section className="lg:sticky lg:top-20 lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--gc-border)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--gc-text)]">
                  {editingId ? 'Edit Stream' : 'New Auction Stream'}
                </h2>
                <p className="text-xs text-[var(--gc-text-3)]">
                  {editingId ? 'Changes sync instantly for viewers.' : 'Paste your YouTube Live link to go live.'}
                </p>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer rounded-lg border border-[var(--gc-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                >
                  Cancel
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auction-title" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                Stream title
              </label>
              <input
                id="auction-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Premier Turf Cup — Live Auction"
                className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3.5 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auction-subtitle" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                Venue / subtitle (optional)
              </label>
              <input
                id="auction-subtitle"
                type="text"
                maxLength={160}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Season 3 · Live from Ground"
                className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3.5 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auction-yt" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                YouTube Live URL or Video ID
              </label>
              <input
                id="auction-yt"
                type="text"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://youtube.com/live/..."
                className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3.5 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
                required
              />
              {youtubeUrl.trim() && (
                <p
                  className={`text-xs font-medium ${
                    parsedVideoId ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-live-ink)]'
                  }`}
                >
                  {parsedVideoId
                    ? `Ready · YouTube ID ${parsedVideoId}`
                    : 'Enter a valid YouTube Live, watch, youtu.be URL, or 11-char ID.'}
                </p>
              )}
            </div>

            {parsedVideoId && (
              <div className="relative overflow-hidden rounded-xl border border-[var(--gc-border)] bg-black">
                <img
                  src={getYouTubeThumbUrl(parsedVideoId, 'hqdefault')}
                  alt="YouTube stream preview"
                  className="aspect-video w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30" />
                <span
                  className={`absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    status === 'live'
                      ? 'bg-[var(--gc-live)] text-white'
                      : status === 'upcoming'
                      ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                      : 'bg-black/75 text-white'
                  }`}
                >
                  {status === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                  {status === 'live' ? 'Live Preview' : status === 'upcoming' ? 'Upcoming' : 'Replay'}
                </span>
              </div>
            )}

            {/* Segmented Status Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--gc-text-2)]">Broadcast status</span>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-1">
                {STATUS_OPTIONS.map((opt) => {
                  const active = status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatus(opt.value)}
                      className={`h-9 cursor-pointer rounded-lg text-xs font-bold transition-colors ${
                        active
                          ? opt.value === 'live'
                            ? 'bg-[var(--gc-live)] text-white shadow-sm'
                            : 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)] shadow-sm'
                          : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--gc-text-3)]">
                {STATUS_OPTIONS.find((o) => o.value === status)?.hint}
              </p>
            </div>

            {status === 'upcoming' && (
              <div className="space-y-1.5">
                <label htmlFor="auction-schedule" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                  Scheduled time (optional)
                </label>
                <input
                  id="auction-schedule"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3 text-sm text-[var(--gc-text)] focus:border-[var(--gc-brand)] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className={`inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-xl px-5 text-sm font-bold transition-transform active:scale-[0.98] disabled:opacity-60 ${
                status === 'live' && !editingId
                  ? 'bg-[var(--gc-live)] text-white'
                  : 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
              }`}
            >
              {saving
                ? 'Saving…'
                : editingId
                ? 'Save Changes'
                : status === 'live'
                ? 'Publish Live Now'
                : 'Save Auction Stream'}
            </button>
          </form>
        </section>

        {/* Streams List + Live Team & Player Cards Builder */}
        <section className="space-y-4 lg:col-span-7">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--gc-text-2)]">
              Streams ({filteredStreams.length})
            </h2>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'live', label: 'Live' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'ended', label: 'Replay' },
                ] as { id: FilterTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`h-8 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors ${
                    filterTab === tab.id
                      ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                      : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]"
                />
              ))}
            </div>
          ) : filteredStreams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-10 text-center">
              <p className="text-sm font-semibold text-[var(--gc-text)]">
                {streams.length === 0 ? 'No auction streams yet' : `No ${filterTab} streams`}
              </p>
              <p className="mt-1 text-xs text-[var(--gc-text-2)]">
                {streams.length === 0
                  ? 'Paste a YouTube Live link on the left to launch your broadcast.'
                  : 'Switch filter tabs above or add a new stream.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredStreams.map((s) => {
                const isBusy = busyId === s.id;
                const scheduleText = formatAuctionSchedule(s.scheduledAt);
                const teamCount = s.teams?.length || 0;
                const playerCount = (s.teams || []).reduce((sum, t) => sum + (t.players?.length || 0), 0);
                const isTeamsOpen = !!openTeamsIds[s.id];

                return (
                  <article
                    key={s.id}
                    className={`overflow-hidden rounded-2xl border bg-[var(--gc-surface)] p-4 transition-colors sm:p-5 ${
                      s.status === 'live'
                        ? 'border-[var(--gc-live)]/55'
                        : 'border-[var(--gc-border)]'
                    }`}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-black sm:w-44">
                        <img
                          src={getYouTubeThumbUrl(s.youtubeVideoId, 'mqdefault')}
                          alt={s.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                        <span
                          className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            s.status === 'live'
                              ? 'bg-[var(--gc-live)] text-white'
                              : s.status === 'upcoming'
                              ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                              : 'bg-black/75 text-white/90'
                          }`}
                        >
                          {s.status === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />}
                          {s.status === 'ended' ? 'Replay' : s.status}
                        </span>
                        {s.status === 'live' && typeof s.viewerCount === 'number' && s.viewerCount > 0 && (
                          <span className="absolute bottom-2 right-2 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                            {formatCompactCount(s.viewerCount)} watching
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-base font-bold leading-snug text-[var(--gc-text)] sm:text-lg">
                          {s.title}
                        </h3>
                        {s.subtitle && (
                          <p className="line-clamp-1 text-xs text-[var(--gc-text-2)]">{s.subtitle}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs tabular-nums text-[var(--gc-text-2)]">
                          <span>
                            <strong className="text-[var(--gc-text)]">{teamCount}</strong>{' '}
                            {teamCount === 1 ? 'team' : 'teams'}
                          </span>
                          <span>
                            <strong className="text-[var(--gc-text)]">{playerCount}</strong>{' '}
                            {playerCount === 1 ? 'player' : 'players'}
                          </span>
                          {scheduleText && s.status === 'upcoming' && (
                            <span className="text-[var(--gc-text-3)]">{scheduleText}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Clean One-Tap Action Bar */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--gc-border)] pt-3.5">
                      {s.status !== 'live' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'live')}
                          className="inline-flex h-9 cursor-pointer items-center rounded-xl bg-[var(--gc-live)] px-3.5 text-xs font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
                        >
                          Go Live
                        </button>
                      )}
                      {s.status === 'live' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'ended')}
                          className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-[var(--gc-brand)]/50 bg-[var(--gc-brand-tint)] px-3.5 text-xs font-bold text-[var(--gc-brand)] disabled:opacity-50"
                        >
                          End &amp; Show Finale
                        </button>
                      )}
                      {s.status === 'ended' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'upcoming')}
                          className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3.5 text-xs font-semibold text-[var(--gc-text)] disabled:opacity-50"
                        >
                          Set Upcoming
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenTeamsIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                        }
                        className={`inline-flex h-9 cursor-pointer items-center rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                          isTeamsOpen
                            ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)] text-[var(--gc-brand)]'
                            : 'border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-[var(--gc-text)] hover:border-[var(--gc-brand)]/60'
                        }`}
                      >
                        {isTeamsOpen ? 'Hide Squads' : `Squads (${teamCount})`}
                      </button>

                      <Link
                        href={`/auction/${s.id}`}
                        className="inline-flex h-9 items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(s.id)}
                        className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        {copiedId === s.id ? 'Copied!' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(s)}
                        className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        Edit
                      </button>

                      {confirmDeleteId === s.id ? (
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(s.id)}
                            className="inline-flex h-9 cursor-pointer items-center rounded-xl bg-[var(--gc-live)] px-3 text-xs font-bold text-white disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-[var(--gc-border)] px-3 text-xs font-semibold text-[var(--gc-text-2)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="ml-auto inline-flex h-9 cursor-pointer items-center rounded-xl px-3 text-xs font-semibold text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)]"
                        >
                          Delete
                        </button>
                      )}
                    </div>

                    {/* Multi-admin real-time Teams & Player Cards Editor */}
                    {isTeamsOpen && token && (
                      <StreamTeamsManager
                        stream={s}
                        token={token}
                        onStreamUpdated={patchLocalStream}
                        onError={setErr}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
