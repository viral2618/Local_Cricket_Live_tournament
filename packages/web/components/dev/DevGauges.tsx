'use client';

import React from 'react';
import { DEV_COLORS } from './DevPanel';

/**
 * Semi-circle live visitor arc gauge modeled on the primary Grafana reference panel.
 */
export function ArcVisitorGauge({
  value,
  max,
  label = 'Active Viewers',
  sublabel,
}: {
  value: number;
  max: number;
  label?: string;
  sublabel?: string;
}) {
  const safeMax = Math.max(10, max || 10);
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const r = 64;
  const cx = 90;
  const cy = 84;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - ratio);
  // Needle angle: 180deg (left) -> 0deg (right)
  const angleRad = Math.PI * (1 - ratio);
  const nx = cx + (r - 12) * Math.cos(angleRad);
  const ny = cy - (r - 12) * Math.sin(angleRad);

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 180 112" className="w-full max-w-[210px] overflow-visible">
        <defs>
          <linearGradient id="gcArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={DEV_COLORS.cyan} />
            <stop offset="55%" stopColor={DEV_COLORS.emerald} />
            <stop offset="100%" stopColor={DEV_COLORS.lime} />
          </linearGradient>
        </defs>
        {/* Background track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#151d28"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#2d3b50"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {/* Active progress arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="url(#gcArcGrad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 450ms ease-out' }}
        />
        {/* Tick marks */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const a = Math.PI * (1 - t);
          const x1 = cx + (r - 8) * Math.cos(a);
          const y1 = cy - (r - 8) * Math.sin(a);
          const x2 = cx + (r + 8) * Math.cos(a);
          const y2 = cy - (r + 8) * Math.sin(a);
          return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#19212c" strokeWidth="2" />;
        })}
        {/* Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke={DEV_COLORS.cyan}
          strokeWidth="2"
          strokeLinecap="round"
          style={{ transition: 'all 450ms ease-out' }}
        />
        <circle cx={cx} cy={cy} r="4.5" fill="#151c26" stroke={DEV_COLORS.cyan} strokeWidth="2" />
        <text x={cx - r} y={cy + 16} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
          0
        </text>
        <text x={cx + r} y={cy + 16} textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
          {safeMax}
        </text>
      </svg>
      <div className="text-center -mt-3">
        <div className="font-mono text-[28px] font-bold leading-none tabular-nums text-[#f8fafc]">
          {value.toLocaleString()}
        </div>
        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#94a3b8] mt-1">{label}</div>
        {sublabel && <div className="text-[10px] text-[#64748b] font-mono mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
}

/**
 * Analog circular speedometer dial modeled on the reference "Server load 46.43%" gauge.
 */
export function SpeedometerGauge({
  pct,
  label = 'RAM Pressure',
  detail,
}: {
  pct: number;
  label?: string;
  detail?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const cx = 90;
  const cy = 90;
  const r = 64;
  // Sweep from 135deg to 405deg (270deg span)
  const startDeg = 135;
  const sweepDeg = 270;
  const needleDeg = startDeg + (clamped / 100) * sweepDeg;
  const needleRad = (needleDeg * Math.PI) / 180;

  const arcColor =
    clamped >= 85 ? DEV_COLORS.rose : clamped >= 65 ? DEV_COLORS.amber : DEV_COLORS.cyan;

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

  const ticks = Array.from({ length: 21 }, (_, i) => i * 5);

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 180 162" className="w-full max-w-[184px]">
        {/* Outer dial bevel */}
        <circle cx={cx} cy={cy} r={r + 12} fill="#18202c" stroke="#2d3b50" strokeWidth="1.5" />
        {/* Track arc */}
        <path d={describeArc(startDeg, startDeg + sweepDeg, r)} fill="none" stroke="#2b384c" strokeWidth="8" strokeLinecap="round" />
        {/* Active arc */}
        {clamped > 0.2 && (
          <path
            d={describeArc(startDeg, startDeg + (clamped / 100) * sweepDeg, r)}
            fill="none"
            stroke={arcColor}
            strokeWidth="8"
            strokeLinecap="round"
            style={{ transition: 'all 450ms ease-out' }}
          />
        )}
        {/* Ticks & numeric labels */}
        {ticks.map((t) => {
          const deg = startDeg + (t / 100) * sweepDeg;
          const isMajor = t % 20 === 0;
          const inner = polar(isMajor ? r - 12 : r - 7, deg);
          const outer = polar(r - 3, deg);
          const labelPt = polar(r - 22, deg);
          return (
            <g key={t}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={isMajor ? '#cbd5e1' : '#51647f'}
                strokeWidth={isMajor ? 1.5 : 1}
              />
              {isMajor && (
                <text
                  x={labelPt.x}
                  y={labelPt.y + 3}
                  textAnchor="middle"
                  fill="#7b8ea8"
                  fontSize="8"
                  fontFamily="monospace"
                >
                  {t}
                </text>
              )}
            </g>
          );
        })}
        {/* Needle */}
        <line
          x1={cx}
          y1={cy}
          x2={cx + (r - 16) * Math.cos(needleRad)}
          y2={cy + (r - 16) * Math.sin(needleRad)}
          stroke="#f8fafc"
          strokeWidth="2"
          strokeLinecap="round"
          style={{ transition: 'all 450ms ease-out' }}
        />
        <circle cx={cx} cy={cy} r="5" fill={arcColor} />
        <circle cx={cx} cy={cy} r="2" fill="#0f172a" />
        {/* Digital readout */}
        <text
          x={cx}
          y={cy + 40}
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="16"
          fontWeight="700"
          fontFamily="monospace"
        >
          {clamped.toFixed(1)}%
        </text>
        <text
          x={cx}
          y={cy + 54}
          textAnchor="middle"
          fill="#7a8ba3"
          fontSize="8"
          fontFamily="monospace"
        >
          {label.toUpperCase()}
        </text>
      </svg>
      {detail && <div className="font-mono text-[10px] text-[#7a8ba3] -mt-1">{detail}</div>}
    </div>
  );
}

/**
 * Thick radial progress ring modeled on the reference "$154K" and twin bottom ring cards.
 */
export function RadialRingGauge({
  pct,
  centerValue,
  centerLabel,
  color = DEV_COLORS.cyan,
  secondaryColor = DEV_COLORS.violet,
  size = 132,
  strokeWidth = 11,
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
  const gradId = `gcRing_${centerLabel.replace(/[^a-z0-9]/gi, '')}_${Math.round(size)}`;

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
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#161f2c" strokeWidth={strokeWidth} />
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#2d3b50" strokeWidth={strokeWidth - 2} />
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
            style={{ transition: 'stroke-dashoffset 500ms ease-out' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="font-mono text-[19px] font-bold leading-none tabular-nums text-[#f8fafc]">
            {centerValue}
          </span>
          <span className="text-[9px] font-mono uppercase tracking-[0.08em] text-[#94a3b8] mt-1">
            {centerLabel}
          </span>
        </div>
      </div>
      {caption && <span className="text-[10px] font-mono text-[#64748b] text-center">{caption}</span>}
    </div>
  );
}

/**
 * Schematic dot-matrix interval health bar inspired by references #2 & #3.
 */
export function DotMatrixPulse({
  points,
}: {
  points: Array<{ label: string; requests: number; s4xx: number; s5xx: number }>;
}) {
  const recent = points.slice(-36);
  if (recent.length === 0) {
    return (
      <div className="text-[10px] font-mono text-[#64748b] py-3 text-center">
        Waiting for traffic buckets...
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-12 sm:grid-cols-18 gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(18, Math.max(8, Math.ceil(recent.length / 2)))}, minmax(0, 1fr))` }}>
        {recent.map((p, i) => {
          let bg = '#273446';
          let title = `${p.label}: idle`;
          if (p.s5xx > 0) {
            bg = DEV_COLORS.rose;
            title = `${p.label}: ${p.requests} req (${p.s5xx} 5xx)`;
          } else if (p.s4xx > 0) {
            bg = DEV_COLORS.amber;
            title = `${p.label}: ${p.requests} req (${p.s4xx} 4xx)`;
          } else if (p.requests > 0) {
            bg = p.requests > 20 ? DEV_COLORS.lime : DEV_COLORS.cyan;
            title = `${p.label}: ${p.requests} req (OK)`;
          }
          return (
            <div
              key={`${p.label}-${i}`}
              title={title}
              className="h-3.5 rounded-[2px] border border-black/25 transition-transform hover:scale-125"
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-[9px] font-mono uppercase tracking-[0.08em] text-[#7a8ba3]">
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: DEV_COLORS.lime }} />High OK</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: DEV_COLORS.cyan }} />Healthy</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: DEV_COLORS.amber }} />4xx</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: DEV_COLORS.rose }} />5xx</span>
        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-[1px] bg-[#273446]" />Idle</span>
      </div>
    </div>
  );
}
