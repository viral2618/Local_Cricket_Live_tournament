'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import { useAdminGuard } from '@/components/AdminShared';
import {
  AUCTION_TEAM_COLORS,
  formatAuctionSchedule,
  getYouTubeThumbUrl,
  parseYouTubeVideoId,
  toDateTimeLocalValue,
  type AuctionStream,
  type AuctionStreamStatus,
  type AuctionTeam,
} from '@/lib/auction';

const STATUS_OPTIONS: { value: AuctionStreamStatus; label: string }[] = [
  { value: 'live', label: 'Live Now' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'ended', label: 'Ended / Replay' },
];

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

  const teams: AuctionTeam[] = Array.isArray(stream.teams) ? stream.teams : [];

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
    <div className="mt-4 space-y-3 border-t border-[var(--gc-border)] pt-4">
      <form onSubmit={handleAddTeam} className="space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            maxLength={60}
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="New team name (e.g. Royal Strikers)"
            className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3 text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingTeam || !teamName.trim()}
            className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gc-brand)] px-4 text-xs font-bold text-[var(--gc-brand-on)] disabled:opacity-50"
          >
            {addingTeam ? 'Adding…' : 'Add Team'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] text-[var(--gc-text-3)]">Color:</span>
          {AUCTION_TEAM_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setTeamColor(hex)}
              aria-label={`Select color ${hex}`}
              className={`h-5 w-5 rounded-full transition-transform ${
                teamColor === hex ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[var(--gc-surface)]' : 'opacity-75 hover:opacity-100'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </form>

      {teams.length === 0 ? (
        <p className="py-2 text-xs text-[var(--gc-text-3)]">
          No teams added yet. Add teams above — they show up live for all viewers and co-admins.
        </p>
      ) : (
        <div className="space-y-2.5">
          {teams.map((t) => {
            const busy = busyTeamId === t.id;
            const isEditing = editingTeamId === t.id;
            return (
              <div
                key={t.id}
                className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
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
                        className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveTeamName(t.id)}
                        className="h-8 rounded-lg bg-[var(--gc-brand)] px-2.5 text-[11px] font-bold text-[var(--gc-brand-on)]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTeamId(null)}
                        className="h-8 rounded-lg border border-[var(--gc-border)] px-2 text-[11px] text-[var(--gc-text-2)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-[#181614]"
                          style={{ backgroundColor: t.color }}
                        >
                          {t.shortCode.slice(0, 2)}
                        </span>
                        <span className="truncate text-xs font-bold text-[var(--gc-text)]">{t.name}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-[var(--gc-text-3)]">
                          ({t.players?.length || 0})
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTeamId(t.id);
                            setEditingTeamName(t.name);
                          }}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)]"
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteTeam(t.id)}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Players list + quick add */}
                {t.players && t.players.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {t.players.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 py-1 text-[11px] text-[var(--gc-text)]"
                      >
                        <span>{p.name}</span>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Remove ${p.name}`}
                          onClick={() => handleRemovePlayer(t.id, p.id)}
                          className="text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <form onSubmit={(e) => handleAddPlayer(e, t.id)} className="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={playerDrafts[t.id] || ''}
                    onChange={(e) => setPlayerDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Add player name…"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:border-[var(--gc-brand)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || !(playerDrafts[t.id] || '').trim()}
                    className="h-9 shrink-0 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3 text-[11px] font-semibold text-[var(--gc-text)] disabled:opacity-50"
                  >
                    + Player
                  </button>
                </form>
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
  const [status, setStatus] = useState<AuctionStreamStatus>('upcoming');
  const [scheduledAt, setScheduledAt] = useState('');

  const parsedVideoId = parseYouTubeVideoId(youtubeUrl);

  const loadStreams = useCallback(async () => {
    if (!token) return;
    try {
      setErr('');
      const res = await apiFetch('/api/admin/auctions', { cache: 'no-store' }, token);
      const list = Array.isArray(res?.streams) ? (res.streams as AuctionStream[]) : [];
      setStreams(list);
      // Automatically open teams manager for the live stream so co-admin can add teams right away
      const live = list.find((s) => s.status === 'live');
      if (live) {
        setOpenTeamsIds((prev) => (prev[live.id] === undefined ? { ...prev, [live.id]: true } : prev));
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

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSubtitle('');
    setYoutubeUrl('');
    setStatus('upcoming');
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
        await apiFetch(
          '/api/admin/auctions',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        setMsg('Auction stream saved.');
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
          ? `"${s.title}" is now LIVE.`
          : nextStatus === 'ended'
          ? `"${s.title}" ended — finale animation triggered for viewers!`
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--gc-text)]">
            Live Auction Streams & Teams
          </h1>
          <p className="mt-1 text-sm text-[var(--gc-text-2)]">
            Multiple admins can work live together — one manages the YouTube stream while another adds teams and players in real time.
          </p>
        </div>
        <Link
          href="/auction"
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-4 text-sm font-semibold text-[var(--gc-brand)] transition-colors hover:bg-[var(--gc-raised)]"
        >
          View Live Page
        </Link>
      </div>

      {err && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] px-4 py-3 text-sm text-[var(--gc-live-ink)]"
        >
          {err}
        </div>
      )}
      {msg && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)] px-4 py-3 text-sm text-[var(--gc-green-ink)]"
        >
          {msg}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Stream Setup Form */}
        <section className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--gc-text)]">
                {editingId ? 'Edit Stream' : 'Add Auction Stream'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-[var(--gc-text-2)] underline hover:text-[var(--gc-text)]"
                >
                  Cancel edit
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
                Subtitle (optional)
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
                  className={`text-xs ${
                    parsedVideoId ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-live-ink)]'
                  }`}
                >
                  {parsedVideoId
                    ? `Ready: YouTube ID ${parsedVideoId}`
                    : 'Enter a valid YouTube Live, watch, youtu.be URL, or 11-char ID.'}
                </p>
              )}
            </div>

            {parsedVideoId && (
              <div className="overflow-hidden rounded-xl border border-[var(--gc-border)] bg-black">
                <img
                  src={getYouTubeThumbUrl(parsedVideoId, 'hqdefault')}
                  alt="YouTube stream preview"
                  className="aspect-video w-full object-cover"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="auction-status" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                  Status
                </label>
                <select
                  id="auction-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AuctionStreamStatus)}
                  className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3 text-sm text-[var(--gc-text)] focus:border-[var(--gc-brand)] focus:outline-none"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="auction-schedule" className="block text-xs font-semibold text-[var(--gc-text-2)]">
                  Schedule (optional)
                </label>
                <input
                  id="auction-schedule"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3 text-sm text-[var(--gc-text)] focus:border-[var(--gc-brand)] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-[var(--gc-brand)] px-5 text-sm font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingId ? 'Save Changes' : status === 'live' ? 'Publish Live Stream' : 'Save Stream'}
            </button>
          </form>
        </section>

        {/* Streams List + Live Team Builder */}
        <section className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--gc-text-2)]">
              Saved Streams ({streams.length})
            </h2>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]"
                />
              ))}
            </div>
          ) : streams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-8 text-center text-sm text-[var(--gc-text-2)]">
              No auction streams added yet. Paste a YouTube Live link on the left to start.
            </div>
          ) : (
            <div className="space-y-3">
              {streams.map((s) => {
                const isBusy = busyId === s.id;
                const scheduleText = formatAuctionSchedule(s.scheduledAt);
                const teamCount = s.teams?.length || 0;
                const isTeamsOpen = !!openTeamsIds[s.id];

                return (
                  <article
                    key={s.id}
                    className="overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 sm:p-5"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row">
                      <img
                        src={getYouTubeThumbUrl(s.youtubeVideoId, 'mqdefault')}
                        alt={s.title}
                        loading="lazy"
                        decoding="async"
                        className="aspect-video w-full shrink-0 rounded-xl bg-black object-cover sm:w-40"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                              s.status === 'live'
                                ? 'bg-[var(--gc-live)] text-white'
                                : s.status === 'upcoming'
                                ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-brand)]'
                                : 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]'
                            }`}
                          >
                            {s.status}
                          </span>
                          <span className="text-xs font-medium tabular-nums text-[var(--gc-text-2)]">
                            {teamCount} {teamCount === 1 ? 'team' : 'teams'}
                          </span>
                          {s.status === 'live' && typeof s.viewerCount === 'number' && (
                            <span className="text-xs font-medium tabular-nums text-[var(--gc-text-2)]">
                              · {s.viewerCount} watching
                            </span>
                          )}
                          {scheduleText && s.status === 'upcoming' && (
                            <span className="text-xs tabular-nums text-[var(--gc-text-3)]">
                              {scheduleText}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold leading-snug text-[var(--gc-text)]">
                          {s.title}
                        </h3>
                        {s.subtitle && (
                          <p className="text-xs text-[var(--gc-text-2)]">{s.subtitle}</p>
                        )}
                      </div>
                    </div>

                    {/* One-tap controls */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--gc-border)] pt-3.5">
                      {s.status !== 'live' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'live')}
                          className="inline-flex h-10 items-center rounded-xl bg-[var(--gc-live)] px-3.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          Go Live
                        </button>
                      )}
                      {s.status === 'live' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'ended')}
                          className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3.5 text-xs font-semibold text-[var(--gc-text)] disabled:opacity-50"
                        >
                          End Stream
                        </button>
                      )}
                      {s.status === 'ended' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(s, 'upcoming')}
                          className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3.5 text-xs font-semibold text-[var(--gc-text)] disabled:opacity-50"
                        >
                          Set Upcoming
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setOpenTeamsIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                        }
                        className={`inline-flex h-10 items-center rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                          isTeamsOpen
                            ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)] text-[var(--gc-brand)]'
                            : 'border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-[var(--gc-text)]'
                        }`}
                      >
                        {isTeamsOpen ? 'Hide Teams' : `Manage Teams (${teamCount})`}
                      </button>

                      <Link
                        href={`/auction/${s.id}`}
                        className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(s.id)}
                        className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        {copiedId === s.id ? 'Copied' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(s)}
                        className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
                      >
                        Edit
                      </button>

                      {confirmDeleteId === s.id ? (
                        <div className="ml-auto flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(s.id)}
                            className="inline-flex h-10 items-center rounded-xl bg-[var(--gc-live)] px-3 text-xs font-bold text-white disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex h-10 items-center rounded-xl border border-[var(--gc-border)] px-3 text-xs font-semibold text-[var(--gc-text-2)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="ml-auto inline-flex h-10 items-center rounded-xl px-3 text-xs font-semibold text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)]"
                        >
                          Delete
                        </button>
                      )}
                    </div>

                    {/* Multi-admin real-time Teams & Players Editor */}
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
