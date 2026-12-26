'use client';

import React from 'react';
import { DEV_COLORS } from './DevPanel';

/* ============================================================================
   CLUSTER ARC / WATCH DIAL GAUGES (Reference Img 2 & Img 3)
   Pure obsidian bezels, radial tick rings, crisp cursor needle, segmented arcs
   ============================================================================ */

export function ArcVisitorGauge({
  value,
  max,
  label = 'Active viewers',
  sublabel,
}: {
  value: number;
  max: number;
  label?: string;
  sublabel?: string;
}) {
  const safeMax = Math.max(10, max || 10);
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const cx = 100;
  const cy = 92;
  const ticks = 32;
  const activeTicks = Math.round(ratio * ticks);
  const needleAngleDeg = -180 + ratio * 180;
  const needleRad = (needleAngleDeg * Math.PI) / 180;
  const nx = cx + Math.cos(needleRad) * 68;
  const ny = cy + Math.sin(needleRad) * 68;

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 200 116" className="w-full max-w-[205px]">
        <defs>
          <radialGradient id="gcClusterGlow" cx="50%" cy="90%" r="70%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#050507" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d={`M 22 ${cy} A 78 78 0 0 1 178 ${cy} Z`} fill="url(#gcClusterGlow)" />
        <path
          d={`M 22 ${cy} A 78 78 0 0 1 178 ${cy}`}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1.5"
        />
        {Array.from({ length: ticks + 1 }).map((_, i) => {
          const frac = i / ticks;
          const deg = -180 + frac * 180;
          const rad = (deg * Math.PI) / 180;
          const isLit = i <= activeTicks;
          const rIn = i % 4 === 0 ? 54 : 60;
          const rOut = 74;
          const x1 = cx + Math.cos(rad) * rIn;
          const y1 = cy + Math.sin(rad) * rIn;
          const x2 = cx + Math.cos(rad) * rOut;
          const y2 = cy + Math.sin(rad) * rOut;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isLit ? (frac > 0.78 ? '#34d399' : '#38bdf8') : 'rgba(255,255,255,0.1)'}
              strokeWidth={i % 4 === 0 ? 2.4 : 1.5}
              strokeLinecap="round"
            />
          );
        })}

        {/* Crisp white automotive cluster needle (Img 3) */}
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke="#f8fafc"
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <circle cx={nx} cy={ny} r={2.8} fill="#f8fafc" />

        <text x={22} y={cy + 14} textAnchor="middle" fill="#71717a" fontSize="9" fontFamily="monospace">
          0
        </text>
        <text x={178} y={cy + 14} textAnchor="middle" fill="#71717a" fontSize="9" fontFamily="monospace">
          {safeMax}
        </text>
      </svg>

      <div className="text-center -mt-3">
        <div className="font-mono text-[26px] font-semibold leading-none tabular-nums text-zinc-50">
          {value.toLocaleString('en-IN')}
        </div>
        <div className="text-[11px] text-zinc-400 mt-1">{label}</div>
        {sublabel && <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">{sublabel}</div>}
      </div>
    </div>
  );
}

export function SpeedometerGauge({
  pct,
  label = 'RAM load',
  detail,
}: {
  pct: number;
  label?: string;
  detail?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const cx = 96;
  const cy = 92;
  const r = 64;
  const ticks = 36;
  const startDeg = 145;
  const sweepDeg = 250;
  const litTicks = Math.round((clamped / 100) * ticks);

  const arcColor =
    clamped >= 85 ? '#f43f5e' : clamped >= 65 ? '#f59e0b' : '#eab308';

  const needleDeg = startDeg + (clamped / 100) * sweepDeg;
  const needleRad = (needleDeg * Math.PI) / 180;
  const nx = cx + Math.cos(needleRad) * (r + 4);
  const ny = cy + Math.sin(needleRad) * (r + 4);

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 192 152" className="w-full max-w-[184px]">
        {Array.from({ length: ticks + 1 }).map((_, i) => {
          const frac = i / ticks;
          const deg = startDeg + frac * sweepDeg;
          const rad = (deg * Math.PI) / 180;
          const rIn = r - 12;
          const rOut = r;
          const isLit = i <= litTicks;
          return (
            <line
              key={i}
              x1={cx + Math.cos(rad) * rIn}
              y1={cy + Math.sin(rad) * rIn}
              x2={cx + Math.cos(rad) * rOut}
              y2={cy + Math.sin(rad) * rOut}
              stroke={isLit ? arcColor : 'rgba(255,255,255,0.1)'}
              strokeWidth={i % 3 === 0 ? 2.4 : 1.5}
              strokeLinecap="round"
            />
          );
        })}

        {/* Inner subtle dial ring */}
        <circle cx={cx} cy={cy} r={42} fill="#07080b" stroke="rgba(255,255,255,0.08)" strokeWidth={1} />

        {/* Needle marker on outer arc */}
        <line
          x1={cx + Math.cos(needleRad) * 44}
          y1={cy + Math.sin(needleRad) * 44}
          x2={nx}
          y2={ny}
          stroke="#ffffff"
          strokeWidth={2}
          strokeLinecap="round"
        />

        <text
          x={cx}
          y={cy + 4}
          textAnchor="middle"
          fill="#f4f4f5"
          fontSize="22"
          fontWeight="600"
          fontFamily="monospace"
        >
          {clamped.toFixed(0)}%
        </text>
        <text x={cx} y={cy + 20} textAnchor="middle" fill="#a1a1aa" fontSize="9.5">
          {label}
        </text>
      </svg>
      {detail && <div className="font-mono text-[10px] text-zinc-400 -mt-2 tabular-nums">{detail}</div>}
    </div>
  );
}

