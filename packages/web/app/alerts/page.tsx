'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Chip, EmptyState, PitchLoader, SkeletonCard, Stitch } from '@/components/Ui';
import NotificationTester from '@/components/NotificationTester';
import { apiFetch } from '@/lib/api';
import { registerDevicePush, showLocalTestBanner } from '@/lib/firebase-messaging';
import { useAuthStore } from '@/store/authStore';

type Kind = 'start' | 'end' | 'remind';

const KIND_META: Record<Kind, { icon: IconName; label: string; fg: string; bg: string; border: string }> = {
  start:  { icon: 'radio',  label: 'Match started', fg: 'var(--gc-green-ink)', bg: 'var(--gc-green-tint)', border: 'var(--gc-green)' },
  end:    { icon: 'trophy', label: 'Match ended',   fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
  remind: { icon: 'clock',  label: 'Reminder',      fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
};

interface Alert {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  when: string;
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

/* Split "A vs B" into two team names. */
function splitTitle(title: string): [string, string] {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return m ? [m[1].trim(), m[2].trim()] : [title, 'Guests'];
}

/* human relative time, both directions */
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

function AlertRow({ a, unread, onOpen }: { a: Alert; unread: boolean; onOpen: () => void }) {
  const m = KIND_META[a.kind];
  return (
    <button
      onClick={onOpen}
      className="w-full text-left flex gap-3 px-4 py-3.5 hover:bg-[var(--gc-raised)] transition-colors"
    >
      <span
        className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center"
        style={{ background: m.bg, color: m.fg, border: `1px solid ${m.border}` }}
      >
        <Icon name={m.icon} size={18} label={m.label} />
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-semibold text-[var(--gc-text)] flex items-center gap-2">
          {a.title}
          {unread && <i className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--gc-brand)' }} aria-label="Unread" />}
        </p>
        <p className="text-[13px] text-[var(--gc-text-2)] leading-[1.45] mt-0.5">{a.body}</p>
        <p className="text-[11.5px] text-[var(--gc-text-3)] mt-1">{a.when}</p>
      </div>

      <Icon name="chevR" size={17} className="shrink-0 mt-1 text-[var(--gc-text-3)]" />
    </button>
  );
}

export default function AlertsPage() {
  const router = useRouter();
  const { user, token } = useAuthStore();
  const [tab, setTab] = useState<'all' | 'match' | 'test'>('all');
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

  /* If permission is already granted on this PWA, silently link the device token to the signed-in account */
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

  /* alerts are derived from the real match feed — live games, games about
     to start inside two days, and finished results */
  const alerts = useMemo(() => {
    const now = new Date();
    const out: Alert[] = [];
    for (const m of matches) {
      const [home, away] = m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
      const at = m.venue ? ` at ${m.venue}` : '';
      const d = new Date(m.match_date);
      if (m.status === 'live') {
        out.push({ id: `live-${m.id}`, kind: 'start', title: 'Match started', body: `${home} vs ${away} is live${at}. Tap to watch.`, when: relTime(d, now), matchId: m.id });
      } else if (m.status === 'upcoming') {
        const hrs = (d.getTime() - now.getTime()) / 36e5;
        if (hrs > 0 && hrs < 48) {
          out.push({ id: `soon-${m.id}`, kind: 'remind', title: hrs < 1 ? 'Starting in minutes' : 'Starting soon', body: `${home} vs ${away} starts ${relTime(d, now)}${at}.`, when: relTime(d, now), matchId: m.id });
        }
      } else if (m.status === 'completed') {
        out.push({ id: `end-${m.id}`, kind: 'end', title: 'Match ended', body: `${home} vs ${away} has finished${at}. The full scorecard is available.`, when: relTime(d, now), matchId: m.id });
      }
    }
    const rank = (k: Kind) => (k === 'start' ? 0 : k === 'remind' ? 1 : 2);
    return out.sort((a, b) => rank(a.kind) - rank(b.kind));
  }, [matches]);

  const liveCount = matches.filter((m) => m.status === 'live').length;
  const unread = alerts.filter((a) => !readIds.has(a.id)).length;

  const filtered = tab === 'all' ? alerts : alerts.filter((a) => a.kind !== 'end');
  const active = filtered.filter((a) => a.kind !== 'end');
  const results = filtered.filter((a) => a.kind === 'end');

  const open = (a: Alert) => {
    setReadIds((s) => new Set(s).add(a.id));
    if (a.matchId) router.push(`/match/${a.matchId}/watch`);
  };

  return (
    <AppShell liveCount={liveCount} unreadCount={unread}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[760px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

        <header className="flex items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.22em] text-[var(--gc-text-3)]">
              <i className="gch-dot" aria-hidden="true" />From the feed
            </p>
            <h1 className="font-anton text-[clamp(26px,3.5vw,36px)] leading-[1.05] mt-1.5">Alerts</h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">
              Live games, starts and results from the grounds you follow.
            </p>
          </div>
          <div className="flex gap-2 shrink-0 pb-1">
            <Button size="sm" variant="secondary" onClick={() => setReadIds(new Set(alerts.map((a) => a.id)))}>
              Mark all read
            </Button>
          </div>
        </header>

        {/* Real PWA Device Push Registration Banner */}
        <div className="gc-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-[11px] shrink-0 grid place-items-center"
              style={{
                background: pushState === 'ready' ? 'var(--gc-green-tint)' : 'var(--gc-ochre-tint)',
                color: pushState === 'ready' ? 'var(--gc-green-ink)' : 'var(--gc-ochre-ink)',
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
          <Chip on={tab === 'match'} icon="radio" count={alerts.filter((a) => a.kind !== 'end').length} onClick={() => setTab('match')}>Matches</Chip>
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
            <EmptyState art="bell" title="No alerts yet" text="When a ground goes live or a match you follow starts, it will show up here." />
          </div>
        ) : (
          <div className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
            {active.length > 0 && (
              <>
                <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">
                  Live &amp; upcoming &middot; {unread} unread
                </p>
                {active.map((a) => <AlertRow key={a.id} a={a} unread={!readIds.has(a.id)} onOpen={() => open(a)} />)}
              </>
            )}
            {results.length > 0 && (
              <>
                <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Results</p>
                {results.map((a) => <AlertRow key={a.id} a={a} unread={!readIds.has(a.id)} onOpen={() => open(a)} />)}
              </>
            )}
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
