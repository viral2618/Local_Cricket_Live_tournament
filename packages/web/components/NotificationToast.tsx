'use client';
/* Designed island notices — the six live-activity designs from
   live-activity-designs.html, now playing on the web island:
   a reminder counts down and flips to live, a start shows live-now with
   both crests, four and six arc the ball and pop the number, a wicket
   shakes the island red while the stumps fall, and a result races the
   two score bars. Foreground pushes drive it; every notice deep-links to
   its match. ?alerts=demo plays all six in story order. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onForegroundMessage, registerDevicePush } from '../lib/firebase-messaging';
import { useAuthStore } from '../store/authStore';
import { Icon, type IconName } from './Icon';

export type NotificationEventType =
  | 'match_started'
  | 'match_ended'
  | 'wicket'
  | 'six'
  | 'four'
  | 'upcoming_reminder'
  | 'special_moment'
  | 'custom';

type EventType = NotificationEventType;

interface Notice {
  id: number;
  type: EventType;
  title: string;
  body: string;
  url: string;
  startsAt?: number;
  preview?: boolean;
}

interface ResRow { team: string; runs: number; wkts: number }

const EV: Record<EventType, { ev: string; label: string; icon: IconName; tint: string; ink: string; cta: string }> = {
  six:               { ev: 's', label: 'Maximum Six',    icon: 'bolt',    tint: 'var(--gc-green-tint)',  ink: 'var(--gc-green-ink)',  cta: 'Watch live' },
  four:              { ev: 'f', label: 'Boundary Four',  icon: 'bolt',    tint: 'var(--gc-ochre-tint)',  ink: 'var(--gc-ochre-ink)',  cta: 'Watch live' },
  wicket:            { ev: 'w', label: 'Wicket Fallen',  icon: 'stumps',  tint: 'var(--gc-live-tint)',   ink: 'var(--gc-live-ink)',   cta: 'Watch live' },
  match_started:     { ev: 'l', label: 'Match Live',     icon: 'play',    tint: 'var(--gc-green-tint)',  ink: 'var(--gc-green-ink)',  cta: 'Open match' },
  match_ended:       { ev: 'r', label: 'Final Result',   icon: 'trophy',  tint: 'var(--gc-ochre-tint)',  ink: 'var(--gc-ochre-ink)',  cta: 'View result' },
  upcoming_reminder: { ev: 'c', label: 'Match Reminder', icon: 'clock',   tint: 'var(--gc-ochre-tint)',  ink: 'var(--gc-ochre-ink)',  cta: 'Open match' },
  special_moment:    { ev: 'm', label: 'Special Moment', icon: 'sparkle', tint: 'var(--gc-plum-tint)',   ink: 'var(--gc-plum-ink)',   cta: 'Watch moment' },
  custom:            { ev: 'a', label: 'Broadcast Alert', icon: 'bell',   tint: 'var(--gc-ochre-tint)',  ink: 'var(--gc-ochre-ink)',  cta: 'Open arena' },
};

/* wicket and six settle back into the chip and stay, like a live activity */
const STAYS: ReadonlySet<EventType> = new Set(['wicket', 'six']);

/* compact first, open 450ms later, settle at 5200 so users can read detailed info */
const EXPAND_MS = 450;
const SETTLE_MS = 5400;
/* safeguard so a settled chip never outlives the match moment */
const STAY_MS = 26000;
/* keep enough room for full 8-event test batches and rapid bursts */
const QUEUE_MAX = 10;

/* ---------- small parsers: the push body carries the match facts ---------- */

function scoreIn(text: string): string | null {
  const m = /\b\d{1,3}\/\d{1,2}\b/.exec(text || '');
  return m ? m[0] : null;
}

function oversIn(text: string): string | null {
  const m = /\b(\d{1,2}(?:\.\d)?)\s*(?:ov(?:er)?s?)\b/i.exec(text || '');
  return m ? `${m[1]} ov` : null;
}

function livePiece(n: Notice): string {
  return scoreIn(n.body) ?? (n.type === 'upcoming_reminder' ? 'Soon' : 'Live');
}

function teams(title: string): [string, string] | null {
  const parts = title.split(/\s+(?:vs\.?|v)\s+/i);
  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
    return [parts[0].trim(), parts[1].trim()];
  }
  return null;
}

