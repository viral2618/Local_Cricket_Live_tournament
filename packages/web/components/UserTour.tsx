'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

export type TourStep = {
  id: string;
  title: string;
  path: string;
  desc: string;
  tip?: string;
  icon: IconName;
  /** Semantic CSS custom properties straight from GullyCast's design tokens */
  tone?: 'brand' | 'live' | 'green' | 'ochre' | 'slate' | 'plum';
  selectors?: string[];
  radius?: number;
  pad?: number;
};

const TONE_VARS: Record<NonNullable<TourStep['tone']>, { fg: string; bg: string; border: string }> = {
  brand: { fg: 'var(--gc-brand)',     bg: 'var(--gc-brand-tint)', border: 'var(--gc-brand)' },
  live:  { fg: 'var(--gc-live-ink)',  bg: 'var(--gc-live-tint)',  border: 'var(--gc-live)' },
  green: { fg: 'var(--gc-green-ink)', bg: 'var(--gc-green-tint)', border: 'var(--gc-green)' },
  ochre: { fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
  slate: { fg: 'var(--gc-slate-ink)', bg: 'var(--gc-slate-tint)', border: 'var(--gc-slate)' },
  plum:  { fg: 'var(--gc-plum-ink)',  bg: 'var(--gc-plum-tint)',  border: 'var(--gc-plum)' },
};

type Rect = { top: number; left: number; width: number; height: number };

function isVisibleEl(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 10 && r.height > 10;
}

function findTarget(selectors?: string[]): HTMLElement | null {
  if (!selectors?.length || typeof document === 'undefined') return null;
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && isVisibleEl(el)) return el;
  }
  return null;
}

/**
 * Reusable Claude-style interactive spotlight tour engine styled 100% with
 * GullyCast UI design tokens (works automatically in Dark & Daylight themes).
 */
