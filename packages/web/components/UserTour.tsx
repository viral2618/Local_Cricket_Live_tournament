'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

export type TourPreviewKind =
  | 'hero'
  | 'nav'
  | 'search'
  | 'highlights'
  | 'turfs'
  | 'challenge'
  | 'profile'
  | 'admin-stats'
  | 'admin-matches'
  | 'admin-streams'
  | 'admin-score'
  | 'admin-ads'
  | 'admin-setup'
  | 'admin-pages';

export type TourStep = {
  id: string;
  title: string;
  path: string;
  mobilePath?: string;
  desc: string;
  mobileDesc?: string;
  tip?: string;
  mobileTip?: string;
  category?: string;
  preview?: TourPreviewKind;
  icon: IconName;
  tone?: 'brand' | 'live' | 'green' | 'ochre' | 'slate' | 'plum';
  selectors?: string[];
  radius?: number;
  pad?: number;
  desktopOnly?: boolean;
};

type Rect = { top: number; left: number; width: number; height: number };

const STORAGE_KEY = 'gc_user_tour_done_v1';
export const USER_TOUR_OPEN_EVENT = 'gc-user-tour-open';
export const USER_TOUR_FORCE_KEY = 'gc_user_tour_force';

export function openUserTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(USER_TOUR_OPEN_EVENT));
  }
}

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

