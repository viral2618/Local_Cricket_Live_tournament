'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import {
  AdminAlerts,
  AdminCard,
  AdminSubHeader,
  btnGhost,
  btnPrimary,
  inputCls,
  selectCls,
  useAdminGuard,
} from '@/components/AdminShared';
import {
  EVENT_TROPHY_ARENA_POSTER,
  buildEventShareUrl,
  buildYouTubeLiveEmbedUrl,
  formatCompactCount,
  formatEventSchedule,
  getYouTubeThumbUrl,
  getYouTubeWatchUrl,
  parseYouTubeVideoId,
  toDateTimeLocalValue,
  type EventStream,
  type EventStreamKind,
  type EventStreamStatus,
  type EventTeamSummary,
} from '@/lib/events';

interface SlotFormState {
  id: string;
  title: string;
  subtitle: string;
  status: EventStreamStatus;
  headline: string;
  youtubeUrl: string;
  scheduledAt: string;
  venue: string;
  winnerTeamId: string;
}

interface SavedYouTubeOption {
  broadcastId: string;
  purpose: 'match' | 'auction' | 'opening' | 'champion';
  title: string;
  watchUrl: string;
  createdAt: string;
}

const SLOT_DEFAULTS: Record<EventStreamKind, SlotFormState> = {
  opening: {
    id: 'opening-ceremony',
    title: 'Opening Ceremony — Match Kickoff',
    subtitle: 'Join us live for the grand tournament opening!',
    status: 'upcoming',
    headline: 'OPENING NIGHT',
    youtubeUrl: '',
    scheduledAt: '',
    venue: '',
    winnerTeamId: '',
  },
  champion: {
    id: 'final-champion',
    title: 'Grand Finale — Champion Ceremony',
    subtitle: 'Watch the final trophy & champion celebration live with crowd chat!',
    status: 'upcoming',
    headline: 'ONE LAST BATTLE',
    youtubeUrl: '',
    scheduledAt: '',
    venue: '',
    winnerTeamId: '',
  },
};

function streamToForm(s: EventStream): SlotFormState {
  return {
    id: s.id,
    title: s.title,
    subtitle: s.subtitle || '',
    status: s.status,
    headline: s.headline || (s.kind === 'opening' ? 'OPENING NIGHT' : 'ONE LAST BATTLE'),
    youtubeUrl: s.youtubeVideoId ? `https://www.youtube.com/watch?v=${s.youtubeVideoId}` : '',
    scheduledAt: toDateTimeLocalValue(s.scheduledAt),
    venue: s.venue || '',
    winnerTeamId: s.winnerTeamId || '',
  };
}

