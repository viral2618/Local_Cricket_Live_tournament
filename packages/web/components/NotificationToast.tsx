'use client';
/* Dynamic-island notices, the way each platform plays them (see
   notification-platforms.html): the alert springs out from under the top
   capsule as a compact score chip, pops open into the full card with a
   Dismiss pill and the one main action, then wickets and sixes settle back
   into the chip and stay — everything else contracts back into the bar.
   Tapping the island goes to the match. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onForegroundMessage } from '../lib/firebase-messaging';
import { Icon, type IconName } from './Icon';

type EventType = 'match_started' | 'match_ended' | 'wicket' | 'six' | 'four' | 'upcoming_reminder';

interface Notice {
  id: number;
  type: EventType;
  title: string;
  body: string;
  url: string;
}

const STYLE: Record<EventType, { icon: IconName; tint: string; ink: string; cta: string }> = {
  six:               { icon: 'bolt',     tint: 'var(--gc-ochre-tint)', ink: 'var(--gc-ochre-ink)', cta: 'Watch live' },
  four:              { icon: 'activity', tint: 'var(--gc-slate-tint)', ink: 'var(--gc-slate-ink)', cta: 'Watch live' },
  wicket:            { icon: 'stumps',   tint: 'var(--gc-live-tint)',  ink: 'var(--gc-live-ink)',  cta: 'Watch live' },
  match_started:     { icon: 'play',     tint: 'var(--gc-green-tint)', ink: 'var(--gc-green-ink)', cta: 'Open match' },
  match_ended:       { icon: 'trophy',   tint: 'var(--gc-plum-tint)',  ink: 'var(--gc-plum-ink)',  cta: 'View result' },
  upcoming_reminder: { icon: 'clock',    tint: 'var(--gc-ochre-tint)', ink: 'var(--gc-ochre-ink)', cta: 'Open match' },
};

/* the compact chip always shows one short piece: the score if the body has one */
const FALLBACK: Record<EventType, string> = {
  six: 'Live', four: 'Live', wicket: 'Live',
  match_started: 'Live', match_ended: 'Result', upcoming_reminder: 'Soon',
};

/* wicket and six settle back into the chip and stay, like a live activity */
const STAYS: ReadonlySet<EventType> = new Set(['wicket', 'six']);

/* compact first, open 450ms later, settle at 4800 (the mockup's timing) */
const EXPAND_MS = 450;
const SETTLE_MS = 4800;
/* safeguard so a settled chip never outlives the match moment */
const STAY_MS = 26000;
/* keep at most this many waiting behind the one that is showing */
const QUEUE_MAX = 3;

function livePiece(n: Notice): string {
  const m = /\b\d{1,3}\/\d{1,2}\b/.exec(n.body || '');
  return m ? m[0] : FALLBACK[n.type] ?? 'Live';
}

export default function NotificationToast() {
  const router = useRouter();
  const [active, setActive] = useState<Notice | null>(null);
  const [queue, setQueue] = useState<Notice[]>([]);
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  const [state, setState] = useState<'chip' | 'full'>('chip');
  const [settled, setSettled] = useState(false);
  const idRef = useRef(0);

  /* foreground push → queue up */
  useEffect(() => {
    return onForegroundMessage((payload) => {
      const data = payload.data || {};
      const type = (data.type as EventType) || 'match_started';
      setQueue((prev) => [
        ...prev,
        {
          id: ++idRef.current,
          type: STYLE[type] ? type : 'match_started',
          title: payload.notification?.title || 'GullyCast',
          body: payload.notification?.body || '',
          url: data.url || '/home',
        },
      ].slice(-QUEUE_MAX));
    });
  }, []);

  const next = useCallback((n: Notice) => {
    setActive(n);
    setPhase('in');
    setState('chip');
    setSettled(false);
  }, []);

  /* nothing showing + queue not empty → the next one drops out of the bar */
  useEffect(() => {
    if (active || queue.length === 0) return;
    next(queue[0]);
    setQueue((q) => q.slice(1));
  }, [active, queue, next]);

  /* chip → full card → settle: chip stays for wicket/six, others contract */
  useEffect(() => {
    if (!active) return;
    const timers: number[] = [
      window.setTimeout(() => setState('full'), EXPAND_MS),
      window.setTimeout(() => {
        if (STAYS.has(active.type)) {
          setSettled(true);
          setState('chip');
          timers.push(window.setTimeout(() => setPhase('out'), STAY_MS));
        } else {
          setPhase('out');
        }
      }, SETTLE_MS),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [active]);

  const tap = (n: Notice) => {
    setActive(null);
    setPhase('in');
    setState('chip');
    setSettled(false);
    router.push(n.url);
  };

  const dismiss = () => {
    setPhase('out');
    setSettled(false);
  };

  if (!active) return null;
  const st = STYLE[active.type] ?? STYLE.match_started;

  return (
    <div className="gc-island-wrap">
      <div
        className="gc-island"
        data-state={state}
        data-phase={phase}
        data-settled={settled ? '1' : '0'}
        role="status"
        aria-live="polite"
        onClick={() => tap(active)}
      >
        {/* compact score chip */}
        <span className="gc-island__chip">
          <i className="gc-island__dot" style={{ background: st.ink }} aria-hidden="true" />
          <b className="gc-island__piece">{livePiece(active)}</b>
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
        {/* full card with the pills */}
        <span className="gc-island__full">
          <span className="gc-island__row">
            <span className="gc-island__disc" style={{ background: st.tint, color: st.ink }}>
              <Icon name={st.icon} size={17} strokeWidth={2} />
            </span>
            <span className="min-w-0">
              <span className="gc-island__t">{active.title}</span>
              {active.body && <span className="gc-island__b">{active.body}</span>}
            </span>
          </span>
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
        </span>
      </div>
    </div>
  );
}
