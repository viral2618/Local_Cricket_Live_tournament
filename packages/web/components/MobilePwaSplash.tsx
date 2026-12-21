'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { readSplashTheme, fetchPublicSplashTheme, type SplashTheme } from '@/lib/splashTheme';

type Phase = 'hidden' | 'stumps' | 'flight' | 'trophy' | 'finale' | 'exit';

const SKIP_PREFIXES = ['/auth/', '/admin'];

function shouldSkipAutoSplash(pathname: string): boolean {
  if (pathname.endsWith('/score')) return true;
  return SKIP_PREFIXES.some((p) => pathname.startsWith(p));
}

function isMobileOrTabletViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 1024px)').matches;
}

const PRELOAD_ASSETS = [
  '/splash/stumps-cut.webp',
  '/splash/ball-flight-cut.webp',
  '/splash/trophy-cut.webp',
  '/splash/globe-cut.webp',
  '/splash/seam-ball-cut.webp',
];

interface SplashScene {
  id: Exclude<Phase, 'hidden' | 'exit'>;
  lines: string[];
  /** Horizontal offset class for each stacked line — echoes editorial poster rhythm */
  align: ('left' | 'center' | 'right')[];
  metaLines: string[];
}

const SCENES: SplashScene[] = [
  {
    id: 'stumps',
    lines: ['LIVE', 'GULLY', 'CRICKET'],
    align: ['left', 'right', 'center'],
    metaLines: ['Ball-by-ball live scores', '+ Multi-cam street streams', 'Built for local grounds'],
  },
  {
    id: 'flight',
    lines: ['PLAY', 'LOCAL', 'GO LIVE'],
    align: ['right', 'left', 'center'],
    metaLines: ['Broadcast from your phone', '+ Synced live scoreboards', 'Zero studio gear needed'],
  },
  {
    id: 'trophy',
    lines: ['OWN', 'THE', 'MOMENT'],
    align: ['left', 'center', 'right'],
    metaLines: ['Auto-cut boundary reels', '+ Full post-match highlights', 'Every trophy remembered'],
  },
  {
    id: 'finale',
    lines: ['GULLY', 'CAST'],
    align: ['center', 'center'],
    metaLines: ['Your local cricket,', 'your own broadcast.', 'Tap anywhere to enter'],
  },
];

const ORDER: SplashScene['id'][] = ['stumps', 'flight', 'trophy', 'finale'];