/** Minimal editorial monochrome line-art icon inspired by the reference gallery header */
function EditorialHandIcon() {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden="true"
      className="gc-tg-sketch"
    >
      {/* Clean 2x2 grid window */}
      <rect x="8" y="8" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <rect x="21" y="8" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <rect x="8" y="20" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      {/* Active lifted tile being arranged */}
      <rect
        x="22"
        y="21"
        width="14"
        height="13"
        rx="2"
        fill="var(--gc-brand-tint)"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      {/* Stylized minimal hand gesture placing the tile */}
      <path
        d="M27 32.5V27.5C27 26.4 27.9 25.5 29 25.5C30.1 25.5 31 26.4 31 27.5V31.5M31 29.8C31 28.7 31.9 27.8 33 27.8C34.1 27.8 35 28.7 35 29.8V32.5M35 30.8C35 29.7 35.9 28.8 37 28.8C38.1 28.8 39 29.7 39 30.8V33.5M39 31.8C39 30.7 39.9 29.8 41 29.8C42.1 29.8 43 30.7 43 31.8V38.5C43 43.2 39.2 47 34.5 47H31.5C27.2 47 24.5 44.3 23.6 40.3L22.5 35.8C22.2 34.6 23 33.4 24.2 33.1C25.3 32.9 26.4 33.5 26.8 34.5L27.5 36.2"
        fill="var(--gc-surface)"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Crisp miniature GullyCast UI previews crafted with pure --gc-* design tokens */
function CardPreview({ kind }: { kind?: TourPreviewKind }) {
  switch (kind) {
    case 'hero':
      return (
        <div className="gc-tg-mock-card">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-[10px] font-bold tracking-[0.08em] uppercase text-[var(--gc-live-ink)]">
              Live · Over 15.2
            </span>
            <span className="w-5 h-5 rounded-md bg-[var(--gc-brand-tint)] text-[var(--gc-brand)] grid place-items-center">
              <Icon name="video" size={11} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-[12px] font-semibold text-[var(--gc-text)]">Gully XI vs Royals</div>
              <div className="text-[10px] text-[var(--gc-text-3)] mt-0.5">Shivaji Park Turf</div>
            </div>
            <div className="text-[18px] font-bold tabular-nums tracking-tight text-[var(--gc-text)]">
              142/4
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-md text-[10px] font-semibold bg-[var(--gc-brand)] text-[var(--gc-brand-on)]">
              Watch live
            </span>
            <span className="px-2 py-1 rounded-md text-[10px] font-medium bg-[var(--gc-raised)] text-[var(--gc-text-2)] border border-[var(--gc-border)]">
              Scorecard
            </span>
          </div>
        </div>
      );

    case 'nav':
      return (
        <div className="gc-tg-mock-stack">
          <div className="grid grid-cols-3 gap-1.5 mb-3 opacity-60">
            <div className="h-9 rounded-lg bg-[var(--gc-raised)] border border-[var(--gc-border)]" />
            <div className="h-9 rounded-lg bg-[var(--gc-raised)] border border-[var(--gc-border)]" />
            <div className="h-9 rounded-lg bg-[var(--gc-raised)] border border-[var(--gc-border)]" />
          </div>
          <div className="px-2.5 py-2 rounded-2xl bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] shadow-sm flex items-center justify-between gap-1">
            {(['home', 'radio', 'pin', 'bell', 'user'] as IconName[]).map((ic, i) => (
              <span
                key={ic}
                className="w-8 h-7 rounded-xl grid place-items-center"
                style={
                  i === 0
                    ? { background: 'var(--gc-brand-tint)', color: 'var(--gc-brand)' }
                    : { color: 'var(--gc-text-3)' }
                }
              >
                <Icon name={ic} size={13} />
              </span>
            ))}
          </div>
        </div>
      );

    case 'search':
      return (
        <div className="gc-tg-mock-card">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] mb-2">
            <Icon name="search" size={11} className="text-[var(--gc-text-3)]" />
            <span className="text-[11px] text-[var(--gc-text-2)] flex-1">Shivaji Park</span>
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]">
              ⌘K
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2 py-1 rounded-md bg-[var(--gc-brand-tint)]">
              <span className="text-[10.5px] font-medium text-[var(--gc-text)]">Gully XI vs Kings</span>
              <span className="text-[9.5px] text-[var(--gc-brand)]">Live</span>
            </div>
            <div className="flex items-center justify-between px-2 py-1 rounded-md">
              <span className="text-[10.5px] text-[var(--gc-text-2)]">Shivaji Box Turf</span>
              <span className="text-[9.5px] text-[var(--gc-text-3)]">1.4 km</span>
            </div>
          </div>
        </div>
      );

    case 'highlights':
      return (
        <div className="flex items-end justify-center gap-2 pt-1">
          {[
            { tag: 'FOUR', tone: 'var(--gc-brand)', h: 'h-[82px]', rot: '-rotate-3' },
            { tag: 'SIX', tone: 'var(--gc-plum-ink)', h: 'h-[98px]', rot: 'rotate-0' },
            { tag: 'WKT', tone: 'var(--gc-live-ink)', h: 'h-[82px]', rot: 'rotate-3' },
          ].map((reel) => (
            <div
              key={reel.tag}
              className={`w-[62px] ${reel.h} ${reel.rot} rounded-xl bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] p-2 flex flex-col justify-between shadow-sm`}
            >
              <span className="text-[9px] font-bold tracking-[0.06em]" style={{ color: reel.tone }}>
                {reel.tag}
              </span>
              <span className="w-6 h-6 rounded-full bg-[var(--gc-sunken)] border border-[var(--gc-border)] grid place-items-center text-[var(--gc-text)]">
                <Icon name="video" size={10} />
              </span>
            </div>
          ))}
        </div>
      );

    case 'turfs':
      return (
        <div className="gc-tg-mock-card relative overflow-hidden">
          <svg viewBox="0 0 180 86" className="w-full h-[78px]" aria-hidden="true">
            <circle cx="52" cy="48" r="36" fill="var(--gc-green-tint)" stroke="var(--gc-border-strong)" strokeWidth="1" />
            <ellipse cx="52" cy="48" rx="18" ry="36" fill="none" stroke="var(--gc-border)" strokeWidth="1" />
            <line x1="16" y1="48" x2="88" y2="48" stroke="var(--gc-border)" strokeWidth="1" />
            <circle cx="42" cy="34" r="4" fill="var(--gc-green)" />
            <circle cx="64" cy="54" r="4" fill="var(--gc-brand)" />
            <rect x="98" y="18" width="74" height="50" rx="10" fill="var(--gc-surface)" stroke="var(--gc-border-strong)" strokeWidth="1" />
            <text x="108" y="37" fill="var(--gc-text)" fontSize="9.5" fontWeight="600">Arena Turf</text>
            <text x="108" y="51" fill="var(--gc-ochre-ink)" fontSize="9" fontWeight="600">₹800 / hr</text>
            <text x="108" y="61" fill="var(--gc-text-3)" fontSize="7.5">1.2 km away</text>
          </svg>
        </div>
      );

    case 'challenge':
      return (
        <div className="gc-tg-mock-card">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex-1 text-center py-1.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)]">
              <div className="text-[10.5px] font-semibold text-[var(--gc-text)]">Your XI</div>
            </div>
            <span className="text-[10px] font-bold text-[var(--gc-ochre-ink)]">VS</span>
            <div className="flex-1 text-center py-1.5 rounded-lg bg-[var(--gc-ochre-tint)] border border-[var(--gc-border)]">
              <div className="text-[10.5px] font-semibold text-[var(--gc-text)]">Rival XI</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-[10px] text-[var(--gc-text-2)] px-0.5">
            <span>Sun · 7:00 AM</span>
            <span className="font-semibold text-[var(--gc-brand)]">Send invite</span>
          </div>
        </div>
      );

    case 'profile':
      return (
        <div className="gc-tg-mock-card space-y-2">
          {[
            { label: 'AI Voice', val: 'Hindi Pro', on: true },
            { label: 'Appearance', val: 'Auto', on: true },
            { label: 'Winter Frost', val: 'Battery', on: false },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-medium text-[var(--gc-text)]">{row.label}</span>
              <div className="flex items-center gap-1.5">
                <span className="text-[9.5px] text-[var(--gc-text-3)]">{row.val}</span>
                <span
                  className="w-6 h-3.5 rounded-full relative inline-block"
                  style={{ background: row.on ? 'var(--gc-brand)' : 'var(--gc-border-strong)' }}
                >
                  <span
                    className="absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white transition-all"
                    style={{ left: row.on ? 12 : 2 }}
                  />
                </span>
              </div>
            </div>
          ))}
        </div>
      );

    case 'admin-stats':
      return (
        <div className="gc-tg-mock-card grid grid-cols-3 gap-2">
          {[
            { l: 'Matches', v: '12' },
            { l: 'Live', v: '2', live: true },
            { l: 'Cams', v: '4' },
          ].map((s) => (
            <div key={s.l} className="p-2 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-center">
              <div
                className="text-[15px] font-bold tabular-nums"
                style={{ color: s.live ? 'var(--gc-live-ink)' : 'var(--gc-text)' }}
              >
                {s.v}
              </div>
              <div className="text-[9px] text-[var(--gc-text-3)] mt-0.5">{s.l}</div>
            </div>
          ))}
        </div>
      );

    case 'admin-matches':
      return (
        <div className="gc-tg-mock-card space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[var(--gc-text)]">Cup Final</span>
            <span className="text-[9.5px] text-[var(--gc-ochre-ink)] font-medium">Upcoming</span>
          </div>
          <div className="h-6 rounded-md bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2 flex items-center text-[10px] text-[var(--gc-text-3)]">
            Team A vs Team B · 8:00 AM
          </div>
          <div className="flex gap-1.5">
            <span className="px-2 py-1 rounded-md text-[9.5px] font-semibold bg-[var(--gc-brand)] text-[var(--gc-brand-on)]">
              Create match
            </span>
          </div>
        </div>
      );

    case 'admin-streams':
      return (
        <div className="gc-tg-mock-card space-y-2">
          {['Cam 1 · Main pitch', 'Cam 2 · Bowler end'].map((c, i) => (
            <div
              key={c}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)]"
            >
              <span className="text-[10.5px] font-medium text-[var(--gc-text)]">{c}</span>
              <span
                className="text-[9.5px] font-semibold"
                style={{ color: i === 0 ? 'var(--gc-green-ink)' : 'var(--gc-text-3)' }}
              >
                {i === 0 ? 'Active' : 'Standby'}
              </span>
            </div>
          ))}
        </div>
      );

    case 'admin-score':
      return (
        <div className="gc-tg-mock-card">
          <div className="flex items-baseline justify-between mb-2.5">
            <span className="text-[10px] font-semibold text-[var(--gc-live-ink)]">Ball-by-ball</span>
            <span className="text-[15px] font-bold tabular-nums text-[var(--gc-text)]">86/2</span>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {['0', '1', '2', '4', '6', 'W'].map((b) => (
              <span
                key={b}
                className="h-7 rounded-md grid place-items-center text-[10.5px] font-bold border border-[var(--gc-border)]"
                style={
                  b === 'W'
                    ? { background: 'var(--gc-live-tint)', color: 'var(--gc-live-ink)' }
                    : b === '6'
                      ? { background: 'var(--gc-brand)', color: 'var(--gc-brand-on)' }
                      : { background: 'var(--gc-surface)', color: 'var(--gc-text)' }
                }
              >
                {b}
              </span>
            ))}
          </div>
        </div>
      );

    case 'admin-ads':
      return (
        <div className="gc-tg-mock-card space-y-2">
          <div className="h-11 rounded-lg bg-[var(--gc-ochre-tint)] border border-[var(--gc-border)] flex items-center justify-between px-3">
            <span className="text-[10.5px] font-semibold text-[var(--gc-text)]">Local Sponsor Banner</span>
            <Icon name="sparkle" size={12} className="text-[var(--gc-ochre-ink)]" />
          </div>
          <div className="flex items-center justify-between text-[10px] px-0.5">
            <span className="text-[var(--gc-text-3)]">UTR verified</span>
            <span className="font-semibold text-[var(--gc-green-ink)]">Ad break ready</span>
          </div>
        </div>
      );

    case 'admin-setup':
      return (
        <div className="gc-tg-mock-card space-y-1.5">
          {['Stream link tested', 'Playing XI locked', 'Push alerts ready'].map((item) => (
            <div key={item} className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] grid place-items-center">
                <Icon name="check" size={9} />
              </span>
              <span className="text-[10.5px] text-[var(--gc-text)]">{item}</span>
            </div>
          ))}
        </div>
      );

    case 'admin-pages':
    default:
      return (
        <div className="gc-tg-mock-card grid grid-cols-2 gap-1.5">
          {['Tournaments', 'Scorers', 'Alerts', 'Turfs'].map((item) => (
            <div
              key={item}
              className="px-2.5 py-2 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[10.5px] font-medium text-[var(--gc-text)]"
            >
              {item}
            </div>
          ))}
        </div>
      );
  }
}

