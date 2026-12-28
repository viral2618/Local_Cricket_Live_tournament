'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch, invalidateCache } from '@/lib/api';

interface UpcomingMatchScreenProps {
  matchId: string;
  title: string;
  venue?: string;
  matchDate?: string;
  createdBy?: string;
  hasStream?: boolean;
  streamingEnabled?: boolean;
  onDateUpdated?: (nextIso: string) => void;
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

function toDatetimeLocalValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 15 * 60_000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function UpcomingMatchScreen({
  matchId,
  title,
  venue,
  matchDate,
  createdBy,
  hasStream = false,
  streamingEnabled = false,
  onDateUpdated,
  onRefresh,
}: UpcomingMatchScreenProps) {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const isOwnerAdmin = Boolean(
    user?.role === 'admin' && token && (!createdBy || createdBy === user.id),
  );

  const [teamA, teamB] = splitTeams(title);
  const [countdown, setCountdown] = useState(() => getCountdown(matchDate));
  const [refreshing, setRefreshing] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMsg, setAdminMsg] = useState('');
  const [customTime, setCustomTime] = useState(() => toDatetimeLocalValue(matchDate));
  const autoCheckedOnZeroRef = useRef(false);

  useEffect(() => {
    setCountdown(getCountdown(matchDate));
    setCustomTime(toDatetimeLocalValue(matchDate));
    autoCheckedOnZeroRef.current = false;
    if (!matchDate) return;
    const t = window.setInterval(() => setCountdown(getCountdown(matchDate)), 1000);
    return () => window.clearInterval(t);
  }, [matchDate]);

