'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import {
  EVENT_TROPHY_ARENA_POSTER,
  formatCompactCount,
  formatEventSchedule,
  getYouTubeThumbUrl,
  type EventStream,
} from '@/lib/events';

/**
 * Shared real-time loader for /home ceremony streams (single fetch + single socket).
 */
export function useHomeEvents() {
  const [streams, setStreams] = useState<EventStream[]>([]);
  const [teamCount, setTeamCount] = useState(0);

  const loadEvents = useCallback(async (forceFresh = false) => {
    try {
      if (forceFresh) invalidateCache('/api/events');
      const res = await apiFetch(
        '/api/events',
        forceFresh ? { cache: 'no-store' } : undefined
      );
      const list = Array.isArray(res?.streams) ? (res.streams as EventStream[]) : [];
      const teams = Array.isArray(res?.teams) ? res.teams : [];
      setStreams(list);
      setTeamCount(teams.length);
    } catch {
      // Stay quiet on /home if events API is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    loadEvents(false);
  }, [loadEvents]);

  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);

    const joinLobby = () => socket.emit('event:lobby:join');
    const onUpdate = () => loadEvents(true);

    socket.on('connect', joinLobby);
    socket.on('event:list:update', onUpdate);
    if (socket.connected) joinLobby();

    return () => {
      socket.emit('event:lobby:leave');
      socket.disconnect();
    };
  }, [loadEvents]);

  return { streams, teamCount };
}