export function SpotlightTour({
  steps,
  storageKey,
  openEvent,
  forceSessionKey,
  ready = true,
  dialogLabel = 'App tour',
  startLabel = 'Start tour',
  doneLabel = 'Got it',
  skipLabel = 'Skip tour',
}: {
  steps: TourStep[];
  storageKey: string;
  openEvent: string;
  forceSessionKey?: string;
  ready?: boolean;
  dialogLabel?: string;
  startLabel?: string;
  doneLabel?: string;
  skipLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(250);
  const [vp, setVp] = useState({ w: 1200, h: 800 });
  const cardRef = useRef<HTMLDivElement>(null);
  const hasAutoOpenedRef = useRef(false);

  const step = steps[stepIdx] ?? steps[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;
  const tone = TONE_VARS[step.tone ?? 'brand'];

  // Manual replay event listener
  useEffect(() => {
    const onOpen = () => {
      setStepIdx(0);
      setOpen(true);
    };
    window.addEventListener(openEvent, onOpen);
    return () => window.removeEventListener(openEvent, onOpen);
  }, [openEvent]);

  // Auto-open once for new users (or immediately when replayed via sessionStorage flag)
  useEffect(() => {
    if (forceSessionKey) {
      try {
        if (sessionStorage.getItem(forceSessionKey) === '1') {
          sessionStorage.removeItem(forceSessionKey);
          hasAutoOpenedRef.current = true;
          setStepIdx(0);
          const t = window.setTimeout(() => setOpen(true), 250);
          return () => window.clearTimeout(t);
        }
      } catch {
        /* private mode */
      }
    }
    if (!ready || hasAutoOpenedRef.current) return;
    hasAutoOpenedRef.current = true;
    try {
      if (localStorage.getItem(storageKey)) return;
    } catch {
      return;
    }
    const t = window.setTimeout(() => setOpen(true), 650);
    return () => window.clearTimeout(t);
  }, [ready, storageKey, forceSessionKey]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      /* private mode */
    }
    setOpen(false);
    setSpot(null);
  }, [storageKey]);

  const next = useCallback(() => {
    if (stepIdx >= steps.length - 1) finish();
    else setStepIdx((i) => i + 1);
  }, [stepIdx, steps.length, finish]);

  const prev = useCallback(() => {
    setStepIdx((i) => Math.max(0, i - 1));
  }, []);

  const measure = useCallback(() => {
    if (!open) return;
    setVp({ w: window.innerWidth, h: window.innerHeight });
    const el = findTarget(step.selectors);
    if (!el) {
      setSpot(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = step.pad ?? 8;
    const top = Math.max(6, r.top - pad);
    const left = Math.max(6, r.left - pad);
    const width = Math.min(window.innerWidth - left - 6, r.width + pad * 2);
    const height = Math.min(window.innerHeight - top - 6, r.height + pad * 2);
    setSpot({ top, left, width, height });
  }, [open, step]);

  // Smooth-scroll target into view & keep spotlight pinned on resize/scroll
  useEffect(() => {
    if (!open) return;
    const el = findTarget(step.selectors);
    if (el) {
      const style = window.getComputedStyle(el);
      if (style.position !== 'fixed') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    }
    measure();
    const raf1 = window.requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 360);
    const t2 = window.setTimeout(measure, 620);

    const onChange = () => measure();
    window.addEventListener('resize', onChange, { passive: true });
    window.addEventListener('scroll', onChange, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange);
    };
  }, [open, stepIdx, step, measure]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    setCardHeight(cardRef.current.offsetHeight || 250);
  }, [open, stepIdx, spot]);

  // Keyboard navigation (← / → / Enter / Esc)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, finish, next, prev]);

  const cardStyle = useMemo<React.CSSProperties>(() => {
    const margin = 12;
    const cw = Math.min(368, vp.w - margin * 2);
    const ch = cardHeight || 250;

    if (!spot) {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: cw,
      };
    }

    const centeredLeft = Math.max(margin, Math.min(vp.w - cw - margin, spot.left + spot.width / 2 - cw / 2));
    const spaceBelow = vp.h - (spot.top + spot.height) - margin;
    const spaceAbove = spot.top - margin;
    const gap = 14;

    if (spaceBelow >= ch + gap) {
      return {
        top: Math.min(vp.h - ch - margin, spot.top + spot.height + gap),
        left: centeredLeft,
        transform: 'none',
        width: cw,
      };
    }
    if (spaceAbove >= ch + gap) {
      return {
        top: Math.max(margin, spot.top - ch - gap),
        left: centeredLeft,
        transform: 'none',
        width: cw,
      };
    }
    return {
      top: Math.max(margin, Math.min(vp.h - ch - margin, vp.h * 0.5 - ch * 0.5)),
      left: centeredLeft,
      transform: 'none',
      width: cw,
    };
  }, [spot, vp, cardHeight]);

  if (!open) return null;

  const progressPct = ((stepIdx + 1) / steps.length) * 100;

  return (
    <div
      className="gc-tour-root"
      role="dialog"
      aria-modal="true"
      aria-label={`${dialogLabel} — step ${stepIdx + 1} of ${steps.length}: ${step.title}`}
    >
      {!spot ? (
        <div className="gc-tour-backdrop" onClick={finish} />
      ) : (
        <>
          <div className="fixed inset-0 bg-transparent" onClick={finish} aria-hidden="true" />
          <div
            className="gc-tour-spot"
            style={{
              top: spot.top,
              left: spot.left,
              width: spot.width,
              height: spot.height,
              borderRadius: step.radius ?? 16,
            }}
            aria-hidden="true"
          />
        </>
      )}

      <div
        ref={cardRef}
        className="gc-tour-card"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top thin progress track using GullyCast UI token */}
        <div className="h-[3px] w-full rounded-full overflow-hidden mb-3.5" style={{ background: 'var(--gc-border)' }}>
          <div
            className="h-full rounded-full transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%`, background: tone.border }}
          />
        </div>

        {/* Header row: semantic icon + breadcrumb path + close */}
        <div className="flex items-start justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-[10px] grid place-items-center shrink-0"
              style={{
                background: tone.bg,
                color: tone.fg,
                border: `1px solid var(--gc-border-strong)`,
              }}
            >
              <Icon name={step.icon} size={16} />
            </span>
            <div className="min-w-0">
              <p
                className="text-[10.5px] font-bold uppercase tracking-[0.11em] truncate"
                style={{ color: tone.fg }}
              >
                {step.path}
              </p>
              <p className="text-[11px] tabular-nums" style={{ color: 'var(--gc-text-3)' }}>
                Step {stepIdx + 1} of {steps.length}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={finish}
            aria-label={`Close ${dialogLabel}`}
            className="w-7 h-7 rounded-[8px] grid place-items-center transition-colors shrink-0 cursor-pointer border border-transparent hover:border-[var(--gc-border)]"
            style={{ color: 'var(--gc-text-3)' }}
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        <h3
          className="text-[16px] font-semibold tracking-[-0.01em] leading-snug"
          style={{ color: 'var(--gc-text)' }}
        >
          {step.title}
        </h3>
        <p className="text-[13px] leading-relaxed mt-1.5" style={{ color: 'var(--gc-text-2)' }}>
          {step.desc}
        </p>

        {step.tip && (
          <div
            className="mt-3 px-3 py-2 rounded-[10px] text-[12px] leading-snug flex items-start gap-2"
            style={{
              background: 'var(--gc-sunken)',
              border: '1px solid var(--gc-border)',
              color: 'var(--gc-text-2)',
            }}
          >
            <Icon name="info" size={13} className="shrink-0 mt-0.5 text-[var(--gc-text-3)]" />
            <span>{step.tip}</span>
          </div>
        )}

        <div
          className="mt-4 pt-3 flex items-center justify-between gap-2"
          style={{ borderTop: '1px solid var(--gc-border)' }}
        >
          <div className="flex items-center gap-1.5">
            {isFirst ? (
              <button
                type="button"
                onClick={finish}
                className="text-[12px] font-medium px-2 py-1.5 rounded-[8px] transition-colors cursor-pointer hover:text-[var(--gc-text)]"
                style={{ color: 'var(--gc-text-3)' }}
              >
                {skipLabel}
              </button>
            ) : (
              <button
                type="button"
                onClick={prev}
                className="text-[12.5px] font-semibold px-3 h-9 rounded-[10px] transition-colors cursor-pointer border"
                style={{
                  background: 'var(--gc-raised)',
                  borderColor: 'var(--gc-border)',
                  color: 'var(--gc-text)',
                }}
              >
                Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((s, i) => (
              <span
                key={s.id}
                className="h-1.5 rounded-full transition-all duration-200"
                style={{
                  width: i === stepIdx ? 14 : 5,
                  background: i === stepIdx ? 'var(--gc-brand)' : 'var(--gc-border-strong)',
                }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={next}
            className="h-9 px-3.5 rounded-[10px] text-[12.5px] font-bold transition-transform active:scale-95 cursor-pointer flex items-center gap-1 shrink-0"
            style={{
              background: 'var(--gc-brand)',
              color: 'var(--gc-brand-on)',
            }}
          >
            <span>{isLast ? doneLabel : isFirst ? startLabel : 'Next'}</span>
            {!isLast && <Icon name="chevR" size={13} />}
          </button>
        </div>
      </div>
    </div>
  );
}

const STORAGE_KEY = 'gc_user_tour_done_v1';
export const USER_TOUR_OPEN_EVENT = 'gc-user-tour-open';
export const USER_TOUR_FORCE_KEY = 'gc_user_tour_force';

export function openUserTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(USER_TOUR_OPEN_EVENT));
  }
}

