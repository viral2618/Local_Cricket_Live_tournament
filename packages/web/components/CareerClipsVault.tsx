'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { Icon } from '@/components/Icon';

interface PlayerClipItem {
  id: string;
  matchId: string;
  matchTitle: string;
  venue: string;
  matchDate: string;
  type: '4' | '6' | 'W';
  label: string;
  batter: string;
  ytVideoId: string;
  ytSeconds: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  created_at: string;
}

interface PlayerClipsResponse {
  player: string;
  counts: { total: number; sixes: number; fours: number; wickets: number };
  clips: PlayerClipItem[];
}

type ClipFilter = 'all' | '6' | '4' | 'W';

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function fmtDate(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function badgeStyle(type: '4' | '6' | 'W'): { bg: string; label: string } {
  if (type === '6') return { bg: 'bg-[var(--gc-green)] text-[var(--gc-bg)]', label: '6' };
  if (type === 'W') return { bg: 'bg-[var(--gc-live)] text-white', label: 'W' };
  return { bg: 'bg-[var(--gc-slate)] text-[var(--gc-bg)]', label: '4' };
}

export default function CareerClipsVault({ playerName }: { playerName: string }) {
  const [data, setData] = useState<PlayerClipsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ClipFilter>('all');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const trimmed = (playerName || '').trim();
    if (trimmed.length < 2) {
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFilter('all');
    apiFetch(`/api/growth/player-clips?name=${encodeURIComponent(trimmed)}`, { cache: 'no-store' })
      .then((res) => {
        if (!cancelled) setData(res && Array.isArray(res.clips) ? res : null);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [playerName]);

  const clips = data?.clips || [];
  const counts = data?.counts || { total: 0, sixes: 0, fours: 0, wickets: 0 };
  const visibleClips = filter === 'all' ? clips : clips.filter((c) => c.type === filter);

  const tabs: { key: ClipFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: counts.total },
    { key: '6', label: '6s', count: counts.sixes },
    { key: '4', label: '4s', count: counts.fours },
    { key: 'W', label: 'Wickets', count: counts.wickets },
  ];

  return (
    <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6 flex flex-col gap-4 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-anton text-[22px] leading-none text-[var(--gc-text)]">
            Career Clips Vault
          </h2>
          <p className="text-[13px] text-[var(--gc-text-3)] mt-1.5 leading-relaxed">
            Every 4, 6, and wicket recorded for <span className="font-semibold text-[var(--gc-text)]">{playerName}</span> across matches.
          </p>
        </div>

        {counts.total > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {tabs.map((t) => {
              const on = filter === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFilter(t.key)}
                  className={`min-h-[34px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    on
                      ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                      : 'bg-[var(--gc-sunken)] text-[var(--gc-text-2)] border border-[var(--gc-border)] hover:border-[var(--gc-border-strong)]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className={`tabular-nums text-[11px] ${on ? 'opacity-85' : 'text-[var(--gc-text-3)]'}`}>
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 animate-pulse">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="aspect-video rounded-xl bg-[var(--gc-skeleton-b)]" />
              <div className="h-3.5 w-3/4 rounded bg-[var(--gc-skeleton-b)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--gc-skeleton-a)]" />
            </div>
          ))}
        </div>
      ) : clips.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-4 py-7 text-center flex flex-col items-center gap-2">
          <div className="w-10 h-10 rounded-full bg-[var(--gc-raised)] border border-[var(--gc-border)] grid place-items-center text-[var(--gc-text-3)]">
            <Icon name="video" size={18} />
          </div>
          <p className="text-[13.5px] font-semibold text-[var(--gc-text)]">No career clips yet</p>
          <p className="text-[12.5px] text-[var(--gc-text-3)] max-w-sm leading-relaxed">
            When a scorer tags a 4, 6, or wicket under &ldquo;{playerName}&rdquo; during a streamed match, your clip lands here automatically.
          </p>
        </div>
      ) : visibleClips.length === 0 ? (
        <p className="text-[13px] text-[var(--gc-text-3)] py-4 text-center">
          No clips in this filter yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleClips.map((clip) => {
            const badge = badgeStyle(clip.type);
            const hasThumb = Boolean(clip.ytVideoId) && !brokenThumbs[clip.id];
            const href = `/match/${clip.matchId}/highlights?clip=${encodeURIComponent(clip.id)}`;
            const dateStr = fmtDate(clip.matchDate || clip.created_at);
            return (
              <Link
                key={`${clip.matchId}:${clip.id}`}
                href={href}
                className="group rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] overflow-hidden hover:border-[var(--gc-brand)] transition-colors flex flex-col"
              >
                <div className="relative aspect-video bg-[var(--gc-raised)] overflow-hidden">
                  {hasThumb ? (
                    <img
                      src={`https://i.ytimg.com/vi/${clip.ytVideoId}/mqdefault.jpg`}
                      alt={clip.label}
                      loading="lazy"
                      onError={() => setBrokenThumbs((prev) => ({ ...prev, [clip.id]: true }))}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[var(--gc-text-3)]">
                      <Icon name="video" size={24} />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                  <span
                    className={`absolute top-2 left-2 min-w-[26px] h-[26px] px-1.5 rounded-md text-[12px] font-bold grid place-items-center shadow-sm ${badge.bg}`}
                  >
                    {badge.label}
                  </span>
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono tabular-nums">
                    {fmtTime(clip.startSec)}
                  </span>
                  <span className="absolute inset-0 grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="w-10 h-10 rounded-full bg-black/65 border border-white/25 grid place-items-center text-white">
                      <Icon name="play" size={16} />
                    </span>
                  </span>
                </div>
                <div className="p-3 flex flex-col gap-1 min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--gc-text)] truncate">
                    {clip.label}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--gc-text-3)] min-w-0">
                    <span className="truncate">{clip.matchTitle}</span>
                    {dateStr && <span className="shrink-0 tabular-nums">{dateStr}</span>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
