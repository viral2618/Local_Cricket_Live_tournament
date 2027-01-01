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
  formatCompactCount,
  formatEventSchedule,
  getYouTubeThumbUrl,
  parseYouTubeVideoId,
  toDateTimeLocalValue,
  type EventStream,
  type EventStreamKind,
  type EventStreamStatus,
  type EventTeamSummary,
} from '@/lib/events';

const EMPTY_FORM = {
  id: '',
  title: '',
  subtitle: '',
  kind: 'champion' as EventStreamKind,
  status: 'upcoming' as EventStreamStatus,
  headline: 'ONE LAST BATTLE',
  youtubeUrl: '',
  scheduledAt: '',
  venue: '',
  winnerTeamId: '',
};

export default function AdminEventsPage() {
  const { token, isAdmin } = useAdminGuard();

  const [streams, setStreams] = useState<EventStream[]>([]);
  const [teams, setTeams] = useState<EventTeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/events', { cache: 'no-store' }, token);
      setStreams(Array.isArray(res?.streams) ? (res.streams as EventStream[]) : []);
      setTeams(Array.isArray(res?.teams) ? (res.teams as EventTeamSummary[]) : []);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load ceremony events');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAdmin && token) loadData();
  }, [isAdmin, token, loadData]);

  const parsedVideoId = useMemo(
    () => (form.youtubeUrl.trim() ? parseYouTubeVideoId(form.youtubeUrl) : null),
    [form.youtubeUrl]
  );

  const resetForm = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const handleEdit = (s: EventStream) => {
    setErr('');
    setMsg('');
    setEditingId(s.id);
    setForm({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle || '',
      kind: s.kind,
      status: s.status,
      headline: s.headline || (s.kind === 'opening' ? 'OPENING NIGHT' : 'ONE LAST BATTLE'),
      youtubeUrl: s.youtubeVideoId ? `https://www.youtube.com/watch?v=${s.youtubeVideoId}` : '',
      scheduledAt: toDateTimeLocalValue(s.scheduledAt),
      venue: s.venue || '',
      winnerTeamId: s.winnerTeamId || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErr('');
    setMsg('');

    if (!form.title.trim()) {
      setErr('Enter an event title.');
      return;
    }
    if (form.youtubeUrl.trim() && !parsedVideoId) {
      setErr('That YouTube link does not look valid. Paste a watch, live, share, or shorts URL.');
      return;
    }
    if (form.status === 'live' && !parsedVideoId) {
      setErr('Paste a YouTube link before setting status to Live.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        subtitle: form.subtitle.trim() || null,
        kind: form.kind,
        status: form.status,
        headline: form.headline.trim() || null,
        youtubeUrl: form.youtubeUrl.trim() || '',
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
        venue: form.venue.trim() || null,
        winnerTeamId: form.winnerTeamId || null,
      };

      if (editingId) {
        await apiFetch(`/api/admin/events/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }, token);
        setMsg(`Updated "${form.title.trim()}" — all open viewer screens updated live.`);
      } else {
        if (form.id.trim()) payload.id = form.id.trim();
        const res = await apiFetch('/api/admin/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        }, token);
        const createdId = res?.stream?.id || '';
        setMsg(`Created "${form.title.trim()}"${createdId ? ` at /events/${createdId}` : ''}.`);
      }
      resetForm();
      await loadData();
    } catch (e: any) {
      setErr(e?.message || 'Could not save event');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (s: EventStream, status: EventStreamStatus) => {
    if (!token) return;
    setErr('');
    setMsg('');
    if (status === 'live' && !s.youtubeVideoId) {
      setErr('Edit this event and paste a YouTube link before going Live.');
      return;
    }
    setBusyId(s.id);
    try {
      await apiFetch(`/api/admin/events/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, token);
      setMsg(`"${s.title}" is now ${status === 'ended' ? 'Replay / Showcase' : status}.`);
      await loadData();
    } catch (e: any) {
      setErr(e?.message || 'Could not change status');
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
    try {
      await apiFetch(`/api/admin/events/${id}`, { method: 'DELETE' }, token);
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      setMsg('Event deleted.');
      await loadData();
    } catch (e: any) {
      setErr(e?.message || 'Could not delete event');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyLink = async (id: string) => {
    const url = buildEventShareUrl(id);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setErr(`Copy this link manually: ${url}`);
    }
  };

  if (!isAdmin) return null;

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 pb-24 pt-6 sm:px-6">
      <AdminSubHeader
        title="Ceremony & Finals"
        subtitle="Launch your Trophy Arena waiting screen, Opening Ceremony live stream, and Champion Winner celebration with live chat."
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

      {/* Create / Edit Form */}
      <AdminCard
        title={editingId ? `Edit Event: /events/${editingId}` : 'Create Ceremony or Finals Event'}
        action={
          editingId ? (
            <button type="button" onClick={resetForm} className={btnGhost}>
              Cancel Edit
            </button>
          ) : undefined
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
            Event Title *
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Grand Finale — Champion Ceremony"
              maxLength={100}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
            Custom URL Slug (optional)
            <input
              type="text"
              value={form.id}
              disabled={Boolean(editingId)}
              onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
              placeholder="grand-final"
              maxLength={40}
              className={`${inputCls} ${editingId ? 'opacity-60' : ''}`}
            />
            <span className="text-[11px] font-normal text-[var(--gc-text-3)]">
              Public link: /events/{(form.id || form.title || 'your-slug')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 36) || 'grand-final'}
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
            Ceremony Type
            <select
              value={form.kind}
              onChange={(e) => {
                const kind = e.target.value as EventStreamKind;
                setForm((f) => ({
                  ...f,
                  kind,
                  headline:
                    f.headline === 'ONE LAST BATTLE' || f.headline === 'OPENING NIGHT'
                      ? kind === 'opening'
                        ? 'OPENING NIGHT'
                        : 'ONE LAST BATTLE'
                      : f.headline,
                }));
              }}
              className={selectCls}
            >
              <option value="champion">Champion Ceremony (Final / Winner)</option>
              <option value="opening">Opening Ceremony (Start Match Video)</option>
            </select>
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
              placeholder="ONE LAST BATTLE"
              maxLength={48}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)]">
            Winner Team (Champion Mode)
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

          <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--gc-text-2)] sm:col-span-2">
            YouTube Live / Video URL (optional while Upcoming)
            <input
              type="text"
              value={form.youtubeUrl}
              onChange={(e) => setForm((f) => ({ ...f, youtubeUrl: e.target.value }))}
              placeholder="https://www.youtube.com/live/... or https://youtu.be/..."
              className={inputCls}
            />
            {parsedVideoId && (
              <div className="mt-1 flex items-center gap-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] p-2">
                <img
                  src={getYouTubeThumbUrl(parsedVideoId, 'mqdefault')}
                  alt="YouTube preview"
                  className="h-12 w-20 rounded-lg object-cover"
                />
                <div className="min-w-0 text-xs">
                  <p className="font-semibold text-[var(--gc-green-ink)]">Valid YouTube Video</p>
                  <p className="truncate font-mono text-[11px] text-[var(--gc-text-3)]">
                    ID: {parsedVideoId}
                  </p>
                </div>
              </div>
            )}
          </label>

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
              placeholder="Join the crowd chat and celebrate our champions live!"
              maxLength={160}
              className={inputCls}
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 sm:col-span-2">
            <p className="text-xs text-[var(--gc-text-3)]">
              {teams.length > 0
                ? `${teams.length} tournament team logos auto-orbit on the Trophy Arena waiting screen.`
                : 'Add teams in Teams & Players to show their logos around the Trophy Arena.'}
            </p>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </AdminCard>

      {/* Events List */}
      <AdminCard title={`Scheduled & Active Events (${streams.length})`}>
        {loading ? (
          <p className="py-6 text-center text-sm text-[var(--gc-text-2)]">Loading events…</p>
        ) : streams.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <img
              src={EVENT_TROPHY_ARENA_POSTER}
              alt=""
              className="h-24 w-40 rounded-xl border border-amber-400/35 object-cover"
            />
            <p className="text-sm font-semibold text-[var(--gc-text)]">No events created yet</p>
            <p className="max-w-sm text-xs text-[var(--gc-text-2)]">
              Use the form above to create an Opening Ceremony or Champion Ceremony event.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {streams.map((s) => {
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
                  className="flex flex-col gap-4 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-raised)]/40 p-4 sm:flex-row sm:items-start"
                >
                  <img
                    src={thumb}
                    alt={s.title}
                    className="aspect-video w-full shrink-0 rounded-xl border border-amber-400/30 object-cover sm:w-44"
                  />

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-bold uppercase tracking-wider ${
                          isLive
                            ? 'text-[var(--gc-live-ink)]'
                            : s.status === 'upcoming'
                            ? 'text-[var(--gc-ochre-ink)]'
                            : 'text-[var(--gc-text-3)]'
                        }`}
                      >
                        {s.status === 'ended' ? 'Replay / Showcase' : s.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[var(--gc-text-2)]">
                        {s.kind === 'opening' ? 'Opening Ceremony' : 'Champion Ceremony'}
                      </span>
                      {typeof s.viewerCount === 'number' && s.viewerCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-[var(--gc-text-2)]">
                            {formatCompactCount(s.viewerCount)} watching
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="truncate text-base font-bold text-[var(--gc-text)]">{s.title}</h3>
                    <p className="font-mono text-xs text-[var(--gc-text-3)]">/events/{s.id}</p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--gc-text-2)]">
                      {schedule && <span>{schedule}</span>}
                      {s.venue && <span>Venue: {s.venue}</span>}
                      {s.winnerTeamName && (
                        <span className="font-semibold text-amber-400">
                          Winner: {s.winnerTeamName}
                        </span>
                      )}
                      {!s.youtubeVideoId && (
                        <span className="text-[var(--gc-ochre-ink)]">No YouTube link yet</span>
                      )}
                    </div>

                    {/* Quick Status Switcher */}
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || s.status === 'upcoming'}
                        onClick={() => handleQuickStatus(s, 'upcoming')}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)] disabled:opacity-45"
                      >
                        Waiting Screen
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || s.status === 'live'}
                        onClick={() => handleQuickStatus(s, 'live')}
                        className="min-h-[34px] rounded-lg bg-[var(--gc-live)] px-3 text-xs font-bold text-white disabled:opacity-45"
                      >
                        Go Live
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || s.status === 'ended'}
                        onClick={() => handleQuickStatus(s, 'ended')}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)] disabled:opacity-45"
                      >
                        Replay / End
                      </button>
                    </div>

                    {/* Utility Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Link
                        href={`/events/${s.id}`}
                        target="_blank"
                        className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--gc-ochre)] px-3 text-xs font-bold text-[var(--gc-bg)]"
                      >
                        Open Stage
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(s.id)}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)]"
                      >
                        {copiedId === s.id ? 'Copied!' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(s)}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleClearChat(s)}
                        className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text-2)]"
                      >
                        Clear Chat
                      </button>

                      {confirmDeleteId === s.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(s.id)}
                            className="min-h-[34px] rounded-lg bg-[var(--gc-live)] px-3 text-xs font-bold text-white"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-2.5 text-xs text-[var(--gc-text)]"
                          >
                            Cancel
                          </button>
                        </div>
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
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </AdminCard>
    </main>
  );
}