export default function AdminEventsPage() {
  const { token, isAdmin } = useAdminGuard();

  const [streams, setStreams] = useState<EventStream[]>([]);
  const [teams, setTeams] = useState<EventTeamSummary[]>([]);
  const [savedYtOptions, setSavedYtOptions] = useState<SavedYouTubeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Active 2-slot mode toggle: Opening Ceremony vs Final Champion
  const [activeSlot, setActiveSlot] = useState<EventStreamKind>('opening');
  const [editingExtraId, setEditingExtraId] = useState<string | null>(null);
  const [form, setForm] = useState<SlotFormState>({ ...SLOT_DEFAULTS.opening });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [mountedOrigin, setMountedOrigin] = useState('');
  const [previewNonce, setPreviewNonce] = useState(0);

  useEffect(() => {
    setMountedOrigin(window.location.origin);
  }, []);

  const openingStream = useMemo(
    () => streams.find((s) => s.kind === 'opening') || null,
    [streams]
  );
  const championStream = useMemo(
    () => streams.find((s) => s.kind === 'champion') || null,
    [streams]
  );
  const extraStreams = useMemo(
    () =>
      streams.filter(
        (s) => s.id !== openingStream?.id && s.id !== championStream?.id
      ),
    [streams, openingStream?.id, championStream?.id]
  );
  const liveStream = useMemo(
    () => streams.find((s) => s.status === 'live') || null,
    [streams]
  );

  const selectedExistingStream = useMemo(() => {
    if (editingExtraId) return streams.find((s) => s.id === editingExtraId) || null;
    return activeSlot === 'opening' ? openingStream : championStream;
  }, [editingExtraId, activeSlot, openingStream, championStream, streams]);

  const loadData = useCallback(
    async (syncFormSlot?: EventStreamKind | null) => {
      if (!token) return;
      setLoading(true);
      try {
        const res = await apiFetch('/api/admin/events', { cache: 'no-store' }, token);
        const list = Array.isArray(res?.streams) ? (res.streams as EventStream[]) : [];
        const teamList = Array.isArray(res?.teams) ? (res.teams as EventTeamSummary[]) : [];
        setStreams(list);
        setTeams(teamList);

        if (syncFormSlot) {
          const target = list.find((s) => s.kind === syncFormSlot) || null;
          setForm(target ? streamToForm(target) : { ...SLOT_DEFAULTS[syncFormSlot] });
        }
      } catch (e: any) {
        setErr(e?.message || 'Failed to load ceremony events');
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  // Load saved YouTube broadcast URLs (title + watchUrl only — stream keys stay in Streams → All Streams)
  useEffect(() => {
    if (!isAdmin || !token) return;
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/youtube/saved-streams', { cache: 'no-store' }, token);
        if (!active) return;
        const raw = Array.isArray(res?.streams) ? res.streams : [];
        const clean: SavedYouTubeOption[] = raw
          .filter((item: any) => item?.broadcastId && item?.watchUrl)
          .map((item: any) => ({
            broadcastId: String(item.broadcastId),
            purpose:
              item.purpose === 'opening' || item.purpose === 'champion' || item.purpose === 'auction'
                ? item.purpose
                : 'match',
            title: String(item.title || item.cameraName || 'YouTube Live'),
            watchUrl: String(item.watchUrl),
            createdAt: String(item.createdAt || ''),
          }));
        setSavedYtOptions(clean);
      } catch {
        // Non-blocking: manual URL paste always works
      }
    })();
    return () => {
      active = false;
    };
  }, [isAdmin, token]);

  // Initial load picks whichever slot is live (or Opening by default)
  useEffect(() => {
    if (!isAdmin || !token) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/api/admin/events', { cache: 'no-store' }, token);
        if (!active) return;
        const list = Array.isArray(res?.streams) ? (res.streams as EventStream[]) : [];
        const teamList = Array.isArray(res?.teams) ? (res.teams as EventTeamSummary[]) : [];
        setStreams(list);
        setTeams(teamList);
        const live = list.find((s) => s.status === 'live');
        const initialKind: EventStreamKind = live?.kind || 'opening';
        const initialStream = list.find((s) => s.kind === initialKind) || null;
        setActiveSlot(initialKind);
        setForm(initialStream ? streamToForm(initialStream) : { ...SLOT_DEFAULTS[initialKind] });
      } catch (e: any) {
        if (active) setErr(e?.message || 'Failed to load ceremony events');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isAdmin, token]);

  const selectSlot = (kind: EventStreamKind) => {
    setErr('');
    setMsg('');
    setEditingExtraId(null);
    setActiveSlot(kind);
    const existing = kind === 'opening' ? openingStream : championStream;
    setForm(existing ? streamToForm(existing) : { ...SLOT_DEFAULTS[kind] });
  };

  const parsedVideoId = useMemo(
    () => (form.youtubeUrl.trim() ? parseYouTubeVideoId(form.youtubeUrl) : null),
    [form.youtubeUrl]
  );

  const copyText = async (label: string, value: string) => {
    const clean = (value || '').trim();
    if (!clean) {
      setErr('Nothing to copy yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey((cur) => (cur === label ? null : cur)), 2000);
    } catch {
      setErr(`Copy blocked — copy manually: ${clean}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErr('');
    setMsg('');

    if (!form.title.trim()) {
      setErr('Enter a title for this ceremony.');
      return;
    }
    if (form.youtubeUrl.trim() && !parsedVideoId) {
      setErr('Invalid YouTube URL. Paste a live, watch, youtu.be, or shorts link.');
      return;
    }
    if (form.status === 'live' && !parsedVideoId) {
      setErr('Paste a YouTube Watch / Live URL before setting status to Live.');
      return;
    }

    const kind: EventStreamKind = selectedExistingStream?.kind || activeSlot;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        kind,
        status: form.status,
        headline: form.headline.trim() || null,
        youtubeUrl: form.youtubeUrl.trim() || '',
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
        venue: form.venue.trim() || null,
        winnerTeamId: kind === 'champion' ? form.winnerTeamId || null : null,
        exclusiveLive: form.status === 'live',
      };

      if (selectedExistingStream) {
        const res = await apiFetch(
          `/api/admin/events/${selectedExistingStream.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        );
        const saved = res?.stream as EventStream | undefined;
        setMsg(
          `Saved ${kind === 'opening' ? 'Opening Ceremony' : 'Final Champion'}! Public page updated.`
        );
        if (saved) setForm(streamToForm(saved));
      } else {
        if (form.id.trim()) payload.id = form.id.trim();
        const res = await apiFetch(
          '/api/admin/events',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        const created = res?.stream as EventStream | undefined;
        setMsg(
          `Created ${kind === 'opening' ? 'Opening Ceremony' : 'Final Champion'} at /events/${created?.id || form.id}!`
        );
        if (created) setForm(streamToForm(created));
      }
      await loadData(null);
    } catch (e: any) {
      setErr(e?.message || 'Could not save event');
    } finally {
      setSaving(false);
    }
  };

  /** 1-tap toggle to switch live broadcast cleanly between Opening Ceremony & Final Champion */
  const handleSwitchLive = async (
    targetStream: EventStream,
    nextStatus: EventStreamStatus,
    exclusiveLive = false
  ) => {
    if (!token) return;
    setErr('');
    setMsg('');
    if (nextStatus === 'live' && !targetStream.youtubeVideoId) {
      selectSlot(targetStream.kind);
      setErr(
        `Paste the YouTube Live URL for "${targetStream.title}" and click Save before going Live.`
      );
      return;
    }
    setBusyId(targetStream.id);
    try {
      const res = await apiFetch(
        `/api/admin/events/${targetStream.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus, exclusiveLive }),
        },
        token
      );
      const updated = res?.stream as EventStream | undefined;
      if (selectedExistingStream?.id === targetStream.id && updated) {
        setForm(streamToForm(updated));
      }
      if (nextStatus === 'live') {
        setMsg(
          `NOW LIVE: ${targetStream.kind === 'opening' ? 'Opening Ceremony' : 'Final Champion'}! Any previous live ceremony switched to Replay.`
        );
      } else if (nextStatus === 'upcoming') {
        setMsg(`"${targetStream.title}" is showing the Trophy Arena waiting screen.`);
      } else {
        setMsg(`"${targetStream.title}" switched to Replay / Champion Showcase.`);
      }
      await loadData(null);
    } catch (e: any) {
      setErr(e?.message || 'Could not switch stream status');
    } finally {
      setBusyId(null);
    }
  };

  const handleClearChat = async (s: EventStream) => {
    if (!token) return;
    setBusyId(s.id);
    setErr('');
    try {
      await apiFetch(`/api/admin/events/${s.id}/chat`, { method: 'DELETE' }, token);
      setMsg(`Cleared live chat for "${s.title}".`);
    } catch (e: any) {
      setErr(e?.message || 'Could not clear chat');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    setBusyId(id);
    setErr('');
    const deletedWasSelected = selectedExistingStream?.id === id || editingExtraId === id;
    try {
      await apiFetch(`/api/admin/events/${id}`, { method: 'DELETE' }, token);
      setConfirmDeleteId(null);
      if (editingExtraId === id) setEditingExtraId(null);
      setMsg('Event deleted.');
      await loadData(deletedWasSelected ? activeSlot : null);
    } catch (e: any) {
      setErr(e?.message || 'Could not delete event');
    } finally {
      setBusyId(null);
    }
  };

  const handleEditExtra = (s: EventStream) => {
    setErr('');
    setMsg('');
    setActiveSlot(s.kind);
    setEditingExtraId(s.id);
    setForm(streamToForm(s));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSlotCard = (kind: EventStreamKind, s: EventStream | null) => {
    const isOpening = kind === 'opening';
    const isSelected = !editingExtraId && activeSlot === kind;
    const isLive = s?.status === 'live';
    const isBusy = Boolean(s && busyId === s.id);
    const hasVideo = Boolean(s?.youtubeVideoId);

    return (
      <div
        key={kind}
        onClick={() => selectSlot(kind)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectSlot(kind);
          }
        }}
        className={`flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border p-4 text-left transition-all sm:p-5 ${
          isSelected
            ? 'border-amber-300 bg-gradient-to-br from-[#231907] via-[#120e07] to-[#1a1306] shadow-[0_0_28px_rgba(245,184,61,0.18)]'
            : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-amber-400/50'
        }`}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              {isOpening ? 'Slot 1 · Opening' : 'Slot 2 · Final'}
            </span>
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--gc-live)] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white motion-reduce:animate-none" />
                Live Now
              </span>
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">
                {s ? (s.status === 'upcoming' ? 'Waiting Screen' : 'Replay / Saved') : 'Not Set Up'}
              </span>
            )}
          </div>

          <h2 className="font-anton text-xl uppercase tracking-wide text-[var(--gc-text)] sm:text-2xl">
            {isOpening ? 'Opening Ceremony' : 'Final Champion'}
          </h2>
          <p className="text-xs text-[var(--gc-text-2)]">
            {s
              ? s.title
              : isOpening
              ? 'Start-of-tournament intro video & crowd hype chat.'
              : 'Grand finale broadcast, winner reveal & confetti showcase.'}
          </p>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--gc-text-3)]">
            <span className={hasVideo ? 'text-[var(--gc-green-ink)] font-semibold' : ''}>
              {hasVideo ? 'YouTube linked' : 'No YouTube URL'}
            </span>
            {s?.winnerTeamName && !isOpening && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-200">Winner: {s.winnerTeamName}</span>
              </>
            )}
            {s && typeof s.viewerCount === 'number' && s.viewerCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatCompactCount(s.viewerCount)} watching</span>
              </>
            )}
          </div>
        </div>

        {/* Quick 1-Tap Broadcast Buttons */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center gap-2 border-t border-[var(--gc-border)] pt-3"
        >
          {s ? (
            <>
              <button
                type="button"
                disabled={isBusy || isLive}
                onClick={() => handleSwitchLive(s, 'live', true)}
                className="min-h-[36px] rounded-lg bg-[var(--gc-live)] px-3 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                {isLive ? 'Currently Live' : `Go Live (${isOpening ? 'Opening' : 'Final'})`}
              </button>
              <Link
                href={`/events/${s.id}`}
                target="_blank"
                className="inline-flex min-h-[36px] items-center rounded-lg bg-[var(--gc-ochre)] px-3 text-xs font-bold text-[var(--gc-bg)]"
              >
                Open Stage
              </Link>
              <button
                type="button"
                onClick={() => copyText(`link-${s.id}`, buildEventShareUrl(s.id))}
                className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] px-3 text-xs font-semibold text-[var(--gc-text)]"
              >
                {copiedKey === `link-${s.id}` ? 'Copied!' : 'Copy Link'}
              </button>
              {confirmDeleteId === s.id ? (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(s.id)}
                    className="min-h-[36px] rounded-lg bg-[var(--gc-live)] px-3 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {isBusy ? 'Deleting…' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs font-semibold text-[var(--gc-text)]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDeleteId(s.id)}
                  className="min-h-[36px] rounded-lg border border-[var(--gc-live)]/35 bg-[var(--gc-live-tint)] px-3 text-xs font-semibold text-[var(--gc-live-ink)] hover:border-[var(--gc-live)]/60 disabled:opacity-50"
                >
                  Delete
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => selectSlot(kind)}
              className="min-h-[36px] rounded-lg bg-gradient-to-r from-amber-300 to-yellow-500 px-3.5 text-xs font-bold text-black"
            >
              Setup {isOpening ? 'Opening Ceremony' : 'Final Champion'}
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!isAdmin) return null;

  const isEditingChampion = (selectedExistingStream?.kind || activeSlot) === 'champion';
  const slugPreview =
    (form.id || form.title || 'ceremony')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'ceremony';

  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6">
      <AdminSubHeader
        title="Ceremony & Finals"
        subtitle="Switch smoothly between Opening Ceremony & Final Champion. Saved RTMP URLs & Stream Keys are kept in Admin → Streams → All Streams."
        action={
          <Link href="/events" target="_blank" className={btnGhost}>
            Open Public Lobby
          </Link>
        }
      />

      <AdminAlerts
        msg={msg}
        err={err}
        onClearMsg={() => setMsg('')}
        onClearErr={() => setErr('')}
      />

      {/* 1. MASTER 2-SLOT LIVE SWITCHER TOGGLE (Opening Ceremony vs Final Champion) */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-[var(--gc-text)]">
              Which Stream Is Active?
            </h2>
            <p className="text-xs text-[var(--gc-text-2)]">
              {liveStream
                ? `Currently broadcasting: ${
                    liveStream.kind === 'opening' ? 'Opening Ceremony' : 'Final Champion'
                  } (${liveStream.title}). Switching live automatically ends the other one.`
                : 'Tap either card below to set up, edit, or switch live between Opening & Final Champion.'}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-1">
            <button
              type="button"
              onClick={() => selectSlot('opening')}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                !editingExtraId && activeSlot === 'opening'
                  ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                  : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              Opening Ceremony
            </button>
            <button
              type="button"
              onClick={() => selectSlot('champion')}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-bold transition-colors ${
                !editingExtraId && activeSlot === 'champion'
                  ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                  : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              Final Champion
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {renderSlotCard('opening', openingStream)}
          {renderSlotCard('champion', championStream)}
        </div>
      </section>

      {/* 2. DEDICATED SLOT EDITOR */}
      <AdminCard
        title={
          editingExtraId
            ? `Editing Extra Event: /events/${editingExtraId}`
            : activeSlot === 'opening'
            ? selectedExistingStream
              ? `Configure Opening Ceremony (/events/${selectedExistingStream.id})`
              : 'Set Up Opening Ceremony'
            : selectedExistingStream
            ? `Configure Final Champion (/events/${selectedExistingStream.id})`
            : 'Set Up Final Champion'
        }
        action={
          selectedExistingStream ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyId === selectedExistingStream.id}
                onClick={() => handleSwitchLive(selectedExistingStream, 'upcoming')}
                className={`${btnGhost} !px-3 !text-xs sm:!px-4 sm:!text-sm`}
              >
                Waiting Screen
              </button>
              <button
                type="button"
                disabled={busyId === selectedExistingStream.id}
                onClick={() => handleSwitchLive(selectedExistingStream, 'live', true)}
                className="inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl bg-[var(--gc-live)] px-3.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45 sm:px-4 sm:text-sm"
              >
                Go Live
              </button>
              <button
                type="button"
                disabled={busyId === selectedExistingStream.id}
                onClick={() => handleSwitchLive(selectedExistingStream, 'ended')}
                className={`${btnGhost} !px-3 !text-xs sm:!px-4 sm:!text-sm`}
              >
                End / Replay
              </button>
            </div>
          ) : undefined
        }
      >
        {loading ? (
          <p className="py-6 text-center text-sm text-[var(--gc-text-2)]">Loading stream slots…</p>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">

            {/* Quick picker from Streams -> All Streams (URL & title only, no stream keys) */}
            {savedYtOptions.length > 0 && (
              <div className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)] sm:col-span-2">
                <span>Pick URL from All Streams (or paste below)</span>
                <select
                  value={
                    savedYtOptions.some((o) => o.watchUrl === form.youtubeUrl.trim())
                      ? form.youtubeUrl.trim()
                      : ''
                  }
                  onChange={(e) => {
                    const picked = savedYtOptions.find((o) => o.watchUrl === e.target.value);
                    if (picked) {
                      setForm((f) => ({ ...f, youtubeUrl: picked.watchUrl }));
                      setPreviewNonce((n) => n + 1);
                      setMsg(`Loaded "${picked.title}" URL — check preview below and click Save or Go Live.`);
                    }
                  }}
                  className={selectCls}
                >
                  <option value="">-- Choose a YouTube stream created in Streams tab --</option>
                  {savedYtOptions.map((opt) => (
                    <option key={opt.broadcastId} value={opt.watchUrl}>
                      [{opt.purpose === 'opening' ? 'Opening' : opt.purpose === 'champion' ? 'Final' : opt.purpose === 'auction' ? 'Auction' : 'Match'}] {opt.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Public YouTube Watch URL for viewers */}
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)] sm:col-span-2">
              YouTube Watch / Live URL (What viewers watch on the page)
              <input
                type="text"
                value={form.youtubeUrl}
                onChange={(e) => setForm((f) => ({ ...f, youtubeUrl: e.target.value }))}
                placeholder="https://www.youtube.com/live/... or https://youtu.be/..."
                className={inputCls}
              />
              {parsedVideoId && (
                <div className="mt-2 overflow-hidden rounded-2xl border border-amber-400/35 bg-[#090d14]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gc-border)] bg-[var(--gc-raised)] px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2 text-xs">
                      <span className="h-2 w-2 rounded-full bg-[var(--gc-green-ink)]" aria-hidden="true" />
                      <span className="font-semibold text-[var(--gc-green-ink)]">Live YouTube Preview</span>
                      <span className="truncate font-mono text-[11px] text-[var(--gc-text-3)]">
                        {parsedVideoId}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewNonce((n) => n + 1)}
                        className="min-h-[30px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-[11px] font-semibold text-[var(--gc-text)] hover:bg-[var(--gc-raised)]"
                      >
                        Reload
                      </button>
                      <a
                        href={getYouTubeWatchUrl(parsedVideoId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[30px] items-center rounded-lg border border-amber-400/40 bg-amber-300/10 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-300/20"
                      >
                        Open on YouTube ↗
                      </a>
                    </div>
                  </div>
                  <div className="relative aspect-video w-full bg-black">
                    {mountedOrigin ? (
                      <iframe
                        key={`${parsedVideoId}-${previewNonce}`}
                        src={buildYouTubeLiveEmbedUrl(parsedVideoId, {
                          autoplay: false,
                          muted: true,
                          hideControls: false,
                          enableJsApi: true,
                          origin: mountedOrigin,
                          widgetReferrer: mountedOrigin,
                        })}
                        title="Ceremony YouTube live preview"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="h-full w-full border-0"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <span className="text-xs text-[var(--gc-text-3)]">Loading preview…</span>
                      </div>
                    )}
                  </div>
                  <p className="px-3 py-2 text-[11px] font-normal text-[var(--gc-text-3)]">
                    Preview blocked or unavailable? In YouTube Studio → Edit broadcast → turn ON{' '}
                    <span className="font-semibold text-[var(--gc-text-2)]">Allow embedding</span>.
                  </p>
                </div>
              )}
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Event Title *
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                maxLength={100}
                className={inputCls}
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Public Page Slug
              <input
                type="text"
                value={form.id}
                disabled={Boolean(selectedExistingStream)}
                onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                maxLength={40}
                className={`${inputCls} ${selectedExistingStream ? 'opacity-60' : ''}`}
              />
              <span className="text-[11px] font-normal text-[var(--gc-text-3)]">
                Link: /events/{selectedExistingStream ? selectedExistingStream.id : slugPreview}
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Stage Mode
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as EventStreamStatus }))
                }
                className={selectCls}
              >
                <option value="upcoming">Upcoming (Trophy Arena Waiting Screen)</option>
                <option value="live">Live (Play YouTube Stream + Chat)</option>
                <option value="ended">Replay / Champion Showcase</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Banner Headline
              <input
                type="text"
                value={form.headline}
                onChange={(e) => setForm((f) => ({ ...f, headline: e.target.value }))}
                placeholder={isEditingChampion ? 'ONE LAST BATTLE' : 'OPENING NIGHT'}
                maxLength={48}
                className={inputCls}
              />
            </label>

            {isEditingChampion && (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)] sm:col-span-2">
                Winner Team (Shows Champion Gold Banner + Confetti)
                <select
                  value={form.winnerTeamId}
                  onChange={(e) => setForm((f) => ({ ...f, winnerTeamId: e.target.value }))}
                  className={selectCls}
                >
                  <option value="">No winner selected yet</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.shortName})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Scheduled Date & Time
              <input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setForm((f) => ({ ...f, scheduledAt: e.target.value }))}
                className={inputCls}
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
              Venue / Ground
              <input
                type="text"
                value={form.venue}
                onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                placeholder="Main Arena Ground"
                maxLength={100}
                className={inputCls}
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)] sm:col-span-2">
              Short Subtitle (optional)
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
                maxLength={160}
                className={inputCls}
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 sm:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
                {selectedExistingStream && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === selectedExistingStream.id}
                      onClick={() => handleClearChat(selectedExistingStream)}
                      className={btnGhost}
                    >
                      Clear Chat
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          'bottom-link',
                          buildEventShareUrl(selectedExistingStream.id)
                        )
                      }
                      className={btnGhost}
                    >
                      {copiedKey === 'bottom-link' ? 'Copied Link!' : 'Copy Share Link'}
                    </button>
                    {confirmDeleteId === selectedExistingStream.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === selectedExistingStream.id}
                          onClick={() => handleDelete(selectedExistingStream.id)}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--gc-live)] px-4 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {busyId === selectedExistingStream.id ? 'Deleting…' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === selectedExistingStream.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className={btnGhost}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === selectedExistingStream.id}
                        onClick={() => setConfirmDeleteId(selectedExistingStream.id)}
                        className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--gc-live)]/35 bg-[var(--gc-live-tint)] px-4 text-xs font-semibold text-[var(--gc-live-ink)] hover:border-[var(--gc-live)]/60 disabled:opacity-50"
                      >
                        Delete Event
                      </button>
                    )}
                  </>
                )}
              </div>

              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving
                  ? 'Saving…'
                  : selectedExistingStream
                  ? `Save ${isEditingChampion ? 'Final Champion' : 'Opening Ceremony'}`
                  : `Create ${isEditingChampion ? 'Final Champion' : 'Opening Ceremony'}`}
              </button>
            </div>
          </form>
        )}
      </AdminCard>

      {/* Extra events (if organiser had created more than 1 opening or champion event) */}
      {extraStreams.length > 0 && (
        <AdminCard title={`Other Saved Events (${extraStreams.length})`}>
          <div className="flex flex-col gap-3">
            {extraStreams.map((s) => {
              const isBusy = busyId === s.id;
              const isLive = s.status === 'live';
              const schedule = formatEventSchedule(s.scheduledAt);
              const thumb =
                isLive && s.youtubeVideoId
                  ? getYouTubeThumbUrl(s.youtubeVideoId, 'mqdefault')
                  : EVENT_TROPHY_ARENA_POSTER;

              return (
                <article
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-raised)]/40 p-4 sm:flex-row sm:items-center"
                >
                  <img
                    src={thumb}
                    alt={s.title}
                    className="aspect-video w-full shrink-0 rounded-xl border border-amber-400/25 object-cover sm:w-36"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold uppercase tracking-wider text-amber-300">
                        {s.kind === 'opening' ? 'Opening' : 'Champion'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={isLive ? 'font-bold text-[var(--gc-live-ink)]' : 'text-[var(--gc-text-3)]'}>
                        {s.status}
                      </span>
                      {schedule && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--gc-text-2)]">{schedule}</span>
                        </>
                      )}
                    </div>
                    <h3 className="truncate text-sm font-bold text-[var(--gc-text)]">{s.title}</h3>
                    <p className="font-mono text-[11px] text-[var(--gc-text-3)]">/events/{s.id}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEditExtra(s)}
                      className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)]"
                    >
                      Edit
                    </button>
                    {confirmDeleteId === s.id ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(s.id)}
                          className="min-h-[34px] rounded-lg bg-[var(--gc-live)] px-3 text-xs font-bold text-white"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)]"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(s.id)}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-live)]/35 px-3 text-xs font-semibold text-[var(--gc-live-ink)]"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </AdminCard>
      )}
    </main>
  );
}