export function RadialRingGauge({
  pct,
  centerValue,
  centerLabel,
  color = DEV_COLORS.lime,
  secondaryColor = DEV_COLORS.cyan,
  size = 112,
  strokeWidth = 8,
  caption,
}: {
  pct: number;
  centerValue: string;
  centerLabel: string;
  color?: string;
  secondaryColor?: string;
  size?: number;
  strokeWidth?: number;
  caption?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const r = (size - strokeWidth * 2) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - clamped / 100);
  const gradId = `gcWatchRing_${centerLabel.replace(/[^a-z0-9]/gi, '')}_${Math.round(size)}`;

  return (
    <div className="flex flex-col items-center justify-center gap-1.5">
      <div className="relative rounded-full bg-[#050507] p-1 border border-white/[0.06]" style={{ width: size + 8, height: size + 8 }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} />
              <stop offset="100%" stopColor={secondaryColor} />
            </linearGradient>
          </defs>
          {/* Outer subtle radial ticks (Img 2 watch dial) */}
          {Array.from({ length: 24 }).map((_, i) => {
            const ang = (i / 24) * Math.PI * 2;
            const tr1 = r - strokeWidth * 0.85;
            const tr2 = r - strokeWidth * 0.55;
            return (
              <line
                key={i}
                x1={cx + Math.cos(ang) * tr1}
                y1={cy + Math.sin(ang) * tr1}
                x2={cx + Math.cos(ang) * tr2}
                y2={cy + Math.sin(ang) * tr2}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth={1}
              />
            );
          })}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={strokeWidth} />
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="font-mono text-[15px] font-semibold leading-none tabular-nums text-zinc-50">
            {centerValue}
          </span>
          <span className="text-[9px] text-zinc-400 mt-1 truncate max-w-[72px]">{centerLabel}</span>
        </div>
      </div>
      {caption && <span className="font-mono text-[10px] text-zinc-500 text-center tabular-nums truncate max-w-full">{caption}</span>}
    </div>
  );
}

/* Segmented Watch Dial Trio Cluster (Reference Img 2) */
export function WatchDialCluster({
  apiOkPct,
  apiReqCount,
  ramPct,
  ramDetail,
  matchPct,
  matchValue,
  matchCaption,
  thirdTitle = 'Matches',
  thirdSub = 'Live/Tot',
  thirdCenterLabel = 'Rooms',
}: {
  apiOkPct: number;
  apiReqCount: number;
  ramPct: number;
  ramDetail: string;
  matchPct: number;
  matchValue: string;
  matchCaption: string;
  thirdTitle?: string;
  thirdSub?: string;
  thirdCenterLabel?: string;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
      <div className="flex flex-col items-center justify-between rounded-xl border border-white/[0.06] bg-[#050507] p-3 min-w-0">
        <div className="w-full flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-400 mb-2">
          <span className="text-lime-400 truncate">API OK</span>
          <span className="shrink-0">2xx/3xx</span>
        </div>
        <RadialRingGauge
          pct={apiOkPct}
          centerValue={`${apiOkPct}%`}
          centerLabel={`${apiReqCount} req`}
          color="#a3e635"
          secondaryColor="#2dd4bf"
          size={92}
          strokeWidth={7.5}
          caption={`${apiReqCount} total`}
        />
      </div>

      <div className="flex flex-col items-center justify-between rounded-xl border border-white/[0.06] bg-[#050507] p-3 min-w-0">
        <div className="w-full flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-400 mb-2">
          <span className="text-rose-400 truncate">Memory</span>
          <span className="shrink-0">RAM</span>
        </div>
        <RadialRingGauge
          pct={ramPct}
          centerValue={`${Math.round(ramPct)}%`}
          centerLabel="Used"
          color={ramPct >= 85 ? '#f43f5e' : '#f59e0b'}
          secondaryColor="#fb7185"
          size={92}
          strokeWidth={7.5}
          caption={ramDetail}
        />
      </div>

      <div className="flex flex-col items-center justify-between rounded-xl border border-white/[0.06] bg-[#050507] p-3 min-w-0">
        <div className="w-full flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-400 mb-2">
          <span className="text-sky-400 truncate">{thirdTitle}</span>
          <span className="shrink-0">{thirdSub}</span>
        </div>
        <RadialRingGauge
          pct={matchPct}
          centerValue={matchValue}
          centerLabel={thirdCenterLabel}
          color="#38bdf8"
          secondaryColor="#8b5cf6"
          size={92}
          strokeWidth={7.5}
          caption={matchCaption}
        />
      </div>
    </div>
  );
}

