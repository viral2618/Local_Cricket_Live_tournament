'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CSSProperties } from 'react';

/* Global page-load beat, one bowl per load: a red ball is bowled down the
   pitch, bounces once, and knocks the stumps over — bails and all. First
   boot gets the scene for a breath longer; a client-side navigation gets a
   quick one. The overlay hold drives the animation cycle, so a longer wait
   still shows the ball arrive. Rendered once in the root layout. */

let booted = false;

export default function PageLoader() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<'show' | 'out' | 'gone'>('show');
  const [hold, setHold] = useState(1600);

  useEffect(() => {
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const first = !booted;
    booted = true;

    setPhase('show');
    const ms = reduce ? 300 : first ? 1600 : 1150;
    setHold(ms);
    const t1 = setTimeout(() => setPhase('out'), ms);
    const t2 = setTimeout(() => setPhase('gone'), ms + 420);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [pathname]);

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
