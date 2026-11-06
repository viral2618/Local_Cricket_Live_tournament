'use client';
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

/* Global page-load beat, one bowl per cold boot: a red ball is bowled down
   the pitch, bounces once, and knocks the stumps over — bails and all. It
   plays once when the site itself loads; client-side navigation goes
   straight to the page, where each screen's own skeletons cover its data
   fetches. The overlay hold drives the animation cycle, so a longer wait
   still shows the ball arrive. Rendered once in the root layout. */

let booted = false;

export default function PageLoader() {
  const [phase, setPhase] = useState<'show' | 'out' | 'gone'>(booted ? 'gone' : 'show');
  const [hold, setHold] = useState(1600);

  useEffect(() => {
    if (booted) return;
    booted = true;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms = reduce ? 300 : 1600;
    setHold(ms);
    const t1 = setTimeout(() => setPhase('out'), ms);
    const t2 = setTimeout(() => setPhase('gone'), ms + 420);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  if (phase === 'gone') return null;

  return (
    <div
      aria-hidden={phase !== 'show'}
      className={`gc-loader ${phase === 'out' ? 'is-out' : ''}`}
    >
      <div
        className="gc-load"
        role="status"
        aria-live="polite"
        style={{ '--gc-load-cycle': `${hold}ms` } as CSSProperties}
      >
        <div className="gc-load__pitch" aria-hidden="true">
          <span className="gc-load__ball" />
          <span className="gc-load__stumps"><i /><i /><i /><b /><b /></span>
        </div>
        <p className="gc-load__text">Loading scores</p>
        <small className="gc-load__sub">Fetching the latest over</small>
      </div>
    </div>
  );
}
