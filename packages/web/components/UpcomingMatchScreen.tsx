'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/Ui';

interface UpcomingMatchScreenProps {
  matchId: string;
  title: string;
  venue?: string;
  matchDate?: string;
  onRefresh?: () => void;
}

function splitTeams(title: string): [string, string] {
  const parts = String(title || '').split(/\s+vs\.?\s+/i);
  if (parts.length >= 2) {
    return [parts[0].trim() || 'Team A', parts[1].split(' - ')[0].trim() || 'Team B'];
  }
  return [title || 'Match', 'Opponent'];
}

function getCountdown(targetIso?: string) {
  if (!targetIso) return null;
  const targetMs = new Date(targetIso).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diff = Math.max(0, targetMs - Date.now());
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return {
    started: diff <= 0,
    days,
    hours,
    mins,
    secs,
  };
}

export default function UpcomingMatchScreen({
  title,
  venue,
  matchDate,
  onRefresh,
}: UpcomingMatchScreenProps) {
  const router = useRouter();
  const [teamA, teamB] = splitTeams(title);
  const [countdown, setCountdown] = useState(() => getCountdown(matchDate));
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setCountdown(getCountdown(matchDate));
    if (!matchDate) return;
    const t = window.setInterval(() => setCountdown(getCountdown(matchDate)), 1000);
    return () => window.clearInterval(t);
  }, [matchDate]);

  const formattedDate = (() => {
    if (!matchDate) return 'Schedule TBA';
    const d = new Date(matchDate);
    if (Number.isNaN(d.getTime())) return 'Schedule TBA';
    return d.toLocaleString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  })();

  const handleRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await Promise.resolve(onRefresh());
    } finally {
      window.setTimeout(() => setRefreshing(false), 450);
    }
  };

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-3.5 sm:px-6 pt-8 pb-[max(6rem,calc(5.5rem+env(safe-area-inset-bottom,0px)))] lg:py-10 relative overflow-hidden"
      style={{ background: 'var(--gc-bg)' }}
    >
      {/* Subtle broadcast glow backdrops */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] sm:w-[520px] h-[360px] sm:h-[520px] rounded-full opacity-20 blur-3xl animate-pulse"
          style={{ background: 'radial-gradient(circle, var(--gc-brand) 0%, transparent 70%)' }}
        />
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[250px] sm:w-[340px] h-[250px] sm:h-[340px] rounded-full border border-[var(--gc-brand)]/25 animate-ping"
          style={{ animationDuration: '3.2s' }}
        />
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[180px] sm:w-[230px] h-[180px] sm:h-[230px] rounded-full border border-[var(--gc-slate)]/25"
        />
      </div>

      <main className="relative z-10 w-full max-w-[460px] rounded-[24px] sm:rounded-[28px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)]/95 backdrop-blur-xl px-4 py-7 sm:px-8 sm:py-10 text-center shadow-[0_24px_80px_rgba(0,0,0,0.32)]">
        {/* Animated radar crest */}
        <div className="mx-auto mb-4 sm:mb-5 relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-[var(--gc-brand)]/45 animate-ping"
            style={{ animationDuration: '2.2s' }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-1.5 rounded-full bg-[var(--gc-brand-tint)] border border-[var(--gc-brand)]/40"
          />
          <Icon name="clock" size={24} className="relative text-[var(--gc-brand)]" />
        </div>

        <p className="inline-flex items-center justify-center gap-2 text-[11px] sm:text-[11.5px] font-semibold uppercase tracking-[0.16em] text-[var(--gc-ochre-ink)]">
          <span className="w-2 h-2 rounded-full bg-[var(--gc-ochre)] animate-pulse shrink-0" aria-hidden="true" />
          Upcoming Match
        </p>

        {/* Teams matchup */}
        <div className="mt-4 sm:mt-5 flex flex-col items-center gap-1.5">
          <h1
            className="w-full text-[28px] sm:text-[38px] leading-[1.06] tracking-[0.01em] text-[var(--gc-text)] break-words [overflow-wrap:anywhere] text-balance"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
          >
            {teamA}
          </h1>
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.26em] text-[var(--gc-text-3)]">
            vs
          </span>
          <h2
            className="w-full text-[28px] sm:text-[38px] leading-[1.06] tracking-[0.01em] text-[var(--gc-text)] break-words [overflow-wrap:anywhere] text-balance"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
          >
            {teamB}
          </h2>
        </div>

        {/* Venue & scheduled date */}
        <div className="mt-4 sm:mt-5 flex flex-col items-center gap-1 text-[13px] sm:text-[13.5px] text-[var(--gc-text-2)]">
          <p className="font-semibold text-[var(--gc-text)] break-words">{formattedDate}</p>
          <p className="text-[var(--gc-text-2)] break-words max-w-full">{venue || 'Venue TBA'}</p>
        </div>

        {/* Live countdown tiles */}
        {countdown && !countdown.started ? (
          <div className="mt-5 sm:mt-6 grid grid-cols-4 gap-1.5 sm:gap-2 tabular-nums">
            {[
              { label: 'Days', value: countdown.days },
              { label: 'Hours', value: countdown.hours },
              { label: 'Mins', value: countdown.mins },
              { label: 'Secs', value: countdown.secs },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl sm:rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] py-2.5 sm:py-3 px-1"
              >
                <div
                  className="text-[20px] sm:text-[24px] leading-none text-[var(--gc-text)]"
                  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                >
                  {String(item.value).padStart(2, '0')}
                </div>
                <div className="mt-1 text-[9.5px] sm:text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--gc-text-2)]">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 sm:mt-6 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 py-3 text-[12.5px] sm:text-[13px] text-[var(--gc-text-2)] leading-relaxed">
            Match window is open — waiting for toss &amp; live broadcast to begin.
          </div>
        )}

        {/* Live auto-switch status */}
        <p className="mt-4 sm:mt-5 text-[12px] sm:text-[12.5px] text-[var(--gc-text-2)] flex items-center justify-center flex-wrap gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-green)] animate-pulse shrink-0" aria-hidden="true" />
          <span>Waiting for Toss &amp; Live Stream · Auto-opens when live</span>
        </p>

        {/* Actions */}
        <div className="mt-5 sm:mt-6 flex items-center justify-center gap-2.5 flex-wrap">
          <Button variant="secondary" icon="arrowL" onClick={() => router.push('/home')}>
            Back to Matches
          </Button>
          {onRefresh && (
            <Button variant="ghost" onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? 'Checking…' : 'Check Status'}
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}