/* Segmented Utilization Bar (Reference Img 3) */
export function SegmentedClusterBar({
  label,
  valueText,
  badgeNumber,
  pct,
  tone = 'emerald',
  modeTag,
}: {
  label: string;
  valueText: string;
  badgeNumber?: string | number;
  pct: number;
  tone?: 'emerald' | 'amber' | 'rose' | 'cobalt';
  modeTag?: string;
}) {
  const segments = 20;
  const safePct = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const lit = Math.round((safePct / 100) * segments);
  const fill =
    tone === 'rose'
      ? '#f43f5e'
      : tone === 'amber'
        ? '#f59e0b'
        : tone === 'cobalt'
          ? '#3b82f6'
          : '#22c55e';

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#06070a] px-3 py-2.5 flex items-center justify-between gap-3">
      {badgeNumber !== undefined && (
        <div className="h-7 w-7 rounded-full border-2 border-rose-500/80 bg-[#0b0c10] flex items-center justify-center font-mono text-[10px] font-bold text-zinc-100 shrink-0 tabular-nums">
          {badgeNumber}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="text-zinc-400 truncate">{label}</span>
          <span className="font-mono font-semibold text-zinc-100 tabular-nums shrink-0">{valueText}</span>
        </div>
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}>
          {Array.from({ length: segments }).map((_, i) => (
            <span
              key={i}
              className="h-1.5 rounded-[1px]"
              style={{
                backgroundColor: i < lit ? fill : 'rgba(255,255,255,0.1)',
              }}
            />
          ))}
        </div>
      </div>
      {modeTag && (
        <div className="h-7 px-2 rounded-full border border-white/[0.14] bg-[#0c0d12] flex items-center justify-center font-mono text-[10px] font-semibold text-zinc-300 shrink-0">
          {modeTag}
        </div>
      )}
    </div>
  );
}

export function DotMatrixPulse({
  points,
}: {
  points: Array<{ label: string; requests: number; s4xx: number; s5xx: number }>;
}) {
  const recent = points.slice(-36);
  if (recent.length === 0) {
    return (
      <div className="text-[11px] text-zinc-500 py-3 text-center">
        Waiting for traffic buckets...
      </div>
    );
  }
  const cols = Math.min(18, Math.max(9, Math.ceil(recent.length / 2)));
  return (
    <div className="space-y-2.5">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {recent.map((p, i) => {
          let bg = 'rgba(255,255,255,0.07)';
          let title = `${p.label}: idle`;
          if (p.s5xx > 0) {
            bg = DEV_COLORS.crimson;
            title = `${p.label}: ${p.requests} req (${p.s5xx} 5xx)`;
          } else if (p.s4xx > 0) {
            bg = DEV_COLORS.amber;
            title = `${p.label}: ${p.requests} req (${p.s4xx} 4xx)`;
          } else if (p.requests > 0) {
            bg = p.requests > 20 ? DEV_COLORS.emerald : DEV_COLORS.cobalt;
            title = `${p.label}: ${p.requests} req (OK)`;
          }
          return (
            <div
              key={`${p.label}-${i}`}
              title={title}
              className="h-3 rounded-[2px] transition-transform duration-150 hover:scale-110"
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-zinc-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-emerald-500" />High traffic</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-blue-500" />Healthy</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-amber-500" />4xx</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-red-600" />5xx</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-white/[0.08]" />Idle</span>
      </div>
    </div>
  );
}