/**
 * Editorial Feature Gallery Tour (inspired by the Claude inspiration deck):
 * - Gallery view: clean serif headline, live search bar, horizontal swipeable
 *   feature cards with bespoke GullyCast miniature previews & quiet category footers.
 * - Spotlight view: tapping any card opens a non-occluding lightweight ring + slim
 *   floating bar on the real element so users see the entire app behind it.
 * Styled 100% with GullyCast --gc-* tokens (Dark + Daylight compatible).
 */
export function SpotlightTour({
  steps,
  storageKey,
  openEvent,
  forceSessionKey,
  ready = true,
  dialogLabel = 'App tour',
  headline = 'Get inspired by what you can do with GullyCast',
  subtitle = 'Browse quick guides across live streams, 3D turf maps, highlights, team challenges, and playback settings.',
  searchPlaceholder = 'Search features',
  doneLabel = 'Done',
  skipLabel = 'Close',
}: {
  steps: TourStep[];
  storageKey: string;
  openEvent: string;
  forceSessionKey?: string;
  ready?: boolean;
  dialogLabel?: string;
  headline?: string;
  subtitle?: string;
  searchPlaceholder?: string;
  startLabel?: string;
  doneLabel?: string;
  skipLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'gallery' | 'spotlight'>('gallery');
  const [query, setQuery] = useState('');
  const [stepIdx, setStepIdx] = useState(0);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const hasAutoOpenedRef = useRef(false);

  useEffect(() => {
    const sync = () => setIsCompact(window.innerWidth < 1024);
    sync();
    window.addEventListener('resize', sync, { passive: true });
    return () => window.removeEventListener('resize', sync);
  }, []);

  const activeSteps = useMemo(
    () => steps.filter((s) => !(s.desktopOnly && isCompact)),
    [steps, isCompact],
  );

  const filteredSteps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeSteps;
    return activeSteps.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        (s.mobileDesc || '').toLowerCase().includes(q) ||
        (s.category || s.path).toLowerCase().includes(q),
    );
  }, [activeSteps, query]);

  const safeIdx = Math.min(stepIdx, Math.max(0, activeSteps.length - 1));
  const step = activeSteps[safeIdx] ?? activeSteps[0] ?? steps[0];

  useEffect(() => {
    const onOpen = () => {
      setQuery('');
      setMode('gallery');
      setSpot(null);
      setOpen(true);
    };
    window.addEventListener(openEvent, onOpen);
    return () => window.removeEventListener(openEvent, onOpen);
  }, [openEvent]);

  useEffect(() => {
    if (forceSessionKey) {
      try {
        if (sessionStorage.getItem(forceSessionKey) === '1') {
          sessionStorage.removeItem(forceSessionKey);
          hasAutoOpenedRef.current = true;
          setMode('gallery');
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
    const t = window.setTimeout(() => setOpen(true), 700);
    return () => window.clearTimeout(t);
  }, [ready, storageKey, forceSessionKey]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      /* private mode */
    }
    setOpen(false);
    setMode('gallery');
    setSpot(null);
  }, [storageKey]);

  const measureSpot = useCallback((targetStep: TourStep) => {
    const el = findTarget(targetStep.selectors);
    if (!el) {
      setSpot(null);
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r = el.getBoundingClientRect();
    const pad = targetStep.pad ?? 6;
    const top = Math.max(6, r.top - pad);
    const left = Math.max(6, r.left - pad);
    const width = Math.min(w - left - 6, r.width + pad * 2);
    const height = Math.min(h - top - 6, r.height + pad * 2);
    setSpot({ top, left, width, height });
  }, []);

  const showStepOnPage = useCallback(
    (idx: number) => {
      const target = activeSteps[idx];
      if (!target) return;
      setStepIdx(idx);
      const el = findTarget(target.selectors);
      if (!el) {
        // No on-page DOM target (e.g. off-screen or general intro) — keep clean focus in gallery
        setSpot(null);
        return;
      }
      setMode('spotlight');
      const style = window.getComputedStyle(el);
      if (style.position !== 'fixed') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
      window.requestAnimationFrame(() => measureSpot(target));
      window.setTimeout(() => measureSpot(target), 320);
    },
    [activeSteps, measureSpot],
  );

  useEffect(() => {
    if (!open || mode !== 'spotlight') return;
    const onChange = () => measureSpot(step);
    window.addEventListener('resize', onChange, { passive: true });
    window.addEventListener('scroll', onChange, { passive: true });
    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange);
    };
  }, [open, mode, step, measureSpot]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (mode === 'spotlight') setMode('gallery');
        else finish();
      } else if (mode === 'spotlight' && e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (safeIdx + 1) % activeSteps.length;
        showStepOnPage(nextIdx);
      } else if (mode === 'spotlight' && e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (safeIdx - 1 + activeSteps.length) % activeSteps.length;
        showStepOnPage(prevIdx);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, mode, safeIdx, activeSteps.length, finish, showStepOnPage]);

  const scrollRail = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(260, el.clientWidth * 0.72), behavior: 'smooth' });
  };

  if (!open) return null;

  // ── Non-occluding live element highlight bar when user taps a card ──
  if (mode === 'spotlight') {
    const isBottomDock = !!spot && spot.top + spot.height > (typeof window !== 'undefined' ? window.innerHeight * 0.78 : 640);
    const barPos: React.CSSProperties = isBottomDock && spot
      ? { bottom: Math.max(16, window.innerHeight - spot.top + 14), top: 'auto' }
      : { bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))', top: 'auto' };
    const nextIdx = safeIdx + 1;
    const hasNext = nextIdx < activeSteps.length;

    return (
      <div className="gc-tour-root" role="dialog" aria-modal="true" aria-label={`${dialogLabel}: ${step.title}`}>
        <div className="fixed inset-0" onClick={() => setMode('gallery')} aria-hidden="true" />
        {spot && (
          <div
            className="gc-tour-spot gc-tour-spot--compact"
            style={{
              top: spot.top,
              left: spot.left,
              width: spot.width,
              height: spot.height,
              borderRadius: step.radius ?? 16,
            }}
            aria-hidden="true"
          />
        )}

        <div className="gc-tg-bar" style={barPos} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setMode('gallery')}
            className="gc-tg-bar__back"
            aria-label="Back to guide gallery"
          >
            <Icon name="chevL" size={14} />
            <span className="hidden sm:inline">Guide</span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold truncate" style={{ color: 'var(--gc-text)' }}>
              {step.title}
            </div>
            <div className="text-[11.5px] truncate" style={{ color: 'var(--gc-text-2)' }}>
              {isCompact && step.mobileDesc ? step.mobileDesc : step.desc}
            </div>
          </div>

          <button
            type="button"
            onClick={() => (hasNext ? showStepOnPage(nextIdx) : finish())}
            className="gc-tg-bar__cta"
          >
            {hasNext ? 'Next' : doneLabel}
          </button>
        </div>
      </div>
    );
  }

  // ── Editorial Feature Gallery (matches reference screenshot with GullyCast UI tokens) ──
  return (
    <div
      className="gc-tg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={dialogLabel}
      onClick={finish}
    >
      <div className="gc-tg-sheet" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={finish}
          aria-label={`Close ${dialogLabel}`}
          className="gc-tg-close"
        >
          <Icon name="x" size={16} />
        </button>

        {/* Minimal top-left line-art icon + editorial serif headline */}
        <div className="gc-tg-head">
          <div className="mb-3 sm:mb-4 text-[var(--gc-text)]">
            <EditorialHandIcon />
          </div>

          <h2 className="gc-tg-title">{headline}</h2>
          <p className="gc-tg-sub">{subtitle}</p>

          {/* Sleek live search input + subtle desktop carousel arrows */}
          <div className="mt-5 flex items-center justify-between gap-3">
            <label className="gc-tg-search">
              <Icon name="search" size={15} className="text-[var(--gc-text-3)] shrink-0" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="gc-tg-search__input"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer p-0.5"
                >
                  <Icon name="x" size={13} />
                </button>
              )}
            </label>

            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => scrollRail(-1)}
                aria-label="Scroll left"
                className="gc-tg-navbtn"
              >
                <Icon name="chevL" size={15} />
              </button>
              <button
                type="button"
                onClick={() => scrollRail(1)}
                aria-label="Scroll right"
                className="gc-tg-navbtn"
              >
                <Icon name="chevR" size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Horizontal swipeable card carousel (peeking edge card across mobile/tablet/desktop) */}
        <div ref={railRef} className="gc-tg-rail" role="list">
          {filteredSteps.length === 0 ? (
            <div className="px-6 py-10 text-center w-full text-[13.5px]" style={{ color: 'var(--gc-text-2)' }}>
              No matching guide found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredSteps.map((s) => {
              const realIdx = activeSteps.findIndex((x) => x.id === s.id);
              const desc = isCompact && s.mobileDesc ? s.mobileDesc : s.desc;
              const hasTarget = !!s.selectors?.length;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="listitem"
                  onClick={() => (hasTarget ? showStepOnPage(realIdx) : undefined)}
                  className={`gc-tg-card ${hasTarget ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <div className="gc-tg-card__preview">
                    <CardPreview kind={s.preview} />
                  </div>

                  <div className="gc-tg-card__body">
                    <h3 className="gc-tg-card__title">{s.title}</h3>
                    <p className="gc-tg-card__desc">{desc}</p>

                    <div className="gc-tg-card__foot">
                      <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--gc-text-3)' }}>
                        <Icon name={s.icon} size={13} />
                        <span>{s.category || s.path}</span>
                      </span>
                      {hasTarget && (
                        <span className="text-[11.5px] font-medium gc-tg-card__show" style={{ color: 'var(--gc-brand)' }}>
                          Show me
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Calm minimal footer */}
        <div className="gc-tg-footer">
          <span className="text-[12px]" style={{ color: 'var(--gc-text-3)' }}>
            Swipe cards · Tap any card to highlight it on screen
          </span>
          <button type="button" onClick={finish} className="gc-tg-done">
            {skipLabel === 'Close' ? 'Got it' : skipLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const USER_STEPS: TourStep[] = [
  {
    id: 'hero',
    title: 'Watch live matches',
    path: 'Home → Top Match Card',
    category: 'Matches',
    preview: 'hero',
    desc: 'Open the featured card for multi-cam streaming, ball-by-ball score, live chat, and AI commentary together.',
    mobileDesc: 'Tap Watch live for stream, live score, chat, and AI commentary in one screen.',
    icon: 'video',
    tone: 'live',
    selectors: ['[data-tour="hero"]'],
    radius: 24,
    pad: 6,
  },
  {
    id: 'nav',
    title: 'Move around in one tap',
    path: 'Top Navigation Bar',
    mobilePath: 'Bottom Dock',
    category: 'Navigation',
    preview: 'nav',
    desc: 'Switch between Home, Matches, Nearby 3D Globe turf map, Alerts, and Profile settings from anywhere.',
    mobileDesc: 'Jump between Home, Matches, Nearby Globe, Alerts, and Profile from the bottom dock.',
    icon: 'home',
    tone: 'brand',
    selectors: ['[data-tour="dock"]', '[data-tour="top-nav"]'],
    radius: 36,
    pad: 5,
  },
  {
    id: 'highlights',
    title: 'Replay 4, 6 & wickets',
    path: 'Home → Highlights',
    category: 'Highlights',
    preview: 'highlights',
    desc: 'Best match moments are saved as bite-sized reels ready to replay and share with your squad.',
    mobileDesc: 'Best boundaries and wickets saved as quick reels to watch and share.',
    icon: 'trophy',
    tone: 'plum',
    selectors: ['[data-tour="highlights"]', '[data-tour="fixtures"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'turfs',
    title: 'Explore nearby turfs',
    path: 'Nearby → 3D Globe',
    category: 'Turfs',
    preview: 'turfs',
    desc: 'Compare hourly rates, timings, and photos, or launch the 3D Globe map for exact directions.',
    mobileDesc: 'Check turf prices, timings, photos, and exact routes on the 3D Globe.',
    icon: 'pin',
    tone: 'green',
    selectors: ['[data-tour="turfs"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'challenge',
    title: 'Challenge local teams',
    path: 'Home → Challenge',
    category: 'Teams',
    preview: 'challenge',
    desc: 'Find cricket squads within 25 km, send a friendly match invite, and coordinate inside built-in chat.',
    mobileDesc: 'Find teams within 25 km, send a match invite, and chat inside.',
    icon: 'bats',
    tone: 'ochre',
    selectors: ['[data-tour="challenge"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'search',
    title: 'Instant quick search',
    path: 'Top Bar → Search',
    category: 'Shortcuts',
    preview: 'search',
    desc: 'Jump straight to any team, live match, or ground. Press Ctrl + K (or ⌘K) from anywhere.',
    icon: 'search',
    tone: 'slate',
    selectors: ['[data-tour="search"]'],
    radius: 20,
    pad: 6,
    desktopOnly: true,
  },
  {
    id: 'profile',
    title: 'Voice, theme & frost',
    path: 'Profile → Preferences',
    category: 'Settings',
    preview: 'profile',
    desc: 'Pick your AI commentator voice, switch Dark or Daylight mode, and toggle Winter Frost for extra battery savings.',
    mobileDesc: 'Choose AI voice, switch themes, or toggle Winter Frost for battery life.',
    icon: 'user',
    tone: 'green',
    selectors: ['[data-tour="profile"]'],
    radius: 24,
    pad: 6,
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
      dialogLabel="GullyCast feature guide"
      headline="Get inspired by what you can do with GullyCast"
      subtitle="Explore quick cards across live matches, 3D turf maps, highlight reels, team challenges, and playback settings."
      searchPlaceholder="Search features"
      doneLabel="Done"
      skipLabel="Got it"
    />
  );
}
