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

const FROST_MOTES = [
  { x: '14%', y: '22%', s: 4, d: '0s', t: '5.6s' },
  { x: '84%', y: '18%', s: 5, d: '0.8s', t: '6.4s' },
  { x: '24%', y: '72%', s: 3, d: '1.5s', t: '5.8s' },
  { x: '78%', y: '68%', s: 4, d: '0.4s', t: '6.8s' },
  { x: '52%', y: '12%', s: 3, d: '1.1s', t: '5.2s' },
  { x: '10%', y: '48%', s: 3, d: '2.1s', t: '6.2s' },
  { x: '90%', y: '44%', s: 4, d: '1.4s', t: '5.4s' },
];

interface SplashScene {
  id: Exclude<Phase, 'hidden' | 'exit'>;
  lines: string[];
  sub?: string;
}

const SCENES: SplashScene[] = [
  {
    id: 'stumps',
    lines: ['LIVE GULLY', 'CRICKET'],
    sub: 'Every ball, live as it happens.',
  },
  {
    id: 'flight',
    lines: ['PLAY LOCAL', 'GO LIVE'],
    sub: 'Your own match broadcast.',
  },
  {
    id: 'trophy',
    lines: ['OWN THE', 'MOMENT'],
    sub: 'Reels and highlights, ready.',
  },
  {
    id: 'finale',
    lines: ['GULLYCAST'],
    sub: 'Live local cricket.',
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
        const tExit = window.setTimeout(() => setPhase('exit'), 950);
        const tHide = window.setTimeout(() => {
          setPhase('hidden');
          cleanSplashQuery();
        }, 1300);
        timersRef.current.push(tExit, tHide);
        return;
      }

      setPhase('stumps');
      const tFlight = window.setTimeout(() => setPhase('flight'), 980);
      const tTrophy = window.setTimeout(() => setPhase('trophy'), 1940);
      const tFinale = window.setTimeout(() => setPhase('finale'), 2860);
      const tExit = window.setTimeout(() => setPhase('exit'), 4180);
      const tHide = window.setTimeout(() => {
        setPhase('hidden');
        cleanSplashQuery();
      }, 4600);

      timersRef.current.push(tFlight, tTrophy, tFinale, tExit, tHide);
    },
    [clearTimers, cleanSplashQuery]
  );

  // Play on every fresh mobile/tablet open or reload (no localStorage lock)
  useEffect(() => {
    if (mountedOnceRef.current) return;
    mountedOnceRef.current = true;

    const initialTheme = readSplashTheme();
    setTheme(initialTheme);

    let forceSplash = false;
    try {
      forceSplash = new URLSearchParams(window.location.search).get('splash') === '1';
    } catch {}

    fetchPublicSplashTheme().then((remote) => {
      if (remote) setTheme(remote);
    });

    const clearBootCurtain = () => {
      try {
        delete document.documentElement.dataset.gcSplashBoot;
      } catch {}
    };

    if (forceSplash || (!shouldSkipAutoSplash(pathname) && isMobileOrTabletViewport())) {
      startSequence(initialTheme);
      // Let .gc-sp paint over the identical pre-paint curtain before removing it
      requestAnimationFrame(() => requestAnimationFrame(clearBootCurtain));
    } else {
      clearBootCurtain();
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
      {/* Pure atmospheric sky, subtle horizon glow, fine frost grain & drifting motes */}
      <div className="gc-sp-bg" aria-hidden="true">
        <div className={`gc-sp-sky gc-sp-sky--${activeIdx}`} />
        <div className="gc-sp-halo" />
        <div className="gc-sp-grain" />
        <div className="gc-sp-motes">
          {FROST_MOTES.map((m, i) => (
            <span
              key={i}
              className="gc-sp-mote"
              style={{
                left: m.x,
                top: m.y,
                width: m.s,
                height: m.s,
                animationDelay: m.d,
                animationDuration: m.t,
              }}
            />
          ))}
        </div>
        <div className="gc-sp-vignette" />
      </div>

      {/* Zero top bar, zero bottom bar — pure responsive 2-zone focus */}
      <main className="gc-sp-layout">
        {/* Visual Zone: Unobstructed 3D cricket artwork */}
        <div className="gc-sp-visual">
          {/* Scene 1: Marbled Stumps + Bouncing Stitched Ball */}
          <div className={`gc-sp-act gc-sp-act--stumps ${layerClass('stumps')}`}>
            <div className="gc-sp-media">
              <div className="gc-sp-burst" aria-hidden="true" />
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

          {/* Scene 3: Championship Trophy */}
          <div className={`gc-sp-act gc-sp-act--trophy ${layerClass('trophy')}`}>
            <div className="gc-sp-media">
              <div className="gc-sp-burst is-trophy" aria-hidden="true" />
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

          {/* Scene 4: Turf Cricket Globe + 3D Ellipse Orbiting Stitched Balls */}
          <div className={`gc-sp-act gc-sp-act--finale ${layerClass('finale')}`}>
            <div className="gc-sp-media gc-sp-media--globe">
              <div className="gc-sp-burst is-globe" aria-hidden="true" />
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

        {/* Text Zone: 100% visible, unobstructed, shimmering frosted glacier-ice headline */}
        <div className="gc-sp-copy-zone" aria-live="polite">
          {SCENES.map((scene) => {
            const active = phase === scene.id || (phase === 'exit' && scene.id === 'finale');
            return (
              <div
                key={scene.id}
                className={`gc-sp-copy-card ${layerClass(scene.id)} ${
                  scene.id === 'finale' ? 'is-finale' : ''
                }`}
                aria-hidden={!active}
              >
                <h1 className="gc-sp-title">
                  {scene.lines.map((line, i) => (
                    <span
                      key={line}
                      className="gc-sp-title-line gc-sp-ice-text"
                      style={{ transitionDelay: `${i * 70}ms` }}
                    >
                      {line}
                    </span>
                  ))}
                </h1>
                {scene.sub && <p className="gc-sp-subtitle gc-sp-ice-sub">{scene.sub}</p>}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
