'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Chip, EmptyState, PitchLoader, SkeletonCard, Stitch } from '@/components/Ui';
import NotificationTester from '@/components/NotificationTester';
import { teamColor, teamInitials } from '@/components/Photo';
import { apiFetch } from '@/lib/api';
import { registerDevicePush, showLocalTestBanner } from '@/lib/firebase-messaging';
import { useAuthStore } from '@/store/authStore';

type Kind = 'start' | 'end' | 'remind';

const KIND_META: Record<Kind, { icon: IconName; label: string; action: string; fg: string; bg: string; border: string }> = {
  start:  { icon: 'radio',  label: 'Live broadcast', action: 'Watch live', fg: 'var(--gc-green-ink)', bg: 'var(--gc-green-tint)', border: 'var(--gc-green)' },
  end:    { icon: 'trophy', label: 'Final result',   action: 'Scorecard',  fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
  remind: { icon: 'clock',  label: 'Starting soon',  action: 'View match', fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
};

interface Alert {
  id: string;
  kind: Kind;
  title: string;
  home: string;
  away: string;
  venue: string;
  body: string;
  when: string;
  exactTime: string;
  matchId?: string;
}

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
}

function splitTitle(title: string): [string, string] {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return m ? [m[1].trim(), m[2].trim()] : [title, 'Guests'];
}

function relTime(d: Date, now: Date): string {
  const diffMs = now.getTime() - d.getTime();
  const past = diffMs >= 0;
  const mins = Math.floor(Math.abs(diffMs) / 60000);
  if (mins < 1) return past ? 'just now' : 'in a moment';
  if (mins < 60) return past ? `${mins} min ago` : `in ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return past ? `${hrs} hr${hrs > 1 ? 's' : ''} ago` : `in ${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return past ? 'Yesterday' : 'Tomorrow';
  if (days < 7) return past ? `${days} days ago` : `in ${days} days`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function fmtExact(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function AlertRow({
  a,
  unread,
  onOpen,
  onMarkRead,
}: {
  a: Alert;
  unread: boolean;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  const m = KIND_META[a.kind];
  return (
    <div
      className={`group px-4 py-4 transition-colors flex flex-col gap-3 ${
        unread ? 'bg-[var(--gc-glass-field)]' : 'hover:bg-[var(--gc-glass-field)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span
            className="w-7 h-7 shrink-0 rounded-[9px] grid place-items-center"
            style={{ background: m.bg, color: m.fg, border: `1px solid ${m.border}` }}
          >
            <Icon name={m.icon} size={14} label={m.label} />
          </span>
          <span className="text-[11.5px] font-bold uppercase tracking-[.08em]" style={{ color: m.fg }}>
            {m.label}
          </span>
          {unread && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--gc-brand)]">
              <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--gc-brand)' }} aria-hidden="true" />
              New
            </span>
          )}
        </div>
        <div className="text-right shrink-0">
          <p className="text-[11.5px] font-semibold text-[var(--gc-text-2)] tabular-nums">{a.when}</p>
          {a.exactTime && (
            <p className="text-[10.5px] text-[var(--gc-text-3)] tabular-nums">{a.exactTime}</p>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="w-full text-left flex items-center gap-3 cursor-pointer"
      >
        <div className="flex items-center shrink-0 -space-x-2" aria-hidden="true">
          <span
            className="w-9 h-9 rounded-full grid place-items-center text-[11px] font-bold text-[#151b34] ring-2 ring-[var(--gc-bg)]"
            style={{ background: teamColor(a.home) }}
          >
            {teamInitials(a.home)}
          </span>
          <span
            className="w-9 h-9 rounded-full grid place-items-center text-[11px] font-bold text-[#151b34] ring-2 ring-[var(--gc-bg)]"
            style={{ background: teamColor(a.away) }}
          >
            {teamInitials(a.away)}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-bold text-[var(--gc-text)] leading-snug truncate">
            {a.home} <span className="text-[var(--gc-text-3)] font-medium">vs</span> {a.away}
          </p>
          <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.45] mt-0.5 line-clamp-2">
            {a.body}
          </p>
        </div>

        <Icon name="chevR" size={18} className="shrink-0 text-[var(--gc-text-3)] group-hover:text-[var(--gc-text)] transition-colors" />
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--gc-border)]">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--gc-text-3)] min-w-0 truncate">
          <Icon name="pin" size={12} />
          <span className="truncate">{a.venue || 'Local ground'}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {unread && (
            <button
              type="button"
              onClick={onMarkRead}
              className="text-[11.5px] font-medium text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors cursor-pointer px-2 py-1"
            >
              Mark read
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex items-center gap-1 text-[12px] font-semibold px-3 py-1.5 rounded-[10px] border border-[var(--gc-border-strong)] bg-[var(--gc-glass-pill)] text-[var(--gc-text)] hover:border-[var(--gc-ochre)] hover:text-[var(--gc-ochre-ink)] transition-colors cursor-pointer"
          >
            {m.action}
            <Icon name="arrowR" size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AlertsPage() {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [tab, setTab] = useState<'all' | 'live' | 'upcoming' | 'results' | 'test'>('all');
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushState, setPushState] = useState<'idle' | 'ready' | 'error'>('idle');
  const [pushMsg, setPushMsg] = useState('');
  const [readIds, setReadIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    try {
      const raw = localStorage.getItem('gc-alerts-read');
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch { return new Set(); }
  });

  useEffect(() => {
    try { localStorage.setItem('gc-alerts-read', JSON.stringify(Array.from(readIds))); } catch {}
  }, [readIds]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      registerDevicePush(token || undefined).then((r) => {
        if (r.ok) {
          setPushState('ready');
          setPushMsg(user?.email ? `Push alerts active on this device for ${user.email}.` : 'Push alerts active on this device.');
        }
      });
    }
  }, [token, user?.email]);

  async function enableDevicePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushMsg('');
    const res = await registerDevicePush(token || undefined, undefined, { forceRefresh: true });
    setPushBusy(false);
    if (res.ok) {
      setPushState('ready');
      setPushMsg(
        res.linkedUser && user?.email
          ? `Fresh PWA push token linked for ${user.email}. Real foreground & background pushes will land right here!`
          : 'Device registered for push alerts. Sign in so test pushes sent to your email reach this device.'
      );
    } else {
      setPushState('error');
      setPushMsg(res.reason || 'Could not enable push alerts on this device.');
    }
  }

  async function testLocalOsBanner() {
    const res = await showLocalTestBanner();
    if (res.ok) {
      setPushMsg('Local OS notification triggered via /sw.js — check your notification tray!');
    } else {
      setPushState('error');
      setPushMsg(res.reason || 'Could not display OS notification on this device.');
    }
  }

  useEffect(() => {
    apiFetch('/api/matches')
      .then((r) => setMatches(Array.isArray(r) ? r : []))
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, []);

  const alerts = useMemo(() => {
    const now = new Date();
    const out: Alert[] = [];
    for (const m of matches) {
      const [home, away] = m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
      const at = m.venue ? ` at ${m.venue}` : '';
      const d = new Date(m.match_date);
      if (m.status === 'live') {
        out.push({
          id: `live-${m.id}`,
          kind: 'start',
          title: 'Match started',
          home,
          away,
          venue: m.venue || 'Local ground',
          body: `${home} vs ${away} is live right now${at}. Open for ball-by-ball updates and live stream.`,
          when: relTime(d, now),
          exactTime: fmtExact(d),
          matchId: m.id,
        });
      } else if (m.status === 'upcoming') {
        const hrs = (d.getTime() - now.getTime()) / 36e5;
        if (hrs > 0 && hrs < 48) {
          out.push({
            id: `soon-${m.id}`,
            kind: 'remind',
            title: hrs < 1 ? 'Starting in minutes' : 'Starting soon',
            home,
            away,
            venue: m.venue || 'Local ground',
            body: `Kickoff ${relTime(d, now)}${at}. Follow the toss and opening over live.`,
            when: relTime(d, now),
            exactTime: fmtExact(d),
            matchId: m.id,
          });
        }
      } else if (m.status === 'completed') {
        out.push({
          id: `end-${m.id}`,
          kind: 'end',
          title: 'Match ended',
          home,
          away,
          venue: m.venue || 'Local ground',
          body: `Full-time${at}. Open to inspect the complete batting and bowling scorecard.`,
          when: relTime(d, now),
          exactTime: fmtExact(d),
          matchId: m.id,
        });
      }
    }
    const rank = (k: Kind) => (k === 'start' ? 0 : k === 'remind' ? 1 : 2);
    return out.sort((a, b) => rank(a.kind) - rank(b.kind));
  }, [matches]);

  const liveCount = matches.filter((m) => m.status === 'live').length;
  const upcomingCount = alerts.filter((a) => a.kind === 'remind').length;
  const resultCount = alerts.filter((a) => a.kind === 'end').length;
  const unread = alerts.filter((a) => !readIds.has(a.id)).length;

  const filtered =
    tab === 'all'
      ? alerts
      : tab === 'live'
        ? alerts.filter((a) => a.kind === 'start')
        : tab === 'upcoming'
          ? alerts.filter((a) => a.kind === 'remind')
          : alerts.filter((a) => a.kind === 'end');

  const markRead = (id: string) => setReadIds((s) => new Set(s).add(id));

  const open = (a: Alert) => {
    markRead(a.id);
    if (a.matchId) router.push(a.kind === 'end' ? `/match/${a.matchId}/score` : `/match/${a.matchId}/watch`);
  };

  return (
    <AppShell liveCount={liveCount} unreadCount={unread}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[820px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.22em] text-[var(--gc-text-3)]">
                <i className="gch-dot" aria-hidden="true" />Notification Center
              </p>
              <h1 className="font-anton text-[clamp(26px,3.5vw,36px)] leading-[1.05] mt-1.5">Alerts</h1>
              <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">
                Detailed live broadcasts, upcoming kickoffs, and full-time match results.
              </p>
            </div>
            <div className="flex gap-2 shrink-0 pb-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={unread === 0}
                onClick={() => setReadIds(new Set(alerts.map((a) => a.id)))}
              >
                Mark all read
              </Button>
            </div>
          </header>

          {/* Summary overview strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Live now', value: liveCount, tone: 'var(--gc-live-ink)' },
              { label: 'Upcoming', value: upcomingCount, tone: 'var(--gc-ochre-ink)' },
              { label: 'Results', value: resultCount, tone: 'var(--gc-green-ink)' },
              { label: 'Unread', value: unread, tone: 'var(--gc-text)' },
            ].map((s) => (
              <div key={s.label} className="gc-card px-4 py-3 flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--gc-text-3)]">{s.label}</span>
                <span className="font-anton text-[26px] leading-tight tabular-nums" style={{ color: s.tone }}>{s.value}</span>
              </div>
            ))}
          </div>

          {/* Real PWA Device Push Registration Banner */}
          <div className="gc-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span
                className="w-10 h-10 rounded-[12px] shrink-0 grid place-items-center border"
                style={{
                  background: pushState === 'ready' ? 'var(--gc-green-tint)' : 'var(--gc-ochre-tint)',
                  color: pushState === 'ready' ? 'var(--gc-green-ink)' : 'var(--gc-ochre-ink)',
                  borderColor: pushState === 'ready' ? 'var(--gc-green)' : 'var(--gc-ochre)',
                }}
              >
                <Icon name={pushState === 'ready' ? 'checkCircle' : 'bell'} size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-[var(--gc-text)]">
                  {pushState === 'ready' ? 'PWA Push Alerts Active' : 'Enable Real Push Alerts on This Device'}
                </p>
                <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5 leading-snug">
                  {pushMsg || (user?.email
                    ? `Tap once to register this PWA device for ${user.email} so real live match & admin test pushes arrive.`
                    : 'Sign in and tap once to link this PWA device for real live match notifications.')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant={pushState === 'ready' ? 'secondary' : 'primary'}
                loading={pushBusy}
                onClick={enableDevicePush}
              >
                {pushState === 'ready' ? 'Re-sync device' : 'Enable Push'}
              </Button>
              {pushState === 'ready' && (
                <Button size="sm" variant="secondary" onClick={testLocalOsBanner}>
                  Test OS Banner
                </Button>
              )}
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            <Chip on={tab === 'all'} count={alerts.length} onClick={() => setTab('all')}>All</Chip>
            <Chip on={tab === 'live'} icon="radio" count={liveCount} onClick={() => setTab('live')}>Live</Chip>
            <Chip on={tab === 'upcoming'} icon="clock" count={upcomingCount} onClick={() => setTab('upcoming')}>Upcoming</Chip>
            <Chip on={tab === 'results'} icon="trophy" count={resultCount} onClick={() => setTab('results')}>Results</Chip>
            <Chip on={tab === 'test'} icon="sparkle" count={8} onClick={() => setTab('test')}>Real Push &amp; Test</Chip>
          </div>

          {tab === 'test' ? (
            <NotificationTester />
          ) : loading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-6">
              <PitchLoader sm text="Checking notifications…" sub="Syncing match alerts and reminders" />
              <div className="w-full flex flex-col gap-3">
                <SkeletonCard /><SkeletonCard /><SkeletonCard />
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="gc-card">
              <EmptyState art="bell" title="No alerts in this view" text="When a ground goes live or a match you follow starts, detailed alerts will appear here." />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filtered.map((a) => (
                <article key={a.id} className="gc-card overflow-hidden">
                  <AlertRow
                    a={a}
                    unread={!readIds.has(a.id)}
                    onOpen={() => open(a)}
                    onMarkRead={() => markRead(a.id)}
                  />
                </article>
              ))}
            </div>
          )}

          <Stitch />
          <p className="text-[12px] text-[var(--gc-text-3)] text-center">
            {tab === 'test'
              ? 'Preview all 8 Gullycast notification visuals directly on your screen.'
              : 'Alerts come straight from the live match feed — nothing staged.'}
          </p>
        </main>
      </div>
    </AppShell>
  );
}
