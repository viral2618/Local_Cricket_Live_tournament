'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/* Global page-load beat: branded slate on first boot (longer) plus a
   quick one on every client-side navigation. Renders once in the root
   layout — no per-page wiring. */

let booted = false;

export default function PageLoader() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<'show' | 'out' | 'gone'>('show');
  const [hold, setHold] = useState(1150);

  useEffect(() => {
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const first = !booted;
    booted = true;

    setPhase('show');
    const ms = reduce ? 300 : first ? 1150 : 520;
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
      <span className="gc-loader__ghost" />
      <i className="gc-loader__tick gc-loader__tick--tl" />
      <i className="gc-loader__tick gc-loader__tick--tr" />
      <i className="gc-loader__tick gc-loader__tick--bl" />
      <i className="gc-loader__tick gc-loader__tick--br" />
      <div className="gc-loader__inner">
        <span className="gc-loader__word">GULLY<span className="accent">CAST</span></span>
        <span className="gc-loader__tag">your local cricket · your own broadcast</span>
        <span className="gc-loader__pitch" style={{ ['--gc-loader-hold' as string]: `${hold}ms` }}>
          <span className="gc-loader__ground"><i className="gc-loader__fill" /></span>
          <span className="gc-loader__drive">
            <span className="gc-loader__runner"><i className="gc-loader__ball" /></span>
          </span>
        </span>
      </div>
    </div>
  );
}
