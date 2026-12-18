'use client';

import { useEffect, useMemo, useState } from 'react';

interface Snowflake {
  id: number;
  leftPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
}

const FLAKES: Snowflake[] = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  leftPct: 6 + ((i * 9.3) % 88),
  size: 2.5 + (i % 3) * 1.1,
  durationSec: 6.5 + (i % 4) * 1.8,
  delaySec: -(i * 1.1),
  opacity: 0.35 + (i % 4) * 0.14,
}));

export default function WinterStadiumEffect({ active = true }: { active?: boolean }) {
  const [allowMotion, setAllowMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2;
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    setAllowMotion(!reduced && !lowCores && !saveData);
  }, []);

  const items = useMemo(() => FLAKES, []);

  if (!active || !allowMotion) return null;

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-10" aria-hidden="true">
      <div className="absolute inset-0 bg-gradient-to-b from-blue-900/10 via-transparent to-black/20 pointer-events-none" />
      {items.map((f) => (
        <span
          key={f.id}
          className="gc-snowflake"
          style={{
            left: `${f.leftPct}%`,
            width: `${f.size}px`,
            height: `${f.size}px`,
            opacity: f.opacity,
            animationDuration: `${f.durationSec}s`,
            animationDelay: `${f.delaySec}s`,
          }}
        />
      ))}
    </div>
  );
}
