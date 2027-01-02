'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import {
  EVENT_FINALS_PITCH_BANNER,
  EVENT_TROPHY_ARENA_POSTER,
  formatCompactCount,
  formatEventSchedule,
  getYouTubeThumbUrl,
  type EventStream,
  type EventTeamSummary,
} from '@/lib/events';

export default function EventsLobbyPage() {
  const [streams, setStreams] = useState<EventStream[]>([]);
  const [teams, setTeams] = useState<EventTeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<'all' | 'opening' | 'champion'>('all');

  const load = useCallback(async (forceFresh = false) => {
    try {
      if (forceFresh) invalidateCache('/api/events');
      const res = await apiFetch(
        '/api/events',
        forceFresh ? { cache: 'no-store' } : undefined
      );
      setStreams(Array.isArray(res?.streams) ? (res.streams as EventStream[]) : []);
      setTeams(Array.isArray(res?.teams) ? (res.teams as EventTeamSummary[]) : []);
    } catch {
      // Keep calm empty state on network blip
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);
    const join = () => socket.emit('event:lobby:join');
    const onUpdate = () => load(true);
    socket.on('connect', join);
    socket.on('event:list:update', onUpdate);
    if (socket.connected) join();
    return () => {
      socket.emit('event:lobby:leave');
      socket.disconnect();
    };
  }, [load]);

  const liveCount = streams.filter((s) => s.status === 'live').length;

  return (
    <AppShell liveCount={liveCount}>
      <main className="mx-auto flex w-full max-w-[1140px] flex-col gap-7 px-4 pb-24 pt-5 sm:px-5 sm:pt-6">
        {/* Image 1 inspired vibrant Green + Royal Blue Finals Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#042d19] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <img
            src={EVENT_FINALS_PITCH_BANNER}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-85"
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/78 via-black/45 to-black/25"
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col gap-3 px-6 py-10 sm:px-10 sm:py-14">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
              Opening Night · Champion Ceremony
            </p>
            <h1 className="font-anton text-[clamp(42px,8vw,78px)] uppercase leading-[0.88] tracking-[0.02em] text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
              FINALS
            </h1>
            <p className="max-w-lg text-sm font-medium text-white/90 sm:text-base">
              {teams.length > 0
                ? `${teams.length} teams · 1 trophy · 1 champion. Watch the opening ceremony and winner celebration live.`
                : 'Watch the opening ceremony and winner celebration live with real-time crowd chat.'}
            </p>
          </div>
        </section>

        {/* Opening / Final Champion Switcher Toggle */}
        {!loading && streams.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-1">
              {(
                [
                  { id: 'all', label: 'All Events' },
                  { id: 'opening', label: 'Opening Ceremony' },
                  { id: 'champion', label: 'Final Champion' },
                ] as const
              ).map((tab) => {
                const active = kindFilter === tab.id;
                const hasLive =
                  tab.id !== 'all' &&
                  streams.some((s) => s.kind === tab.id && s.status === 'live');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setKindFilter(tab.id)}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                        : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    {hasLive && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[var(--gc-live)]"
                        aria-hidden="true"
                      />
                    )}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Events Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-[260px] rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]"
              />
            ))}
          </div>
        ) : streams.length === 0 ? (
          <section className="flex flex-col items-center gap-3 rounded-2xl border border-amber-400/30 bg-[var(--gc-surface)] px-6 py-14 text-center">
            <img
              src={EVENT_TROPHY_ARENA_POSTER}
              alt="Championship trophy arena"
              className="h-28 w-44 rounded-xl border border-amber-300/35 object-cover"
            />
            <h2 className="font-anton text-2xl uppercase tracking-wide text-[var(--gc-text)]">
              Stage warming up
            </h2>
            <p className="max-w-md text-sm text-[var(--gc-text-2)]">
              No ceremony or finals broadcast is scheduled yet. As soon as the organiser creates one, it will appear right here live.
            </p>
            <Link
              href="/home"
              className="mt-2 inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gc-brand)] px-5 text-xs font-bold text-[var(--gc-brand-on)]"
            >
              Back to Home
            </Link>
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {streams
              .filter((s) => kindFilter === 'all' || s.kind === kindFilter)
              .map((s) => {
              const isLive = s.status === 'live';
              const isUpcoming = s.status === 'upcoming';
              const isChampion = s.kind === 'champion';
              const thumb =
                isLive && s.youtubeVideoId
                  ? getYouTubeThumbUrl(s.youtubeVideoId, 'hqdefault')
                  : EVENT_TROPHY_ARENA_POSTER;
              const schedule = formatEventSchedule(s.scheduledAt);
              const badgeText = isLive ? 'Live' : isUpcoming ? 'Upcoming' : 'Replay';

              return (
                <Link
                  key={s.id}
                  href={`/events/${s.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] transition-colors hover:border-[var(--gc-border-strong)]"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-[#0c1124]">
                    <img
                      src={thumb}
                      alt={s.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/22 to-transparent" />
                    <span
                      className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] tabular-nums ${
                        isLive
                          ? 'bg-[var(--gc-live)] text-white'
                          : 'bg-[#f3c53a] text-[#151b34]'
                      }`}
                    >
                      {isLive && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      {badgeText}
                    </span>
                    {isLive && typeof s.viewerCount === 'number' && s.viewerCount > 0 && (
                      <span className="absolute bottom-2.5 right-3 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                        {formatCompactCount(s.viewerCount)} watching
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-text-3)]">
                        {isChampion ? 'Champion Ceremony' : 'Opening Ceremony'}
                      </p>
                      <h2 className="line-clamp-1 font-anton text-lg uppercase tracking-wide text-[var(--gc-text)]">
                        {s.title}
                      </h2>
                      {s.winnerTeamName && isChampion && (
                        <p className="text-xs font-semibold text-[var(--gc-brand)]">
                          Winner: {s.winnerTeamName}
                        </p>
                      )}
                      {s.subtitle && (
                        <p className="line-clamp-2 text-xs text-[var(--gc-text-2)]">{s.subtitle}</p>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--gc-text-3)]">
                      {schedule && <span>{schedule}</span>}
                      {schedule && s.venue && <span aria-hidden="true">·</span>}
                      {s.venue && <span className="truncate">{s.venue}</span>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </main>
    </AppShell>
  );
}
