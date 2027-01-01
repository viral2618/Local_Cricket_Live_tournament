'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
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
 * Slim real-time Ceremony / Finals card shown on /home only when at least one
 * event stream exists. Listens to the isolated events:lobby Socket.IO room.
 */
export default function HomeEventBanner() {
  const [featured, setFeatured] = useState<EventStream | null>(null);
  const [teamCount, setTeamCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [thumbFallback, setThumbFallback] = useState(false);

  const loadEvents = useCallback(async (forceFresh = false) => {
    try {
      if (forceFresh) invalidateCache('/api/events');
      const res = await apiFetch(
        '/api/events',
        forceFresh ? { cache: 'no-store' } : undefined
      );
      const list = Array.isArray(res?.streams) ? (res.streams as EventStream[]) : [];
      const teams = Array.isArray(res?.teams) ? res.teams : [];
      setTotalCount(list.length);
      setTeamCount(teams.length);
      const pick =
        list.find((s) => s.status === 'live') ||
        list.find((s) => s.kind === 'champion' && s.winnerTeamName) ||
        list.find((s) => s.status === 'upcoming') ||
        list[0] ||
        null;
      setFeatured(pick);
      setThumbFallback(false);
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
              : isUpcoming
              ? 'Grand Finale'
              : isChampion
              ? 'Champions'
              : 'Replay'}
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
              {totalCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{totalCount} events</span>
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
              {isLive ? 'Watch Live' : isUpcoming ? 'Open Arena' : 'Watch Replay'}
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