export default function MobilePwaSplash() {
  const pathname = usePathname() || '/';
  const [phase, setPhase] = useState<Phase>('hidden');
  const [theme, setTheme] = useState<SplashTheme>('dusk');
  const [runId, setRunId] = useState(0);
  const timersRef = useRef<number[]>([]);
  const mountedOnceRef = useRef(false);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const cleanSplashQuery = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('splash')) {
        url.searchParams.delete('splash');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {}
  }, []);

  const dismiss = useCallback(() => {
    clearTimers();
    setPhase('exit');
    const t = window.setTimeout(() => {
      setPhase('hidden');
      cleanSplashQuery();
    }, 420);
    timersRef.current.push(t);
  }, [clearTimers, cleanSplashQuery]);

  const startSequence = useCallback(
    (nextTheme?: SplashTheme) => {
      clearTimers();
      if (nextTheme) setTheme(nextTheme);
      setRunId((n) => n + 1);

      // Warm GPU decode for all transparent 3D cutouts immediately
      if (typeof window !== 'undefined') {
        PRELOAD_ASSETS.forEach((src) => {
          const img = new window.Image();
          img.src = src;
        });
      }

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (reduced) {
        setPhase('finale');
        const tExit = window.setTimeout(() => setPhase('exit'), 1000);
        const tHide = window.setTimeout(() => {
          setPhase('hidden');
          cleanSplashQuery();
        }, 1350);
        timersRef.current.push(tExit, tHide);
        return;
      }

      setPhase('stumps');
      const tFlight = window.setTimeout(() => setPhase('flight'), 1000);
      const tTrophy = window.setTimeout(() => setPhase('trophy'), 1950);
      const tFinale = window.setTimeout(() => setPhase('finale'), 2850);
      const tExit = window.setTimeout(() => setPhase('exit'), 4150);
      const tHide = window.setTimeout(() => {
        setPhase('hidden');
        cleanSplashQuery();
      }, 4580);

      timersRef.current.push(tFlight, tTrophy, tFinale, tExit, tHide);
    },
    [clearTimers, cleanSplashQuery]
  );

  // Play on every fresh app open / reload (no localStorage lock blocking repeats)
  useEffect(() => {
    if (mountedOnceRef.current) return;
    mountedOnceRef.current = true;

    const initialTheme = readSplashTheme();
    setTheme(initialTheme);

    let forceSplash = false;
    try {
      forceSplash = new URLSearchParams(window.location.search).get('splash') === '1';
    } catch {}

    // Keep splash theme synced with Admin Settings in the background
    fetchPublicSplashTheme().then((remote) => {
      if (remote) setTheme(remote);
    });

    if (forceSplash || (!shouldSkipAutoSplash(pathname) && isMobileOrTabletViewport())) {
      startSequence(initialTheme);
    }

    const onThemeChange = (e: Event) => {
      const val = (e as CustomEvent<SplashTheme>).detail;
      if (val === 'dusk' || val === 'daylight') setTheme(val);
    };
    const onPreview = (e: Event) => {
      const val = (e as CustomEvent<SplashTheme>).detail;
      startSequence(val === 'daylight' || val === 'dusk' ? val : readSplashTheme());
    };

    window.addEventListener('gc-splash-theme-change', onThemeChange);
    window.addEventListener('gc-splash-preview', onPreview);
    return () => {
      clearTimers();
      window.removeEventListener('gc-splash-theme-change', onThemeChange);
      window.removeEventListener('gc-splash-preview', onPreview);
    };
  }, [pathname, startSequence, clearTimers]);

  // Lock page scroll while splash plays
  useEffect(() => {
    if (phase === 'hidden') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [phase]);

  if (phase === 'hidden') return null;

  const activeIdx =
    phase === 'stumps' ? 0 : phase === 'flight' ? 1 : phase === 'trophy' ? 2 : 3;

  const layerClass = (id: SplashScene['id']) => {
    if (phase === id) return 'is-active';
    const pIdx = phase === 'exit' ? 3 : ORDER.indexOf(phase as SplashScene['id']);
    const sIdx = ORDER.indexOf(id);
    if (phase === 'exit' && id === 'finale') return 'is-active is-zoomout';
    return sIdx < pIdx ? 'is-past' : 'is-upcoming';
  };

  return (
    <div
      key={runId}
      className={`gc-sp ${phase === 'exit' ? 'is-exit' : ''}`}
      data-splash-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label="Gullycast launch screen"
      onClick={dismiss}
    >
      {/* Atmospheric misty-sky stadium canvas + fine analog frost grain */}
      <div className="gc-sp-bg" aria-hidden="true">
        <div className={`gc-sp-sky gc-sp-sky--${activeIdx}`} />
        <div className="gc-sp-horizon" />
        <div className="gc-sp-grain" />
        <div className="gc-sp-frost-vignette" />
      </div>

      {/* Top minimal frosted rail + editorial kicker + Skip */}
      <div className="gc-sp-top">
        <div className="gc-sp-rail" aria-hidden="true">
          <span className="gc-sp-rail-fill" />
        </div>
        <button
          type="button"
          className="gc-sp-skip"
          onClick={(e) => {
            e.stopPropagation();
            dismiss();
          }}
        >
          Skip
        </button>
      </div>

      <p className="gc-sp-kicker gc-sp-ice-text">Gullycast presents:</p>

      {/* Depth-Layered Poster Stage: Giant Frosted Ice Text BEHIND floating 3D Cutouts */}
      <div className="gc-sp-stage">
        {/* BACK LAYER: Massive editorial stacked frosted-ice typography */}
        <div className="gc-sp-type-layer" aria-hidden="false">
          {SCENES.map((scene) => {
            const active = phase === scene.id || (phase === 'exit' && scene.id === 'finale');
            return (
              <div
                key={scene.id}
                className={`gc-sp-poster-stack ${layerClass(scene.id)} ${
                  scene.id === 'finale' ? 'is-finale' : ''
                }`}
                aria-hidden={!active}
              >
                {scene.lines.map((line, i) => (
                  <span
                    key={line}
                    className={`gc-sp-poster-line gc-sp-ice-text gc-sp-align-${scene.align[i]}`}
                    style={{ transitionDelay: `${i * 55}ms` }}
                  >
                    {line}
                  </span>
                ))}
              </div>
            );
          })}
        </div>

        {/* FRONT LAYER: Floating 3D Cricket Cutouts overlapping the frosted poster letters */}
        <div className="gc-sp-fg-layer">
          {/* Scene 1: Marbled Stumps + Bouncing Stitched Ball */}
          <div className={`gc-sp-act gc-sp-act--stumps ${layerClass('stumps')}`}>
            <div className="gc-sp-media">
              <div className="gc-sp-shadow gc-sp-shadow--stumps" aria-hidden="true" />
              <img
                src="/splash/stumps-cut.webp"
                alt="Marbled cricket stumps"
                className="gc-sp-obj gc-sp-obj--stumps"
                draggable={false}
                decoding="async"
              />
              <img
                src="/splash/seam-ball-cut.webp"
                alt=""
                aria-hidden="true"
                className="gc-sp-toss-ball"
                draggable={false}
                decoding="async"
              />
            </div>
          </div>

          {/* Scene 2: Aerodynamic Winged Cricket Ball */}
          <div className={`gc-sp-act gc-sp-act--flight ${layerClass('flight')}`}>
            <div className="gc-sp-media">
              <div className="gc-sp-speedline s1" aria-hidden="true" />
              <div className="gc-sp-speedline s2" aria-hidden="true" />
              <div className="gc-sp-shadow gc-sp-shadow--flight" aria-hidden="true" />
              <img
                src="/splash/ball-flight-cut.webp"
                alt="Cricket ball soaring across the pitch"
                className="gc-sp-obj gc-sp-obj--flight"
                draggable={false}
                decoding="async"
              />
            </div>
          </div>

          {/* Scene 3: Sculpted Championship Trophy */}
          <div className={`gc-sp-act gc-sp-act--trophy ${layerClass('trophy')}`}>
            <div className="gc-sp-media">
              <div className="gc-sp-shadow gc-sp-shadow--trophy" aria-hidden="true" />
              <img
                src="/splash/trophy-cut.webp"
                alt="Tournament championship trophy"
                className="gc-sp-obj gc-sp-obj--trophy"
                draggable={false}
                decoding="async"
              />
            </div>
          </div>

          {/* Scene 4: Turf Cricket Globe + True 3D Ellipse Orbiting Stitched Balls */}
          <div className={`gc-sp-act gc-sp-act--finale ${layerClass('finale')}`}>
            <div className="gc-sp-media gc-sp-media--globe">
              <div className="gc-sp-shadow gc-sp-shadow--globe" aria-hidden="true" />

              <svg
                className="gc-sp-orbit-ring gc-sp-orbit-ring--back"
                viewBox="0 0 360 150"
                aria-hidden="true"
              >
                <ellipse
                  cx="180"
                  cy="75"
                  rx="164"
                  ry="44"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeDasharray="3 6"
                />
              </svg>

              <img
                src="/splash/globe-cut.webp"
                alt="Gullycast cricket world"
                className="gc-sp-obj gc-sp-obj--globe"
                draggable={false}
                decoding="async"
              />

              <img
                src="/splash/seam-ball-cut.webp"
                alt=""
                aria-hidden="true"
                className="gc-sp-saturn-ball sb-1"
                draggable={false}
                decoding="async"
              />
              <img
                src="/splash/seam-ball-cut.webp"
                alt=""
                aria-hidden="true"
                className="gc-sp-saturn-ball sb-2"
                draggable={false}
                decoding="async"
              />

              <svg
                className="gc-sp-orbit-ring gc-sp-orbit-ring--front"
                viewBox="0 0 360 150"
                aria-hidden="true"
              >
                <path
                  d="M 16 75 A 164 44 0 0 0 344 75"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom editorial bar: frosted poster credits on left + iconic Gullycast mini pitch loader on right */}
      <div className="gc-sp-footer">
        <div className="gc-sp-meta-stack">
          {SCENES.map((scene) => {
            const active = phase === scene.id || (phase === 'exit' && scene.id === 'finale');
            return (
              <div
                key={scene.id}
                className={`gc-sp-meta ${active ? 'is-active' : ''}`}
                aria-hidden={!active}
              >
                {scene.metaLines.map((line) => (
                  <p key={line} className="gc-sp-meta-line gc-sp-ice-text">
                    {line}
                  </p>
                ))}
              </div>
            );
          })}
        </div>

        {/* Iconic miniature stumps-and-ball pitch loader echoing PageLoader.tsx */}
        <div className="gc-sp-pitch-loader" aria-hidden="true">
          <span className="gc-sp-pl-ball" />
          <span className="gc-sp-pl-stumps">
            <i />
            <i />
            <i />
            <b />
            <b />
          </span>
        </div>
      </div>
    </div>
  );
}
