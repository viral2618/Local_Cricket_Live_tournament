'use client';
import { useEffect, useState } from 'react';

/* A self-running demo of the live scoreboard bug. Clearly a demo — it loops
   a fixed 7-ball over so the landing page shows the product in motion
   without pretending a real match is on. */

type Ball = { label: string; cls: string; runs: number; w?: 1 };

const SEQ: Ball[] = [
  { label: '1', cls: 'run', runs: 1 },
  { label: '0', cls: '0', runs: 0 },
  { label: '4', cls: '4', runs: 4 },
  { label: '1', cls: 'run', runs: 1 },
  { label: '6', cls: '6', runs: 6 },
  { label: '0', cls: '0', runs: 0 },
  { label: 'W', cls: 'W', runs: 0, w: 1 },
];

const START = { runs: 142, wickets: 4, balls: 96 }; // 16.0, resumes ball-by-ball
const HOLD_TICKS = 8; // full score sits still before the loop restarts

export default function DemoScoreboard() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const n = tick % (SEQ.length + HOLD_TICKS);
  const visible = Math.min(n, SEQ.length);
  const shown = SEQ.slice(0, visible);

  const runs = START.runs + shown.reduce((a, b) => a + b.runs, 0);
  const wickets = START.wickets + shown.reduce((a, b) => a + (b.w ?? 0), 0);
  const balls = START.balls + visible;
  const overs = `${Math.floor(balls / 6)}.${balls % 6}`;

  return (
    <div
      className="absolute left-3 right-3 bottom-3 flex items-center gap-3 rounded-[8px] border px-3 py-2"
      style={{ background: 'rgba(4, 6, 11, 0.88)', borderColor: 'rgba(242, 246, 255, 0.16)' }}
      aria-hidden="true"
    >
      <span className="flex items-center gap-1.5 shrink-0">
        <i className="gc-live-dot" />
        <span className="text-[10px] font-bold tracking-[.14em] text-[#ff7d89]">LIVE</span>
      </span>

      <span className="gc-score text-[24px] leading-none text-[#f2f6ff]">{runs}/{wickets}</span>
      <span className="text-[11px] text-[rgba(242,246,255,.6)]">{overs} ov</span>

      <span className="grow" />

      {/* last six balls, newest pops in — only on the tick it appears */}
      <span className="flex items-center gap-1 shrink-0">
        {shown.slice(-6).map((b, i, arr) => {
          const fresh = i === arr.length - 1 && n > 0 && n <= SEQ.length;
          return (
            <i
              key={i}
              className={`gc-ball gc-ball--${b.cls} ${fresh ? 'is-new' : ''}`}
              style={fresh ? undefined : { opacity: 0.55 }}
            >
              {b.label}
            </i>
          );
        })}
      </span>
    </div>
  );
}