  // When countdown reaches 0, gently auto-check match/stream status (once immediately, then every 15s)
  useEffect(() => {
    if (!countdown?.started || !onRefresh) return;
    if (!autoCheckedOnZeroRef.current) {
      autoCheckedOnZeroRef.current = true;
      onRefresh();
    }
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') onRefresh();
    }, 15_000);
    return () => window.clearInterval(poll);
  }, [countdown?.started, onRefresh]);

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

  const updateMatchSchedule = async (nextIso: string) => {
    if (!token || adminBusy) return;
    setAdminBusy(true);
    setAdminMsg('');
    try {
      await apiFetch(
        `/api/matches/${matchId}`,
        { method: 'PATCH', body: JSON.stringify({ match_date: nextIso }) },
        token,
      );
      invalidateCache('/api/matches/');
      onDateUpdated?.(nextIso);
      setAdminMsg('Time updated for all viewers.');
    } catch (e: any) {
      setAdminMsg(e?.message || 'Could not update match time.');
    } finally {
      setAdminBusy(false);
    }
  };

  const extendByMinutes = (mins: number) => {
    const baseMs = matchDate ? Math.max(Date.now(), new Date(matchDate).getTime()) : Date.now();
    const nextIso = new Date(baseMs + mins * 60_000).toISOString();
    void updateMatchSchedule(nextIso);
  };

  const goLiveNow = async () => {
    if (!token || adminBusy) return;
    setAdminBusy(true);
    setAdminMsg('');
    try {
      await apiFetch(
        `/api/matches/${matchId}`,
        { method: 'PATCH', body: JSON.stringify({ status: 'live' }) },
        token,
      );
      invalidateCache('/api/matches/');
      onRefresh?.();
    } catch (e: any) {
      setAdminMsg(e?.message || 'Could not start match.');
    } finally {
      setAdminBusy(false);
    }
  };

  const streamReady = hasStream && streamingEnabled;
  const timeReached = Boolean(countdown?.started);

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-3.5 sm:px-6 pt-8 pb-[max(6rem,calc(5.5rem+env(safe-area-inset-bottom,0px)))] lg:py-10 relative overflow-hidden"
      style={{ background: 'var(--gc-bg)' }}
    >
      {/* Subtle GullyCast stadium dusk backdrop */}
      <img
        src="/splash/stadium-dusk-wide.webp"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="gc-low-upcoming-glow absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] sm:w-[520px] h-[360px] sm:h-[520px] rounded-full opacity-20 blur-3xl animate-pulse"
          style={{
            background: streamReady && timeReached
              ? 'radial-gradient(circle, var(--gc-green) 0%, transparent 70%)'
              : 'radial-gradient(circle, var(--gc-brand) 0%, transparent 70%)',
          }}
        />
      </div>

      <main className="gc-low-upcoming-card relative z-10 w-full max-w-[460px] rounded-[24px] sm:rounded-[28px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)]/95 backdrop-blur-xl px-4 py-6 sm:px-8 sm:py-9 text-center shadow-[0_24px_80px_rgba(0,0,0,0.32)]">
        {/* GullyCast brand intro logo */}
        <img
          src="/gullycast-logo.svg"
          alt="GullyCast"
          className="mx-auto mb-3 h-7 sm:h-8 w-auto opacity-95"
        />

        {/* Status badge */}
        <p
          className={`inline-flex items-center justify-center gap-2 text-[11px] sm:text-[11.5px] font-semibold uppercase tracking-[0.16em] ${
            timeReached && streamReady
              ? 'text-[var(--gc-green-ink)]'
              : 'text-[var(--gc-ochre-ink)]'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
              timeReached && streamReady ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'
            }`}
            aria-hidden="true"
          />
          {timeReached
            ? streamReady
              ? 'Match Is Live Now'
              : 'Waiting for Stream Setup'
            : 'Upcoming Match'}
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

        {/* Countdown vs Time Reached Status */}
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
        ) : streamReady ? (
          <div className="mt-5 sm:mt-6 rounded-2xl border border-[var(--gc-green)]/40 bg-[var(--gc-green)]/10 px-4 py-3.5 text-[13px] text-[var(--gc-text)] leading-relaxed flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 font-bold text-[var(--gc-green-ink)]">
              <Icon name="play" size={16} />
              <span>Match is Live! Opening stream…</span>
            </div>
            <p className="text-[12px] text-[var(--gc-text-2)]">
              Broadcast is ready — tap below if it doesn&apos;t open automatically.
            </p>
          </div>
        ) : (
          <div className="mt-5 sm:mt-6 rounded-2xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-sunken)] px-4 py-3.5 text-[12.5px] sm:text-[13px] text-[var(--gc-text-2)] leading-relaxed">
            <p className="font-semibold text-[var(--gc-text)] mb-1">
              Wait for stream to set up
            </p>
            <p>
              Scheduled time has arrived, but the live stream is not ready yet. We&apos;ll open the match automatically once the organizer goes live.
            </p>
          </div>
        )}

        {/* Admin-Only Extend Time / Go Live controls */}
        {isOwnerAdmin && (
          <div className="mt-5 rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] p-3.5 text-left flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--gc-ochre-ink)]">
                Admin · Match Time
              </span>
              <button
                type="button"
                disabled={adminBusy}
                onClick={goLiveNow}
                className="rounded-lg bg-[var(--gc-green)] hover:brightness-110 text-[#06150f] text-[11px] font-bold px-2.5 py-1 cursor-pointer disabled:opacity-50"
              >
                Go Live Now
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[5, 10, 15, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={adminBusy}
                  onClick={() => extendByMinutes(m)}
                  className="rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:border-[var(--gc-ochre)] text-[var(--gc-text)] text-[11.5px] font-semibold px-2.5 py-1.5 cursor-pointer disabled:opacity-50"
                >
                  +{m}m
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <input
                type="datetime-local"
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                className="gc-datetime-input flex-1 w-full max-w-full min-w-0 min-h-[40px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 py-2 text-[13px] text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              />
              <button
                type="button"
                disabled={adminBusy || !customTime}
                onClick={() => {
                  const d = new Date(customTime);
                  if (!Number.isNaN(d.getTime())) void updateMatchSchedule(d.toISOString());
                }}
                className="min-h-[40px] rounded-lg bg-[var(--gc-ochre)] text-[#111524] text-[12.5px] font-bold px-4 py-2 shrink-0 cursor-pointer disabled:opacity-50"
              >
                Set Time
              </button>
            </div>

            {adminMsg && (
              <p className="text-[11px] text-[var(--gc-text-2)]">{adminMsg}</p>
            )}
          </div>
        )}

        {/* Live auto-switch status */}
        <p className="mt-4 sm:mt-5 text-[12px] sm:text-[12.5px] text-[var(--gc-text-2)] flex items-center justify-center flex-wrap gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-green)] animate-pulse shrink-0" aria-hidden="true" />
          <span>
            {streamReady && timeReached
              ? 'Stream ready · Opening match page'
              : 'Wait for stream setup · Auto-updates when live'}
          </span>
        </p>

        {/* Actions */}
        <div className="mt-5 sm:mt-6 flex items-center justify-center gap-2.5 flex-wrap">
          <Button variant="secondary" icon="arrowL" onClick={() => router.push('/home')}>
            Back to Matches
          </Button>
          {onRefresh && (
            <Button variant="ghost" onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? 'Checking…' : streamReady && timeReached ? 'Watch Live Now' : 'Check Status'}
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}
