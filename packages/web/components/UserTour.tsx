'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';

export type TourStep = {
  id: string;
  title: string;
  path: string;
  /** Optional device-specific path label shown on phone/tablet */
  mobilePath?: string;
  desc: string;
  /** Optional device-specific concise copy shown on phone/tablet */
  mobileDesc?: string;
  tip?: string;
  mobileTip?: string;
  icon: IconName;
  /** Semantic CSS custom properties straight from GullyCast's design tokens */
  tone?: 'brand' | 'live' | 'green' | 'ochre' | 'slate' | 'plum';
  selectors?: string[];
  radius?: number;
  pad?: number;
  /** Skip step on narrow screens where the target (e.g. Ctrl+K desktop search) isn't shown */
  desktopOnly?: boolean;
};

type DeviceMode = 'mobile' | 'tablet' | 'desktop';
type Placement = 'top' | 'bottom' | 'left' | 'right' | 'center' | 'sheet';

const TONE_VARS: Record<NonNullable<TourStep['tone']>, { fg: string; bg: string; border: string }> = {
  brand: { fg: 'var(--gc-brand)',     bg: 'var(--gc-brand-tint)', border: 'var(--gc-brand)' },
  live:  { fg: 'var(--gc-live-ink)',  bg: 'var(--gc-live-tint)',  border: 'var(--gc-live)' },
  green: { fg: 'var(--gc-green-ink)', bg: 'var(--gc-green-tint)', border: 'var(--gc-green)' },
  ochre: { fg: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
  slate: { fg: 'var(--gc-slate-ink)', bg: 'var(--gc-slate-tint)', border: 'var(--gc-slate)' },
  plum:  { fg: 'var(--gc-plum-ink)',  bg: 'var(--gc-plum-tint)',  border: 'var(--gc-plum)' },
};

type Rect = { top: number; left: number; width: number; height: number };

function getDeviceMode(w: number): DeviceMode {
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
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

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

/**
 * Reusable Claude-style interactive spotlight tour engine:
 * - Mobile (<640px): Floating bottom-sheet card (auto-lifts cleanly above the dock
 *   with a downward caret when highlighting the dock) + left/right touch swipe.
 * - Tablet (640–1023px): Smart anchored popover with directional arrow & dock clearance.
 * - Desktop (>=1024px): Precision Claude-style anchored popover with live arrow caret.
 * Styled 100% with GullyCast UI CSS tokens (Dark + Daylight compatible).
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
  skipLabel = 'Skip',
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
  const [cardSize, setCardSize] = useState({ w: 356, h: 240 });
  const [vp, setVp] = useState({ w: 1200, h: 800 });
  const cardRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const hasAutoOpenedRef = useRef(false);

  const device = getDeviceMode(vp.w);
  const isCompact = device !== 'desktop';

  // Automatically omit desktop-only steps (e.g. Ctrl+K search) on mobile/tablet
  const activeSteps = useMemo(
    () => steps.filter((s) => !(s.desktopOnly && isCompact)),
    [steps, isCompact],
  );

  const safeIdx = Math.min(stepIdx, Math.max(0, activeSteps.length - 1));
  const step = activeSteps[safeIdx] ?? steps[0];
  const isFirst = safeIdx === 0;
  const isLast = safeIdx === activeSteps.length - 1;
  const tone = TONE_VARS[step.tone ?? 'brand'];

  const displayPath = isCompact && step.mobilePath ? step.mobilePath : step.path;
  const displayDesc = isCompact && step.mobileDesc ? step.mobileDesc : step.desc;
  const displayTip = isCompact && step.mobileTip !== undefined ? step.mobileTip : step.tip;

  // Keep viewport synced even before opening so step filtering is accurate
  useEffect(() => {
    const syncVp = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    syncVp();
    window.addEventListener('resize', syncVp, { passive: true });
    return () => window.removeEventListener('resize', syncVp);
  }, []);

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
    if (safeIdx >= activeSteps.length - 1) finish();
    else setStepIdx(safeIdx + 1);
  }, [safeIdx, activeSteps.length, finish]);

  const prev = useCallback(() => {
    setStepIdx(Math.max(0, safeIdx - 1));
  }, [safeIdx]);

  const measure = useCallback(() => {
    if (!open) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    setVp({ w, h });
    const el = findTarget(step.selectors);
    if (!el) {
      setSpot(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = step.pad ?? (w < 640 ? 5 : 8);
    const top = Math.max(6, r.top - pad);
    const left = Math.max(6, r.left - pad);
    const width = Math.min(w - left - 6, r.width + pad * 2);
    const height = Math.min(h - top - 6, r.height + pad * 2);
    setSpot({ top, left, width, height });
  }, [open, step]);

  // Smooth-scroll target safely into the unobstructed zone above mobile card / dock
  useEffect(() => {
    if (!open) return;
    const el = findTarget(step.selectors);
    if (el) {
      const style = window.getComputedStyle(el);
      if (style.position !== 'fixed') {
        const w = window.innerWidth;
        el.scrollIntoView({
          behavior: 'smooth',
          block: w < 640 ? 'center' : 'center',
          inline: 'center',
        });
        // Keep a little breathing room below the top edge on mobile so compact tooltip fits cleanly
        if (w < 640) {
          window.setTimeout(() => {
            const rect = el.getBoundingClientRect();
            if (rect.top < 24) {
              window.scrollBy({ top: rect.top - 24, behavior: 'smooth' });
            }
          }, 220);
        }
      }
    }
    measure();
    const raf1 = window.requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 340);
    const t2 = window.setTimeout(measure, 640);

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
  }, [open, safeIdx, step, measure]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    setCardSize({
      w: cardRef.current.offsetWidth || 356,
      h: cardRef.current.offsetHeight || 240,
    });
  }, [open, safeIdx, spot, device]);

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

  // Compute Claude-style placement + live directional arrow coordinates
  const layout = useMemo<{
    style: React.CSSProperties;
    placement: Placement;
    arrowStyle?: React.CSSProperties;
  }>(() => {
    const gap = isCompact ? 11 : 14;
    const arrowHalf = 7;

    // ── MOBILE (< 640px): Compact floating coachmark tooltip (never swallows the screen) ──
    if (device === 'mobile') {
      const side = 12;
      const cw = Math.min(340, vp.w - side * 2);
      const ch = cardSize.h || 124;
      const dockSafeBottom = 94; // Clear the floating iced mobile dock
      const topSafe = 14;

      if (!spot) {
        // Welcome step: park cleanly near bottom above dock so the Hero match shines behind it
        return {
          placement: 'sheet',
          style: {
            left: Math.round((vp.w - cw) / 2),
            bottom: `calc(${dockSafeBottom}px + env(safe-area-inset-bottom, 0px))`,
            top: 'auto',
            width: cw,
            transform: 'none',
          },
        };
      }

      const spotCenterX = spot.left + spot.width / 2;
      const spotCenterY = spot.top + spot.height / 2;
      const left = clamp(spotCenterX - cw / 2, side, vp.w - cw - side);
      const arrowX = clamp(spotCenterX - left - arrowHalf, 20, cw - 34);
      const isDockTarget = spot.top + spot.height > vp.h * 0.78;

      if (isDockTarget) {
        const bottomPx = Math.max(16, vp.h - spot.top + gap);
        return {
          placement: 'top',
          style: { left, bottom: bottomPx, top: 'auto', width: cw, transform: 'none' },
          arrowStyle: { left: arrowX },
        };
      }

      const spaceBelow = vp.h - dockSafeBottom - (spot.top + spot.height);
      const spaceAbove = spot.top - topSafe;

      // Prefer below if it fits cleanly, otherwise above if it fits cleanly
      if (spaceBelow >= ch + gap) {
        return {
          placement: 'bottom',
          style: { top: spot.top + spot.height + gap, left, width: cw, transform: 'none' },
          arrowStyle: { left: arrowX },
        };
      }
      if (spaceAbove >= ch + gap) {
        return {
          placement: 'top',
          style: { top: Math.max(topSafe, spot.top - ch - gap), left, width: cw, transform: 'none' },
          arrowStyle: { left: arrowX },
        };
      }

      // Tall target fallback: hug whichever edge leaves the center of the target unobstructed
      const pinTop = spotCenterY > vp.h * 0.5;
      return {
        placement: pinTop ? 'top' : 'bottom',
        style: pinTop
          ? { top: topSafe, left, width: cw, transform: 'none' }
          : { bottom: `calc(${dockSafeBottom}px + env(safe-area-inset-bottom, 0px))`, top: 'auto', left, width: cw, transform: 'none' },
      };
    }

    // ── TABLET (640–1023px) & DESKTOP (>= 1024px): Anchored popover with directional caret ──
    const margin = device === 'tablet' ? 16 : 18;
    const bottomSafe = device === 'tablet' ? 92 : margin; // Keep clear of floating dock on tablets
    const topSafe = device === 'desktop' ? 76 : margin;
    const cw = device === 'tablet' ? Math.min(324, vp.w - margin * 2) : Math.min(358, vp.w - margin * 2);
    const ch = cardSize.h || (device === 'tablet' ? 132 : 236);

    if (!spot) {
      return {
        placement: 'center',
        style: device === 'tablet'
          ? {
              bottom: `calc(${bottomSafe}px + env(safe-area-inset-bottom, 0px))`,
              left: '50%',
              transform: 'translateX(-50%)',
              width: cw,
            }
          : {
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: cw,
            },
      };
    }

    const spotCenterX = spot.left + spot.width / 2;
    const spotCenterY = spot.top + spot.height / 2;
    const centeredLeft = clamp(spotCenterX - cw / 2, margin, vp.w - cw - margin);
    const centeredTop = clamp(spotCenterY - ch / 2, topSafe, vp.h - ch - bottomSafe);

    const spaceBelow = vp.h - bottomSafe - (spot.top + spot.height);
    const spaceAbove = spot.top - margin;
    const spaceRight = vp.w - margin - (spot.left + spot.width);
    const spaceLeft = spot.left - margin;

    // 1. Prefer cleanly below
    if (spaceBelow >= ch + gap) {
      return {
        placement: 'bottom',
        style: { top: spot.top + spot.height + gap, left: centeredLeft, width: cw, transform: 'none' },
        arrowStyle: { left: clamp(spotCenterX - centeredLeft - arrowHalf, 22, cw - 36) },
      };
    }
    // 2. Or cleanly above
    if (spaceAbove >= ch + gap) {
      return {
        placement: 'top',
        style: { top: Math.max(margin, spot.top - ch - gap), left: centeredLeft, width: cw, transform: 'none' },
        arrowStyle: { left: clamp(spotCenterX - centeredLeft - arrowHalf, 22, cw - 36) },
      };
    }
    // 3. Desktop/tablet side placement when target is tall
    if (spaceRight >= cw + gap) {
      return {
        placement: 'right',
        style: { top: centeredTop, left: spot.left + spot.width + gap, width: cw, transform: 'none' },
        arrowStyle: { top: clamp(spotCenterY - centeredTop - arrowHalf, 22, ch - 36) },
      };
    }
    if (spaceLeft >= cw + gap) {
      return {
        placement: 'left',
        style: { top: centeredTop, left: spot.left - cw - gap, width: cw, transform: 'none' },
        arrowStyle: { top: clamp(spotCenterY - centeredTop - arrowHalf, 22, ch - 36) },
      };
    }

    // 4. Fallback inside viewport bottom-safe zone
    return {
      placement: 'center',
      style: {
        top: clamp(vp.h - ch - bottomSafe, margin, vp.h - ch - margin),
        left: centeredLeft,
        width: cw,
        transform: 'none',
      },
    };
  }, [device, isCompact, spot, vp, cardSize]);

  // Smooth touch swipe left (Next) / right (Back) on mobile & tablet
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (dx < -54) next();
    else if (dx > 54) prev();
  };

  if (!open) return null;

  const progressPct = ((safeIdx + 1) / activeSteps.length) * 100;

  return (
    <div
      className="gc-tour-root"
      role="dialog"
      aria-modal="true"
      aria-label={`${dialogLabel} — step ${safeIdx + 1} of ${activeSteps.length}: ${step.title}`}
    >
      {!spot ? (
        <div
          className={`gc-tour-backdrop ${isCompact ? 'gc-tour-backdrop--compact' : ''}`}
          onClick={finish}
        />
      ) : (
        <>
          <div className="fixed inset-0 bg-transparent" onClick={finish} aria-hidden="true" />
          <div
            className={`gc-tour-spot ${isCompact ? 'gc-tour-spot--compact' : ''}`}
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
        className={`gc-tour-card ${isCompact ? 'gc-tour-card--compact' : ''}`}
        style={layout.style}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/* Crisp directional pointer caret when anchored to a real element */}
        {layout.arrowStyle &&
          (layout.placement === 'bottom' ||
            layout.placement === 'top' ||
            layout.placement === 'left' ||
            layout.placement === 'right') && (
            <span
              aria-hidden="true"
              className={`gc-tour-arrow gc-tour-arrow--${layout.placement}`}
              style={layout.arrowStyle}
            />
          )}

        {isCompact ? (
          /* ── Mobile & Tablet: ultra-compact floating coachmark so the app stays visible behind it ── */
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-6 h-6 rounded-[8px] grid place-items-center shrink-0"
                  style={{
                    background: tone.bg,
                    color: tone.fg,
                  }}
                >
                  <Icon name={step.icon} size={13} />
                </span>
                <h3
                  className="text-[14.5px] font-semibold tracking-[-0.01em] leading-tight truncate"
                  style={{ color: 'var(--gc-text)' }}
                >
                  {step.title}
                </h3>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--gc-text-3)' }}>
                  {safeIdx + 1}/{activeSteps.length}
                </span>
                <button
                  type="button"
                  onClick={finish}
                  aria-label={`Close ${dialogLabel}`}
                  className="w-7 h-7 rounded-[8px] grid place-items-center transition-colors cursor-pointer"
                  style={{ color: 'var(--gc-text-3)' }}
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            </div>

            <p
              className="text-[12.5px] leading-[1.45] mt-1.5"
              style={{ color: 'var(--gc-text-2)' }}
            >
              {displayDesc}
            </p>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1" aria-hidden="true">
                {activeSteps.map((s, i) => (
                  <span
                    key={s.id}
                    className="h-1 rounded-full transition-all duration-200"
                    style={{
                      width: i === safeIdx ? 12 : 4,
                      background: i === safeIdx ? 'var(--gc-brand)' : 'var(--gc-border-strong)',
                    }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {isFirst ? (
                  <button
                    type="button"
                    onClick={finish}
                    className="text-[12px] font-medium px-2.5 min-h-[34px] rounded-[8px] transition-colors cursor-pointer"
                    style={{ color: 'var(--gc-text-3)' }}
                  >
                    {skipLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={prev}
                    aria-label="Previous step"
                    className="text-[12px] font-semibold px-2.5 min-h-[34px] rounded-[8px] transition-colors cursor-pointer border"
                    style={{
                      background: 'var(--gc-raised)',
                      borderColor: 'var(--gc-border)',
                      color: 'var(--gc-text)',
                    }}
                  >
                    Back
                  </button>
                )}

                <button
                  type="button"
                  onClick={next}
                  className="min-h-[34px] px-3.5 rounded-[8px] text-[12.5px] font-bold transition-transform active:scale-95 cursor-pointer flex items-center gap-1 shrink-0"
                  style={{
                    background: 'var(--gc-brand)',
                    color: 'var(--gc-brand-on)',
                  }}
                >
                  <span>{isLast ? doneLabel : isFirst ? 'Start' : 'Next'}</span>
                  {!isLast && <Icon name="chevR" size={12} />}
                </button>
              </div>
            </div>
          </>
        ) : (
          /* ── Desktop (>= 1024px): Full Claude-style editorial popover (unchanged) ── */
          <>
            <div
              className="h-[2.5px] w-full rounded-full overflow-hidden mb-3"
              style={{ background: 'var(--gc-border)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-300 ease-out"
                style={{ width: `${progressPct}%`, background: 'var(--gc-brand)' }}
              />
            </div>

            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-[10px] grid place-items-center shrink-0"
                  style={{
                    background: tone.bg,
                    color: tone.fg,
                    border: '1px solid var(--gc-border)',
                  }}
                >
                  <Icon name={step.icon} size={15} />
                </span>
                <div className="min-w-0">
                  <p
                    className="text-[10.5px] font-bold uppercase tracking-[0.11em] truncate"
                    style={{ color: tone.fg }}
                  >
                    {displayPath}
                  </p>
                  <p className="text-[11px] tabular-nums" style={{ color: 'var(--gc-text-3)' }}>
                    {safeIdx + 1} / {activeSteps.length}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={finish}
                aria-label={`Close ${dialogLabel}`}
                className="w-8 h-8 rounded-[9px] grid place-items-center transition-colors shrink-0 cursor-pointer border border-transparent hover:border-[var(--gc-border)]"
                style={{ color: 'var(--gc-text-3)' }}
              >
                <Icon name="x" size={14} />
              </button>
            </div>

            <h3
              className="text-[16.5px] font-semibold tracking-[-0.012em] leading-snug"
              style={{ color: 'var(--gc-text)' }}
            >
              {step.title}
            </h3>
            <p className="text-[13.5px] leading-[1.52] mt-1.5" style={{ color: 'var(--gc-text-2)' }}>
              {displayDesc}
            </p>

            {displayTip && (
              <div
                className="mt-3 px-3 py-2 rounded-[10px] text-[12px] leading-snug flex items-start gap-2"
                style={{
                  background: 'var(--gc-sunken)',
                  border: '1px solid var(--gc-border)',
                  color: 'var(--gc-text-2)',
                }}
              >
                <Icon name="info" size={13} className="shrink-0 mt-0.5 text-[var(--gc-text-3)]" />
                <span>{displayTip}</span>
              </div>
            )}

            <div
              className="mt-4 pt-3 flex items-center justify-between gap-2"
              style={{ borderTop: '1px solid var(--gc-border)' }}
            >
              <div className="flex items-center gap-1.5 min-w-[68px]">
                {isFirst ? (
                  <button
                    type="button"
                    onClick={finish}
                    className="text-[12.5px] font-medium px-2 min-h-[36px] rounded-[9px] transition-colors cursor-pointer hover:text-[var(--gc-text)]"
                    style={{ color: 'var(--gc-text-3)' }}
                  >
                    {skipLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={prev}
                    className="text-[12.5px] font-semibold px-3 min-h-[36px] rounded-[10px] transition-colors cursor-pointer border"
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
                {activeSteps.map((s, i) => (
                  <span
                    key={s.id}
                    className="h-1.5 rounded-full transition-all duration-200"
                    style={{
                      width: i === safeIdx ? 14 : 5,
                      background: i === safeIdx ? 'var(--gc-brand)' : 'var(--gc-border-strong)',
                    }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={next}
                className="min-h-[36px] px-4 rounded-[10px] text-[13px] font-bold transition-transform active:scale-95 cursor-pointer flex items-center gap-1 shrink-0"
                style={{
                  background: 'var(--gc-brand)',
                  color: 'var(--gc-brand-on)',
                }}
              >
                <span>{isLast ? doneLabel : isFirst ? startLabel : 'Next'}</span>
                {!isLast && <Icon name="chevR" size={13} />}
              </button>
            </div>
          </>
        )}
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
    desc: 'Har local cricket match live broadcast ki tarah chalega. Yeh chhota guide batayega kaha se kaise kya khulta hai.',
    mobileDesc: 'Live stream, score aur turfs — 30 second mein sab samajh lo.',
    tip: 'Arrow keys ya Next se aage badhein — Skip kabhi bhi kar sakte hain.',
    mobileTip: 'Card swipe karke ya Next tap karke aage badhein.',
    icon: 'sparkle',
    tone: 'brand',
  },
  {
    id: 'hero',
    title: 'Live match & instant watch',
    path: 'Home → Top Match Card',
    desc: 'Sabse upar live ya next match dikhta hai. "Watch live" dabao to multi-cam stream, ball-by-ball score, chat aur AI commentary ek saath khulegi.',
    mobileDesc: 'Watch live dabake stream, score aur AI commentary dekho.',
    tip: 'Upcoming match pe bell dabane se match start hote hi alert milta hai.',
    icon: 'video',
    tone: 'live',
    selectors: ['[data-tour="hero"]'],
    radius: 24,
    pad: 6,
  },
  {
    id: 'nav',
    title: 'Har section ek tap door',
    path: 'Top Navigation Bar',
    mobilePath: 'Bottom Frosted Bar',
    desc: 'Home pe overview, Matches me live games, Nearby me 3D globe turf map, Alerts me notifications, aur Profile me voice & theme settings milte hain.',
    mobileDesc: 'Home, Matches, Nearby (3D Globe), Alerts aur Profile yahan se kholte hain.',
    tip: 'Profile tab se dubara yeh guide kabhi bhi chala sakte ho.',
    icon: 'home',
    tone: 'brand',
    selectors: ['[data-tour="dock"]', '[data-tour="top-nav"]'],
    radius: 36,
    pad: 5,
  },
  {
    id: 'search',
    title: 'Match ya team turant dhundho',
    path: 'Top Bar → Search',
    desc: 'Team ka naam, ground ya venue likho aur seedha us match ya turf pe pahunch jao.',
    tip: 'Shortcut: Ctrl + K (ya ⌘K) kahin se bhi search khol deta hai.',
    icon: 'search',
    tone: 'slate',
    selectors: ['[data-tour="search"]'],
    radius: 20,
    pad: 6,
    desktopOnly: true,
  },
  {
    id: 'highlights',
    title: '4, 6 aur Wicket reels',
    path: 'Home → Highlights',
    desc: 'Best moments seedhe yahan reels me save hote hain. Kisi bhi clip pe tap karke play aur share karo.',
    mobileDesc: 'Best moments yahan save hote hain — tap karke play aur share karo.',
    tip: 'Organisers "Mark stream start" on karke clips auto-capture kar sakte hain.',
    mobileTip: 'Clip pe tap karke seedhe video & share khulega.',
    icon: 'trophy',
    tone: 'plum',
    selectors: ['[data-tour="highlights"]', '[data-tour="fixtures"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'turfs',
    title: 'Nearby turfs & 3D Globe',
    path: 'Home → Turfs  /  Nearby',
    mobilePath: 'Nearby Tab · 3D Globe',
    desc: 'Aas-paas ke cricket turfs ka price/hour, timings aur photos dekho. Nearby me 3D Globe pe exact route aur dark/grayscale mode milta hai.',
    mobileDesc: 'Nearby turfs ka price, timings aur 3D Globe route yahan dekho.',
    tip: 'Location allow karne se nearest turfs upar aa jaate hain.',
    icon: 'pin',
    tone: 'green',
    selectors: ['[data-tour="turfs"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'challenge',
    title: 'Apni team ka match fix karo',
    path: 'Home → Challenge a Team',
    desc: 'Local squad se khelna hai? 25 km ke andar nearby teams dhundh ke seedha match challenge bhej sakte ho.',
    mobileDesc: '25 km ke andar nearby teams ko seedha match challenge bhejo.',
    tip: 'Accepted challenges ke liye andar chat bhi mil jaati hai.',
    icon: 'bats',
    tone: 'ochre',
    selectors: ['[data-tour="challenge"]'],
    radius: 20,
    pad: 6,
  },
  {
    id: 'profile',
    title: 'AI Voice, Theme & Frost',
    path: 'Profile → Playback & Look',
    mobilePath: 'Bottom Bar → Profile',
    desc: 'Favourite AI Commentator pick karo, Daylight / Dark mode badlo, aur battery ke liye Winter Frost ON/OFF karo. Admin mode bhi yahin milta hai.',
    mobileDesc: 'AI voice, theme aur Winter Frost ON/OFF yahan se control karo.',
    tip: 'Dubara dekhne ke liye Profile → "App tour & guide" tap karo.',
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
      dialogLabel="GullyCast app tour"
    />
  );
}
