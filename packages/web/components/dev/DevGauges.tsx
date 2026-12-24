'use client';

import React from 'react';
import { DEV_COLORS } from './DevPanel';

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
  const r = 62;
  const cx = 90;
  const cy = 84;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - ratio);

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 180 104" className="w-full max-w-[200px] overflow-visible">
        <defs>
          <linearGradient id="gcArcGradClean" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={DEV_COLORS.cyan} />
            <stop offset="100%" stopColor={DEV_COLORS.emerald} />
          </linearGradient>
        </defs>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#1d2635"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="url(#gcArcGradClean)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        <text x={cx - r} y={cy + 16} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
          0
        </text>
        <text x={cx + r} y={cy + 16} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
          {safeMax}
        </text>
      </svg>
      <div className="text-center -mt-4">
        <div className="font-mono text-[28px] font-semibold leading-none tabular-nums text-slate-50">
          {value.toLocaleString('en-IN')}
        </div>
        <div className="text-[11px] text-slate-400 mt-1.5">{label}</div>
        {sublabel && <div className="font-mono text-[10px] text-slate-500 mt-0.5 tabular-nums">{sublabel}</div>}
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
  const cx = 90;
  const cy = 90;
  const r = 62;
  const startDeg = 135;
  const sweepDeg = 270;

  const arcColor =
    clamped >= 85 ? DEV_COLORS.rose : clamped >= 65 ? DEV_COLORS.amber : DEV_COLORS.emerald;

  const polar = (radius: number, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };

  const describeArc = (fromDeg: number, toDeg: number, radius: number) => {
    const start = polar(radius, toDeg);
    const end = polar(radius, fromDeg);
    const largeArc = toDeg - fromDeg <= 180 ? '0' : '1';
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x} ${end.y}`;
  };

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 180 156" className="w-full max-w-[172px]">
        <path
          d={describeArc(startDeg, startDeg + sweepDeg, r)}
          fill="none"
          stroke="#1d2635"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {clamped > 0.2 && (
          <path
            d={describeArc(startDeg, startDeg + (clamped / 100) * sweepDeg, r)}
            fill="none"
            stroke={arcColor}
            strokeWidth="9"
            strokeLinecap="round"
            style={{ transition: 'stroke 200ms ease' }}
          />
        )}
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="24"
          fontWeight="600"
          fontFamily="monospace"
        >
          {clamped.toFixed(0)}%
        </text>
        <text
          x={cx}
          y={cy + 26}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="10"
        >
          {label}
        </text>
      </svg>
      {detail && <div className="font-mono text-[10px] text-slate-400 -mt-3 tabular-nums">{detail}</div>}
    </div>
  );
}

export function RadialRingGauge({
  pct,
  centerValue,
  centerLabel,
  color = DEV_COLORS.cyan,
  secondaryColor = DEV_COLORS.emerald,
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
  const gradId = `gcRingClean_${centerLabel.replace(/[^a-z0-9]/gi, '')}_${Math.round(size)}`;

  return (
    <div className="flex flex-col items-center justify-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} />
              <stop offset="100%" stopColor={secondaryColor} />
            </linearGradient>
          </defs>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1d2635" strokeWidth={strokeWidth} />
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
          <span className="font-mono text-[18px] font-semibold leading-none tabular-nums text-slate-50">
            {centerValue}
          </span>
          <span className="text-[10px] text-slate-400 mt-1">{centerLabel}</span>
        </div>
      </div>
      {caption && <span className="font-mono text-[10px] text-slate-500 text-center tabular-nums">{caption}</span>}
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
      <div className="text-[11px] text-slate-500 py-3 text-center">
        Waiting for traffic buckets...
      </div>
    );
  }
  const cols = Math.min(18, Math.max(9, Math.ceil(recent.length / 2)));
  return (
    <div className="space-y-2.5">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {recent.map((p, i) => {
          let bg = '#1b2433';
          let title = `${p.label}: idle`;
          if (p.s5xx > 0) {
            bg = DEV_COLORS.rose;
            title = `${p.label}: ${p.requests} req (${p.s5xx} 5xx)`;
          } else if (p.s4xx > 0) {
            bg = DEV_COLORS.amber;
            title = `${p.label}: ${p.requests} req (${p.s4xx} 4xx)`;
          } else if (p.requests > 0) {
            bg = p.requests > 20 ? DEV_COLORS.emerald : DEV_COLORS.cyan;
            title = `${p.label}: ${p.requests} req (OK)`;
          }
          return (
            <div
              key={`${p.label}-${i}`}
              title={title}
              className="h-3 rounded-[3px] transition-transform duration-150 hover:scale-110"
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-emerald-500" />High traffic</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-cyan-400" />Healthy</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-amber-500" />4xx</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-rose-500" />5xx</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] bg-[#1b2433]" />Idle</span>
      </div>
    </div>
  );
}