function HomeEventBannerInner({
  streams,
  teamCount,
}: {
  streams: EventStream[];
  teamCount: number;
}) {
  const [thumbFallback, setThumbFallback] = useState(false);

  const activeStreams = streams.filter((s) => s.status === 'live' || s.status === 'upcoming');
  const featured =
    activeStreams.find((s) => s.status === 'live') ||
    activeStreams.find((s) => s.kind === 'champion') ||
    activeStreams.find((s) => s.status === 'upcoming') ||
    null;

  useEffect(() => {
    setThumbFallback(false);
  }, [featured?.id, featured?.status, featured?.youtubeVideoId]);

  if (!featured) return null;

  const isLive = featured.status === 'live';
  const isUpcoming = featured.status === 'upcoming';
  const isChampion = featured.kind === 'champion';
  const schedule = formatEventSchedule(featured.scheduledAt);
  const useYouTubeThumb = isLive && Boolean(featured.youtubeVideoId);
  const thumb = useYouTubeThumb
    ? getYouTubeThumbUrl(featured.youtubeVideoId, thumbFallback ? 'hqdefault' : 'mqdefault')
    : EVENT_TROPHY_ARENA_POSTER;

  return (
    <section aria-label="Finals and ceremony broadcast">
      <div className="group flex flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-br from-[#161006] via-[#0e0c09] to-[#120d05] shadow-[0_14px_40px_rgba(245,158,11,0.12)] transition-colors hover:border-amber-300/80 sm:flex-row sm:items-stretch">
        <Link
          href={`/events/${featured.id}`}
          className="relative aspect-video w-full shrink-0 overflow-hidden bg-black sm:w-[240px] md:w-[280px]"
        >
          <img
            src={thumb}
            alt={featured.title}
            loading="eager"
            decoding="async"
            onError={() => {
              if (!thumbFallback) setThumbFallback(true);
            }}
            className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
          <span
            className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${
              isLive
                ? 'bg-[var(--gc-live)] text-white'
                : 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
            }`}
          >
            {isLive && <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />}
            {isLive
              ? isChampion
                ? 'Champion Live'
                : 'Opening Live'
              : 'Grand Finale'}
          </span>
          {isLive && typeof featured.viewerCount === 'number' && featured.viewerCount > 0 && (
            <span className="absolute bottom-2.5 right-3 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
              {formatCompactCount(featured.viewerCount)} watching
            </span>
          )}
        </Link>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-100/80">
              <span className="font-bold uppercase tracking-wider text-amber-300">
                {isChampion ? 'Championship Stage' : 'Opening Ceremony'}
              </span>
              {isUpcoming && schedule && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{schedule}</span>
                </>
              )}
              {teamCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {teamCount} {teamCount === 1 ? 'team' : 'teams'}
                  </span>
                </>
              )}
              {activeStreams.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{activeStreams.length} events</span>
                </>
              )}
            </div>
            <h2 className="truncate font-anton text-xl uppercase tracking-wide text-white sm:text-2xl">
              {featured.winnerTeamName && isChampion
                ? `${featured.winnerTeamName} — Champions`
                : featured.title}
            </h2>
            {(featured.subtitle || featured.venue) && (
              <p className="line-clamp-1 text-sm text-amber-100/75">
                {featured.subtitle || featured.venue}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/events/${featured.id}`}
              className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-xs font-bold transition-opacity hover:opacity-90 ${
                isLive
                  ? 'bg-[var(--gc-live)] text-white'
                  : 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
              }`}
            >
              {isLive ? 'Watch Live' : 'Open Arena'}
            </Link>
            <Link
              href="/events"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-amber-300/35 bg-black/50 px-3.5 text-xs font-semibold text-amber-100 hover:bg-black/70"
            >
              All Events
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Slim real-time Ceremony / Finals card shown at the top of /home strictly for
 * live or upcoming events. Ended ceremonies move down to HomeEndedEventsSection.
 */
export default function HomeEventBanner({
  streams,
  teamCount,
}: {
  streams?: EventStream[];
  teamCount?: number;
}) {
  if (streams !== undefined) {
    return <HomeEventBannerInner streams={streams} teamCount={teamCount ?? 0} />;
  }
  return <HomeEventBannerStandalone />;
}

function HomeEventBannerStandalone() {
  const { streams, teamCount } = useHomeEvents();
  return <HomeEventBannerInner streams={streams} teamCount={teamCount} />;
}

/**
 * Separate section at the bottom of /home for ended Opening & Champion ceremonies,
 * mirroring the "Recently finished" matches section.
 */
export function HomeEndedEventsSection({ streams }: { streams: EventStream[] }) {
  const ended = streams
    .filter((s) => s.status === 'ended')
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || '') - Date.parse(a.updatedAt || a.createdAt || ''));

  if (ended.length === 0) return null;

  return (
    <section aria-label="Finished ceremonies">
      <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-[var(--gc-border)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="gc-h2">Finished ceremonies</h2>
          <span className="gc-badge gc-badge--ghost">{ended.length}</span>
        </div>
        <Link href="/events" className="gc-section-action shrink-0">
          All events<Icon name="chevR" size={15} />
        </Link>
      </div>

      <div className="gc-mcgrid">
        {ended.slice(0, 6).map((s, i) => {
          const isChampion = s.kind === 'champion';
          const schedule = formatEventSchedule(s.scheduledAt);
          return (
            <Link
              key={s.id}
              href={`/events/${s.id}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] transition-colors hover:border-[var(--gc-border-strong)] opacity-0 animate-float-up"
              style={{ animationDelay: `${60 + i * 60}ms`, animationFillMode: 'forwards' }}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-[#0c1124]">
                <img
                  src={EVENT_TROPHY_ARENA_POSTER}
                  alt={s.title}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/22 to-transparent" />
                <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md bg-black/75 border border-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white/90">
                  {isChampion ? 'Champions' : 'Ended'}
                </span>
                <span className="absolute bottom-2.5 right-3 rounded-md bg-[#f3c53a] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[#151b34]">
                  Replay
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                <div className="min-w-0 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-text-3)]">
                    {isChampion ? 'Champion Ceremony' : 'Opening Ceremony'}
                  </p>
                  <h3 className="line-clamp-1 font-anton text-lg uppercase tracking-wide text-[var(--gc-text)]">
                    {s.winnerTeamName && isChampion
                      ? `${s.winnerTeamName} — Champions`
                      : s.title}
                  </h3>
                  {(s.subtitle || s.venue || schedule) && (
                    <p className="line-clamp-1 text-[12px] text-[var(--gc-text-2)]">
                      {s.winnerTeamName && isChampion
                        ? s.title
                        : s.subtitle || s.venue || schedule}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--gc-border)] pt-3">
                  <span className="truncate text-[11.5px] text-[var(--gc-text-3)]">
                    {s.venue || schedule || 'Ceremony replay'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--gc-ochre-ink)] shrink-0">
                    Watch replay
                    <Icon name="chevR" size={14} />
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
