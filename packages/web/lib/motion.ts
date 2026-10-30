'use client';
import { useEffect, useState } from 'react';

/* staggered entrance helper — hide until its delay, then play once */
export function anim(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms`, animationFillMode: 'forwards' };
}

/* count "50K+" / "200+" / "4K" up from zero; non-numeric values pass through.
   `active` gates the run — pair it with useInView for scroll-triggered counts. */
export function useCountUp(text: string, dur = 900, active = true): string {
  const m = /^([0-9][0-9,.]*)\s*(.*)$/.exec(text);
  const target = m ? parseFloat(m[1].replace(/,/g, '')) : 0;
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!active || !m || target === 0) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setN(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + 260; // wait for the panel's own entrance
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / dur));
      const e = 1 - Math.pow(1 - p, 3);
      setN(target * e);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, dur, active]);

  if (!m) return text;
  const shown = m[1].includes('.')
    ? n.toFixed(2).replace(/\.?0+$/, '')
    : Math.round(n).toLocaleString();
  return shown + (m[2] ?? '');
}