const USER_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to GullyCast',
    path: 'Quick tour · 1 min',
    desc: 'Aaj se har local cricket match live broadcast ki tarah chalega. Yeh chhota interactive guide aapko dikhayega kaha se kaise kya khulta hai.',
    tip: 'Arrow keys ya Next button se aage badhein — jab chahein Skip kar sakte hain.',
    icon: 'sparkle',
    tone: 'brand',
  },
  {
    id: 'hero',
    title: 'Live match & instant watch',
    path: 'Home → Top Match Card',
    desc: 'Yahan sabse upar aapka live ya next match aata hai. "Watch live" dabao to multi-camera stream, ball-by-ball score, live chat aur AI commentary ek saath khulegi.',
    tip: 'Upcoming match pe bell dabane se match start hote hi alert aa jaata hai.',
    icon: 'video',
    tone: 'live',
    selectors: ['[data-tour="hero"]'],
    radius: 26,
    pad: 8,
  },
  {
    id: 'nav',
    title: 'Har feature ek tap door hai',
    path: 'Bottom Bar / Top Bar',
    desc: 'Home pe live overview, Matches me saare live & upcoming games, Nearby me 3D globe turf map, Alerts me notifications, aur Profile me voice & theme controls milte hain.',
    tip: 'Phone pe niche wali frosted ice bar se turant kisi bhi section pe switch karo.',
    icon: 'home',
    tone: 'brand',
    selectors: ['[data-tour="dock"]', '[data-tour="top-nav"]'],
    radius: 36,
    pad: 6,
  },
  {
    id: 'search',
    title: 'Koi bhi team ya match dhundho',
    path: 'Top Bar → Search',
    desc: 'Team ka naam, ground ya venue likho aur seedha us match ya turf pe pahunch jao.',
    tip: 'Keyboard shortcut: Ctrl + K (ya ⌘K) kahin se bhi search khol deta hai.',
    icon: 'search',
    tone: 'slate',
    selectors: ['[data-tour="search"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'highlights',
    title: '4, 6 aur Wicket reels',
    path: 'Home → Highlights',
    desc: 'Match ke best moments seedhe yahan reel ke form me save hote hain. Kisi bhi clip pe tap karke play aur share karo.',
    tip: 'Organisers score karte waqt "Mark stream start" on karke clips auto-capture kar sakte hain.',
    icon: 'trophy',
    tone: 'plum',
    selectors: ['[data-tour="highlights"]', '[data-tour="fixtures"]'],
    radius: 20,
    pad: 8,
  },
  {
    id: 'turfs',
    title: 'Nearby turfs & 3D Globe',
    path: 'Home → Turfs  /  Nearby Tab',
    desc: 'Aas-paas ke box cricket turfs ka price per hour, timings aur photos dekho. Nearby tab kholne par 3D Globe map pe exact route aur grayscale/dark theme milegi.',
    tip: 'Location allow karne se nearest grounds automatically sabse upar aa jaate hain.',
    icon: 'pin',
    tone: 'green',
    selectors: ['[data-tour="turfs"]'],
    radius: 20,
    pad: 8,
  },
  {
    id: 'challenge',
    title: 'Apni team ka match fix karo',
    path: 'Home → Challenge a Team',
    desc: 'Local squad se khelna hai? Yahan se 25 km ke andar nearby teams dhundh ke seedha match challenge bhej sakte ho.',
    tip: 'Accepted challenges ke liye andar chat bhi mil jaati hai.',
    icon: 'bats',
    tone: 'ochre',
    selectors: ['[data-tour="challenge"]'],
    radius: 20,
    pad: 8,
  },
  {
    id: 'profile',
    title: 'AI Voice, Theme & Winter Frost',
    path: 'Profile → Playback & Look',
    desc: 'Apna favourite AI Commentator choose karo, Daylight / Dark theme badlo, ya smooth battery ke liye Winter Frost ON/OFF karo. Organisers ke liye /admin mode bhi yahin milta hai.',
    tip: 'Yeh tour dubara dekhna ho to Profile → "App tour & guide" par tap karo.',
    icon: 'user',
    tone: 'green',
    selectors: ['[data-tour="profile"]'],
    radius: 24,
    pad: 8,
  },
];

export default function UserTour({ ready = true }: { ready?: boolean }) {
  return (
    <SpotlightTour
      steps={USER_STEPS}
      storageKey={STORAGE_KEY}
      openEvent={USER_TOUR_OPEN_EVENT}
      forceSessionKey={USER_TOUR_FORCE_KEY}
      ready={ready}
      dialogLabel="GullyCast app tour"
    />
  );
}