function initials(team: string): string {
  const words = team.replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'GC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function resultRows(body: string): ResRow[] {
  const rows: ResRow[] = [];
  const re = /([A-Za-z][A-Za-z0-9 .'&-]*?)\s+(\d{1,3})\/(\d{1,2})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body || '')) && rows.length < 2) {
    const team = m[1].replace(/^beat\s+/i, '').replace(/[,\s]+$/, '').trim();
    rows.push({ team, runs: Number(m[2]), wkts: Number(m[3]) });
  }
  return rows;
}

function resultCaption(body: string, title: string): string {
  const m = /([A-Z][^.]*\bwon by [^,.]*)\.?/.exec(body || '');
  if (m) return m[1] + '.';
  if (title && /won/i.test(title)) return title.replace(/\.+$/, '') + '.';
  return 'Match over.';
}

function clockText(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function startsAtFrom(data: Record<string, string>): number | undefined {
  const raw = data.startsAt || data.starts_at || '';
  if (!raw) return undefined;
  const n = Number(raw);
  const t = Number.isFinite(n) && n > 1e12 ? n : Date.parse(raw);
  return Number.isFinite(t) && t > Date.now() - 60000 ? t : undefined;
}

/* settle later when a countdown has to reach zero on screen */
function settleMs(n: Notice): number {
  if (n.type === 'upcoming_reminder' && n.startsAt) {
    return Math.max(SETTLE_MS, n.startsAt - Date.now() + 1600);
  }
  if (n.type === 'match_ended') return 6400;
  return SETTLE_MS;
}

/* ---------- the eight designed bodies ---------- */

function NoticeHeader({ n, onDismiss }: { n: Notice; onDismiss: () => void }) {
  const st = EV[n.type] ?? EV.match_started;
  return (
    <span className="gc-island__head">
      <span className="gc-island__meta">
        <span className="gc-island__kicker" style={{ color: st.ink }}>
          <Icon name={st.icon} size={12} strokeWidth={2.2} />
          <span>{st.label}</span>
        </span>
        <span className="gc-island__time">{n.preview ? 'Preview' : 'Just now'}</span>
      </span>
      <button
        type="button"
        aria-label="Close notification"
        className="gc-island__x"
        onClick={(e) => { e.stopPropagation(); onDismiss(); }}
      >
        <Icon name="x" size={13} strokeWidth={2.4} />
      </button>
    </span>
  );
}

function StumpsBody({ n }: { n: Notice }) {
  const sc = scoreIn(n.body);
  const ov = oversIn(n.body);
  return (
    <span className="gc-island__wk">
      <svg className="gc-island__stumps" viewBox="0 0 84 74" aria-hidden="true">
        <rect className="st" x="14" y="12" width="9" height="58" rx="4" />
        <rect className="st" x="37" y="12" width="9" height="58" rx="4" />
        <rect className="st" x="60" y="12" width="9" height="58" rx="4" />
        <rect className="b1" x="12" y="4" width="22" height="6" rx="3" />
        <rect className="b2" x="42" y="4" width="22" height="6" rx="3" />
      </svg>
      <span className="gc-island__wk-col">
        <b className="gc-island__wk-t">{n.title || 'Wicket!'}</b>
        <span className="gc-island__wk-b">{n.body || 'Timber. The stumps are everywhere.'}</span>
        {(sc || ov) && (
          <span className="gc-island__scoreline">
            {sc && <b className="gc-island__wk-s">{sc}</b>}
            {ov && <span className="gc-island__ov">{ov}</span>}
          </span>
        )}
      </span>
    </span>
  );
}

function ArcBody({ n, kind }: { n: Notice; kind: 'six' | 'four' }) {
  const sc = scoreIn(n.body);
  const ov = oversIn(n.body);
  return (
    <>
      <span className={`gc-island__sky gc-island__sky--${kind}`}>
        <svg viewBox="0 0 296 84" preserveAspectRatio="none" aria-hidden="true">
          <path className="gc-island__arcpath" d="M16 70 Q150 -34 280 12" />
          <circle className="gc-island__arc-ball" r="8" fill="var(--gc-live)">
            <animateMotion dur="1.1s" fill="freeze" path="M16 70 Q150 -34 280 12" />
            <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.05;0.85;1" dur="1.1s" fill="freeze" />
          </circle>
        </svg>
        <b className="gc-island__num">{kind === 'six' ? '6' : '4'}</b>
        <span className="gc-island__arc-copy">
          <b className="gc-island__arc-title">{n.title}</b>
          <span className="gc-island__foot-b">{n.body || (kind === 'six' ? 'Into the crowd.' : 'Through the gap.')}</span>
        </span>
      </span>
      {(sc || ov) && (
        <span className="gc-island__foot">
          <span className="gc-island__foot-b">Score update</span>
          <span className="gc-island__scoreline">
            {sc && <b className="gc-island__foot-s">{sc}</b>}
            {ov && <span className="gc-island__ov">{ov}</span>}
          </span>
        </span>
      )}
    </>
  );
}

function CrestFrame({ home, away, center, caption }: { home: string; away: string; center: React.ReactNode; caption: string }) {
  return (
    <>
      <span className="gc-island__cd">
        <span className="gc-island__crest" style={{ background: 'var(--gc-green)' }}>{initials(home)}</span>
        <span className="gc-island__cd-mid">
          {center}
          <span className="gc-island__pitch"><i /></span>
        </span>
        <span className="gc-island__crest" style={{ background: 'var(--gc-slate)' }}>{initials(away)}</span>
      </span>
      <span className="gc-island__cap">{caption}</span>
    </>
  );
}

function LiveNow({ label }: { label: string }) {
  return <b className="gc-island__livenow"><i className="gc-live-dot" />{label}</b>;
}

function ResultBody({ n }: { n: Notice }) {
  const rows = resultRows(n.body);
  if (rows.length < 2) {
    return (
      <span className="gc-island__hl">
        <span className="gc-island__hl-emblem" style={{ background: 'var(--gc-ochre-tint)', color: 'var(--gc-ochre-ink)' }}>
          <Icon name="trophy" size={22} strokeWidth={2.2} />
        </span>
        <span className="gc-island__wk-col">
          <b className="gc-island__t">{n.title || 'Match Result'}</b>
          <span className="gc-island__wk-b">{n.body || 'Match finished — open full scorecard.'}</span>
          <span className="gc-island__rbar" style={{ marginTop: 8 }}>
            <i style={{ width: '100%', background: 'var(--gc-ochre)' }} />
          </span>
        </span>
      </span>
    );
  }
  const max = Math.max(...rows.map((r) => r.runs), 1);
  return (
    <>
      <span className="gc-island__res">
        {rows.map((r, i) => {
          const win = r.runs === max;
          return (
            <span className="gc-island__rrow" key={`${r.team}-${i}`}>
              <span className="gc-island__crest" style={{ background: win ? 'var(--gc-ochre)' : 'var(--gc-text-3)' }}>{initials(r.team)}</span>
              <b className="gc-island__rname">
                {r.team}
                {win && <span className="gc-island__won">Won</span>}
              </b>
              <b className="gc-island__rsc">{r.runs}/{r.wkts}</b>
              <span className="gc-island__rbar">
                <i
                  style={{
                    width: `${Math.max(10, Math.round((r.runs / max) * 100))}%`,
                    background: win ? 'var(--gc-ochre)' : 'var(--gc-text-3)',
                    animationDelay: `${280 + i * 260}ms`,
                  }}
                />
              </span>
            </span>
          );
        })}
      </span>
      <span className="gc-island__cap gc-island__cap--l">{resultCaption(n.body, n.title)}</span>
    </>
  );
}

function HighlightBody({ n }: { n: Notice }) {
  return (
    <span className="gc-island__hl">
      <span className="gc-island__hl-emblem" style={{ background: 'var(--gc-plum-tint)', color: 'var(--gc-plum-ink)' }}>
        <Icon name="sparkle" size={22} strokeWidth={2.2} />
      </span>
      <span className="gc-island__wk-col">
        <b className="gc-island__t" style={{ color: 'var(--gc-plum-ink)' }}>{n.title || 'Special Moment!'}</b>
        <span className="gc-island__wk-b">{n.body || 'Unforgettable highlight on the turf.'}</span>
      </span>
    </span>
  );
}

function BroadcastBody({ n }: { n: Notice }) {
  return (
    <span className="gc-island__hl">
      <span className="gc-island__hl-emblem" style={{ background: 'var(--gc-ochre-tint)', color: 'var(--gc-ochre-ink)' }}>
        <Icon name="bell" size={22} strokeWidth={2.2} />
      </span>
      <span className="gc-island__wk-col">
        <b className="gc-island__t" style={{ color: 'var(--gc-ochre-ink)' }}>{n.title || 'Broadcast Alert'}</b>
        <span className="gc-island__wk-b">{n.body || 'Tournament bulletin — tap to view.'}</span>
      </span>
    </span>
  );
}

/* full card content: every single one of the 8 types has a distinct visual template */
function FullBody({ n, remaining }: { n: Notice; remaining: number | null }) {
  if (n.type === 'wicket') return <StumpsBody n={n} />;
  if (n.type === 'six' || n.type === 'four') return <ArcBody n={n} kind={n.type} />;
  if (n.type === 'upcoming_reminder' || n.type === 'match_started') {
    const t = teams(n.title) ?? [n.title || 'Home', 'GullyCast'];
    const live = n.type === 'match_started' || remaining === 0;
    const center = live
      ? <LiveNow label="Live now" />
      : remaining != null
        ? <b className="gc-island__clock">{clockText(remaining)}</b>
        : <LiveNow label="Starting soon" />;
    const cap = live ? (n.type === 'match_started' ? n.body : 'Toss done. Open the match for the first ball.') : n.body;
    return <CrestFrame home={t[0]} away={t[1]} center={center} caption={cap || n.title || 'Open the match.'} />;
  }
  if (n.type === 'match_ended') return <ResultBody n={n} />;
  if (n.type === 'special_moment') return <HighlightBody n={n} />;
  return <BroadcastBody n={n} />;
}

/* compact chip: one short piece per type */
function Chip({ n, remaining }: { n: Notice; remaining: number | null }) {
  if (n.type === 'upcoming_reminder') {
    const t = teams(n.title);
    const live = remaining === 0;
    return (
      <>
        {live
          ? <i className="gc-island__dot" style={{ background: 'var(--gc-green)' }} />
          : remaining != null
            ? <b className="gc-island__piece">{clockText(remaining)}</b>
            : <i className="gc-island__dot" style={{ background: 'var(--gc-ochre)' }} />}
        <b className="gc-island__piece">{live ? 'Live' : t ? `${initials(t[0])} ${initials(t[1])}` : 'Soon'}</b>
      </>
    );
  }
  if (n.type === 'match_started') {
    return <><i className="gc-island__dot gc-live-dot" /><b className="gc-island__piece">Live</b></>;
  }
  if (n.type === 'match_ended') {
    const rows = resultRows(n.body);
    const cap = resultCaption(n.body, n.title);
    const short = /\bwon by [^,.]+/i.exec(cap)?.[0] ?? 'Result';
    return (
      <>
        <span className="gc-island__crest gc-island__crest--chip" style={{ background: 'var(--gc-ochre)' }}>
          {rows.length ? initials(rows[0].team) : 'GC'}
        </span>
        <b className="gc-island__piece gc-island__piece--s">{short}</b>
      </>
    );
  }
  if (n.type === 'special_moment') {
    return <><i className="gc-island__dot" style={{ background: 'var(--gc-plum)' }} /><b className="gc-island__piece">Moment</b></>;
  }
  if (n.type === 'custom') {
    return <><i className="gc-island__dot" style={{ background: 'var(--gc-ochre)' }} /><b className="gc-island__piece">Alert</b></>;
  }
  const ball = n.type === 'six' ? 'var(--gc-green)' : n.type === 'four' ? 'var(--gc-ochre)' : 'var(--gc-live)';
  return <><i className="gc-island__dot" style={{ background: ball }} /><b className="gc-island__piece">{livePiece(n)}</b></>;
}

/* ---------- the demo story: all eight designs, in match order ---------- */

function demoNotices(preview = false): Notice[] {
  const now = Date.now();
  return [
    { id: 1001, type: 'upcoming_reminder', title: 'Wide Warriors vs Rising Stars', body: 'MBA Road Turf, Andheri. Toss in a few minutes.', url: '/home', startsAt: now + 4200, preview },
    { id: 1002, type: 'match_started', title: 'Wide Warriors vs Rising Stars', body: 'Toss done. Wide Warriors bat first. Over 1 coming up.', url: '/home', preview },
    { id: 1003, type: 'four', title: 'Four! Harry finds the gap', body: 'Wide Warriors 41/0 after 4.2 overs.', url: '/home', preview },
    { id: 1004, type: 'six', title: 'Six! Harry into the crowd', body: 'Wide Warriors 47/0 after 4.3 overs.', url: '/home', preview },
    { id: 1005, type: 'wicket', title: 'Wicket! Rahul gone', body: 'Rahul c Imran b Chetan. Wide Warriors 133/6 after 16.2 overs.', url: '/home', preview },
    { id: 1006, type: 'special_moment', title: 'Hat-trick! Imran on fire', body: '3 wickets in 3 balls — stadium goes wild at Andheri Turf!', url: '/home', preview },
    { id: 1007, type: 'match_ended', title: 'Galli Cup final', body: 'Mahakal Warriors 92/3 beat Sector 9 Boys 88/7. Mahakal won by 4 runs.', url: '/home', preview },
    { id: 1008, type: 'custom', title: 'Floodlight Final Tonight', body: 'Gates open at 8:00 PM — watch live in HD with multi-cam angles.', url: '/home', preview },
  ];
}

export default function NotificationToast() {
  const router = useRouter();
  const { token, user } = useAuthStore();
  const [active, setActive] = useState<Notice | null>(null);
  const [queue, setQueue] = useState<Notice[]>([]);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [state, setState] = useState<'chip' | 'full'>('chip');
  const [settled, setSettled] = useState(false);
  const [shake, setShake] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const idRef = useRef(0);
  const seenTagsRef = useRef<Map<string, number>>(new Map());
  const syncedUserRef = useRef<string | null>(null);

  /* Silently keep the unified root /sw.js push token synced for signed-in PWA users
     who already granted notification permission (migrates old isolated SWs automatically). */
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    const key = user?.id || 'anon';
    if (syncedUserRef.current === key) return;
    syncedUserRef.current = key;
    registerDevicePush(token || undefined).catch(() => {});
  }, [token, user?.id]);

  /* foreground push → queue up; ?alerts=demo plays all eight designs once */
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    onForegroundMessage((payload) => {
      const data = (payload.data || {}) as Record<string, string>;
      const title = payload.notification?.title || data.title || 'GullyCast';
      const body = payload.notification?.body || data.body || '';
      const dedupeKey = data.tag || `${data.type || 'match_started'}:${title}:${body}`;
      const now = Date.now();
      const prevTs = seenTagsRef.current.get(dedupeKey);
      if (prevTs && now - prevTs < 5000) return;
      seenTagsRef.current.set(dedupeKey, now);
      if (seenTagsRef.current.size > 40) {
        const oldest = seenTagsRef.current.keys().next().value;
        if (oldest) seenTagsRef.current.delete(oldest);
      }

      const type = (data.type as EventType) || 'match_started';
      setQueue((prev) => [
        ...prev,
        {
          id: ++idRef.current,
          type: EV[type] ? type : 'match_started',
          title,
          body,
          url: data.url || '/home',
          startsAt: startsAtFrom(data),
        },
      ].slice(-QUEUE_MAX));
    }).then((fn) => { cleanup = fn; });

    let demoTimer: number | undefined;
    try {
      if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('alerts') === 'demo') {
        idRef.current = 2000;
        demoTimer = window.setTimeout(() => setQueue(demoNotices(true)), 900);
      }
    } catch { /* no URL — skip the demo */ }

    const onPreviewSingle = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<Notice>>).detail;
      if (!detail || !detail.type) return;
      const t = EV[detail.type] ? detail.type : 'match_started';
      const item: Notice = {
        id: ++idRef.current,
        type: t,
        title: detail.title || 'GullyCast',
        body: detail.body || '',
        url: detail.url || '/alerts',
        startsAt: detail.startsAt,
        preview: detail.preview ?? true,
      };
      setQueue([]);
      setActive(item);
      setPhase('in');
      setState('chip');
      setSettled(false);
      setShake(false);
    };

    const onPreviewAll = () => {
      const batch = demoNotices(true).map((n) => ({ ...n, id: ++idRef.current }));
      setActive(null);
      setPhase('in');
      setState('chip');
      setSettled(false);
      setShake(false);
      setQueue(batch);
    };

    const onPreviewClear = () => {
      setQueue([]);
      setPhase('out');
      setSettled(false);
    };

    window.addEventListener('gc:preview-notice', onPreviewSingle);
    window.addEventListener('gc:preview-notice-all', onPreviewAll);
    window.addEventListener('gc:preview-notice-clear', onPreviewClear);

    return () => {
      cleanup?.();
      if (demoTimer) window.clearTimeout(demoTimer);
      window.removeEventListener('gc:preview-notice', onPreviewSingle);
      window.removeEventListener('gc:preview-notice-all', onPreviewAll);
      window.removeEventListener('gc:preview-notice-clear', onPreviewClear);
    };
  }, []);

  const next = useCallback((n: Notice) => {
    setActive(n);
    setPhase('in');
    setState('chip');
    setSettled(false);
    setShake(false);
  }, []);

  /* nothing showing + queue not empty → the next one drops out of the bar */
  useEffect(() => {
    if (active || queue.length === 0) return;
    next(queue[0]);
    setQueue((q) => q.slice(1));
  }, [active, queue, next]);

  /* if a wicket/six settled to its chip and another alert arrives in the queue, advance quickly */
  useEffect(() => {
    if (!active || !settled || queue.length === 0 || phase === 'out') return;
    const t = window.setTimeout(() => setPhase('out'), 900);
    return () => window.clearTimeout(t);
  }, [active, settled, queue.length, phase]);

  /* the wicket island shivers just before it pops open */
  useEffect(() => {
    if (!active || active.type !== 'wicket') return;
    const t = window.setTimeout(() => setShake(true), 220);
    return () => window.clearTimeout(t);
  }, [active]);

  /* live countdown for the reminder that has a start time */
  useEffect(() => {
    if (!active || active.type !== 'upcoming_reminder' || !active.startsAt) {
      setRemaining(null);
      return;
    }
    const at = active.startsAt;
    const tick = () => setRemaining(Math.max(0, at - Date.now()));
    tick();
    const t = window.setInterval(tick, 250);
    return () => window.clearInterval(t);
  }, [active]);

  /* chip → full card → settle: chip stays for wicket/six, others contract */
  useEffect(() => {
    if (!active) return;
    const stayDuration = active.preview ? 2000 : STAY_MS;
    const timers: number[] = [
      window.setTimeout(() => setState('full'), EXPAND_MS),
      window.setTimeout(() => {
        if (STAYS.has(active.type)) {
          setSettled(true);
          setState('chip');
          timers.push(window.setTimeout(() => setPhase('out'), stayDuration));
        } else {
          setPhase('out');
        }
      }, settleMs(active)),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [active]);

  /* unmount cleanly after exit animation finishes so queued notices play */
  useEffect(() => {
    if (!active || phase !== 'out') return;
    const t = window.setTimeout(() => {
      setActive(null);
      setPhase('in');
      setState('chip');
      setSettled(false);
      setShake(false);
    }, 280);
    return () => window.clearTimeout(t);
  }, [active, phase]);

  const reset = () => {
    setPhase('in');
    setState('chip');
    setSettled(false);
    setShake(false);
  };

  const tap = (n: Notice) => {
    setActive(null);
    reset();
    if (n.url) router.push(n.url);
  };

  const dismiss = () => {
    setPhase('out');
    setSettled(false);
  };

  if (!active) return null;
  const st = EV[active.type] ?? EV.match_started;

  return (
    <div className="gc-island-wrap" data-shake={shake ? '1' : undefined}>
      <div
        className="gc-island"
        data-ev={st.ev}
        data-state={state}
        data-phase={phase}
        data-settled={settled ? '1' : '0'}
        role="status"
        aria-live="polite"
        onClick={() => tap(active)}
      >
        {/* compact score chip */}
        <span className="gc-island__chip">
          <Chip n={active} remaining={remaining} />
          {settled && (
            <span
              className="gc-island__close"
              role="button"
              tabIndex={0}
              aria-label="Dismiss"
              onClick={(e) => { e.stopPropagation(); dismiss(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); dismiss(); } }}
            >
              <Icon name="x" size={12} strokeWidth={2.4} />
            </span>
          )}
        </span>
        {/* full card, mounted only while open so every animation restarts */}
        {state === 'full' && (
          <span className="gc-island__frame" key={active.id}>
            <NoticeHeader n={active} onDismiss={dismiss} />
            <FullBody n={active} remaining={remaining} />
            <span className="gc-island__pills">
              <button
                type="button"
                className="gc-island__pill"
                onClick={(e) => { e.stopPropagation(); dismiss(); }}
              >
                Dismiss
              </button>
              <button
                type="button"
                className="gc-island__pill--main gc-island__pill"
                onClick={(e) => { e.stopPropagation(); tap(active); }}
              >
                {st.cta}
              </button>
            </span>
            <span
              className="gc-island__progress"
              aria-hidden="true"
              style={{
                background: st.ink,
                animationDuration: `${Math.max(1800, settleMs(active) - EXPAND_MS)}ms`,
              }}
            />
          </span>
        )}
      </div>
    </div>
  );
}
