'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import { useAuthStore } from '@/store/authStore';
import {
  formatAuctionSchedule,
  formatCompactCount,
  getYouTubeThumbUrl,
  type AuctionStream,
} from '@/lib/auction';

/**
 * Displays the featured Live / Upcoming / Replay Auction Stream right on /home
 * so viewers never need to type /auction into the URL bar. Updates in real time
 * over the isolated auctions:lobby Socket.IO room.
 */
export default function HomeAuctionBanner() {
  const { user, _hasHydrated } = useAuthStore();
  const isAdmin = _hasHydrated && user?.role === 'admin';

  const [featured, setFeatured] = useState<AuctionStream | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [thumbFallback, setThumbFallback] = useState(false);

  const loadAuctions = useCallback(async (forceFresh = false) => {
    try {
      if (forceFresh) invalidateCache('/api/auctions');
      const res = await apiFetch(
        '/api/auctions',
        forceFresh ? { cache: 'no-store' } : undefined
      );
      const list = Array.isArray(res?.streams) ? (res.streams as AuctionStream[]) : [];
      setTotalCount(list.length);
      const pick =
        list.find((s) => s.status === 'live') ||
        list.find((s) => s.status === 'upcoming') ||
        list[0] ||
        null;
      setFeatured(pick);
      setThumbFallback(false);
    } catch {
      // Keep /home quiet if auction endpoint is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    loadAuctions(false);
  }, [loadAuctions]);

  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);

    const joinLobby = () => socket.emit('auction:lobby:join');
    const onUpdate = () => loadAuctions(true);

    socket.on('connect', joinLobby);
    socket.on('auction:list:update', onUpdate);
    if (socket.connected) joinLobby();

    return () => {
      socket.emit('auction:lobby:leave');
      socket.disconnect();
    };
  }, [loadAuctions]);

  // No auction stream created yet: stay hidden for regular viewers, offer 1-tap shortcut for admins
  if (!featured) {
    if (!isAdmin) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--gc-text)]">Live Auction Stream</p>
          <p className="text-xs text-[var(--gc-text-2)]">
            Go live with YouTube and manage teams right from here.
          </p>
        </div>
        <Link
          href="/admin/auction"
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gc-brand)] px-4 text-xs font-bold text-[var(--gc-brand-on)] transition-transform active:scale-[0.98]"
        >
          Manage Auction
        </Link>
      </div>
    );
  }

  const isLive = featured.status === 'live';
  const isUpcoming = featured.status === 'upcoming';
  const schedule = formatAuctionSchedule(featured.scheduledAt);
  const teamCount = featured.teams?.length || 0;
  const thumb = getYouTubeThumbUrl(featured.youtubeVideoId, thumbFallback ? 'hqdefault' : 'mqdefault');

  return (
    <section aria-label="Live auction stream">
      <div className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] transition-colors hover:border-[var(--gc-brand)]/60 sm:flex-row sm:items-stretch">
        <Link
          href={`/auction/${featured.id}`}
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
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          <span
            className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider ${
              isLive
                ? 'bg-[var(--gc-live)] text-white'
                : isUpcoming
                ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                : 'bg-black/75 text-white/90'
            }`}
          >
            {isLive && <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />}
            {isLive ? 'Live Auction' : isUpcoming ? 'Upcoming Auction' : 'Auction Replay'}
          </span>
          {isLive && typeof featured.viewerCount === 'number' && featured.viewerCount > 0 && (
            <span className="absolute bottom-2.5 right-3 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
              {formatCompactCount(featured.viewerCount)} watching
            </span>
          )}
        </Link>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--gc-text-2)]">
              <span className="font-semibold text-[var(--gc-brand)]">Auction Broadcast</span>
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
                  <span className="tabular-nums">{totalCount} streams</span>
                </>
              )}
            </div>
            <h2 className="truncate text-lg font-bold tracking-tight text-[var(--gc-text)] sm:text-xl">
              {featured.title}
            </h2>
            {featured.subtitle && (
              <p className="line-clamp-1 text-sm text-[var(--gc-text-2)]">{featured.subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/auction/${featured.id}`}
              className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-xs font-bold transition-transform active:scale-[0.98] ${
                isLive
                  ? 'bg-[var(--gc-live)] text-white'
                  : 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
              }`}
            >
              {isLive ? 'Watch Live' : isUpcoming ? 'Open Stream' : 'Watch Replay'}
            </Link>
            <Link
              href="/auction"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] px-3.5 text-xs font-semibold text-[var(--gc-text)] hover:opacity-90"
            >
              All Auctions
            </Link>
            {isAdmin && (
              <Link
                href="/admin/auction"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-[var(--gc-border)] px-3.5 text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
              >
                Manage
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
