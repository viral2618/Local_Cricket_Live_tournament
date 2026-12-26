'use client';

import React, { useMemo, useState } from 'react';
import { DEV_COLORS, formatCompact } from './DevPanel';

/* ============================================================================
   1. BAYER-DITHERED HALFTONE SPARKLINE CARD (Reference Img 4)
   Exact pixel/halftone dithered area fill with delta arrow & crisp readout
   ============================================================================ */
export function DitherSparkCard({
  title,
  value,
  delta,
  deltaUp = true,
  sub,
  values,
  tone = 'cobalt',
}: {
  title: string;
  value: string;
  delta?: string;
  deltaUp?: boolean;
  sub?: string;
  values: number[];
  tone?: 'crimson' | 'cobalt' | 'violet' | 'emerald' | 'amber';
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const palette = {
    crimson: { top: '#ff5247', mid: '#dc2626', low: '#6b1212' },
    cobalt: { top: '#60a5fa', mid: '#2563eb', low: '#10285a' },
    violet: { top: '#a78bfa', mid: '#7c3aed', low: '#2a1458' },
    emerald: { top: '#34d399', mid: '#059669', low: '#0a3325' },
    amber: { top: '#fbbf24', mid: '#d97706', low: '#4d2807' },
  }[tone];

  const cols = 48;
  const rows = 14;
  const safeVals = values.length > 0 ? values : [0, 0, 0, 0];

  // Resample input values smoothly across `cols` horizontal pixels
  const sampled = useMemo(() => {
    const out: number[] = [];
    for (let c = 0; c < cols; c++) {
      const pos = (c / Math.max(1, cols - 1)) * Math.max(0, safeVals.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(safeVals.length - 1, Math.ceil(pos));
      const frac = pos - lo;
      const v = (Number(safeVals[lo] || 0) * (1 - frac)) + (Number(safeVals[hi] || 0) * frac);
      out.push(v);
    }
    return out;
  }, [safeVals]);

  const maxV = Math.max(1, ...sampled);

  // Classic 4x4 Bayer ordered dither threshold matrix (0..15)
  const bayer4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  const dots = useMemo(() => {
    const rects: Array<{ x: number; y: number; fill: string; op: number }> = [];
    for (let c = 0; c < cols; c++) {
      const normH = sampled[c] / maxV;
      const topRow = Math.max(0, Math.min(rows - 1, Math.round((1 - normH) * (rows - 2))));
      for (let r = topRow; r < rows; r++) {
        const depth = (r - topRow) / Math.max(1, rows - topRow);
        const density = 1 - depth * 0.72;
        const threshold = (bayer4[r % 4][c % 4] + 0.5) / 16;
        const isRidge = r === topRow;
        const isSpark = (c * 17 + r * 31) % 53 === 0 && depth > 0.25 && depth < 0.75;
        if (isRidge || density >= threshold) {
          let fill = palette.mid;
          if (isRidge) fill = palette.top;
          else if (isSpark) fill = '#ffffff';
          else if (depth > 0.55) fill = palette.low;
          rects.push({
            x: c * 5,
            y: r * 4,
            fill,
            op: isRidge ? 1 : isSpark ? 0.85 : Math.max(0.32, 1 - depth * 0.55),
          });
        }
      }
    }
    return rects;
  }, [sampled, maxV, palette]);

  return (
    <div
      className="rounded-xl border border-white/[0.08] bg-[#0b0c10] px-4 pt-3.5 pb-3 flex flex-col justify-between min-w-0 transition-colors hover:border-white/[0.15]"
      onMouseLeave={() => setHoverIdx(null)}
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span className="truncate">{title}</span>
          {hoverIdx !== null && (
            <span className="font-mono text-[10px] text-zinc-300 tabular-nums shrink-0">
              {Math.round(sampled[hoverIdx] * 10) / 10}
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-2.5 mt-1">
          <span className="font-mono text-[26px] font-semibold tracking-tight leading-none tabular-nums text-zinc-50">
            {value}
          </span>
          {delta && (
            <span className={`font-mono text-[11px] font-medium tabular-nums inline-flex items-center gap-0.5 ${deltaUp ? 'text-emerald-400' : 'text-rose-400'}`}>
              <span aria-hidden="true">{deltaUp ? '▲' : '▼'}</span>
              {delta}
            </span>
          )}
        </div>
        {sub && <div className="font-mono text-[10px] text-zinc-500 mt-1 truncate">{sub}</div>}
      </div>

      <div className="mt-3 relative h-[56px] w-full">
        <svg
          viewBox={`0 0 ${cols * 5} ${rows * 4}`}
          preserveAspectRatio="none"
          className="w-full h-full block"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            setHoverIdx(Math.min(cols - 1, Math.floor(ratio * cols)));
          }}
        >
          {dots.map((d, idx) => (
            <rect
              key={idx}
              x={d.x}
              y={d.y}
              width={3.6}
              height={2.8}
              rx={0.5}
              fill={d.fill}
              fillOpacity={d.op}
            />
          ))}
          {hoverIdx !== null && (
            <line
              x1={hoverIdx * 5 + 1.8}
              x2={hoverIdx * 5 + 1.8}
              y1={0}
              y2={rows * 4}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}
        </svg>
      </div>
    </div>
  );
}

/* ============================================================================
   2. 4-CARD BENTO KPI ROW (Reference Img 5)
   Card 1: Dual gradient split bar
   Card 2: Green equalizer capsule bars
   Card 3: Latency & Halftone Dot-Matrix Accent
   Card 4: Golden-Amber Arc Gauge
   ============================================================================ */
export function BentoKpiRow({
  totalRequests,
  okCount,
  errCount,
  successPct,
  liveViewers,
  peakViewers,
  viewerBars,
  avgLatencyMs,
  p95LatencyMs,
  ramPct,
  ramUsedMb,
  ramFreeMb,
}: {
  totalRequests: number;
  okCount: number;
  errCount: number;
  successPct: number;
  liveViewers: number;
  peakViewers: number;
  viewerBars: number[];
  avgLatencyMs: number;
  p95LatencyMs: number;
  ramPct: number;
  ramUsedMb: number;
  ramFreeMb: number;
}) {
  const safeSuccess = Math.max(0, Math.min(100, Number(successPct || 0)));
  const safeErrPct = Math.max(0, Math.round((100 - safeSuccess) * 10) / 10);

  const eqSource = viewerBars.length > 0 ? viewerBars.slice(-8) : [2, 4, 3, 6, 5, 8, 6, 7];
  const eqMax = Math.max(1, ...eqSource);

  const safeRam = Math.max(0, Math.min(100, Number(ramPct || 0)));
  const arcLen = Math.PI * 36;
  const arcOffset = arcLen * (1 - safeRam / 100);

  const latencyStatus =
    p95LatencyMs >= 1000
      ? { label: 'High Latency Spike', cls: 'text-rose-400' }
      : p95LatencyMs >= 450
        ? { label: 'Moderate Load', cls: 'text-amber-400' }
        : { label: 'Running Efficiently', cls: 'text-emerald-400' };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {/* Card 1: Total Requests & Dual-Tone Split Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 flex flex-col justify-between min-h-[124px]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] text-zinc-400">API Requests Processed</span>
          <span className="font-mono text-[15px] font-semibold tabular-nums text-zinc-100">
            {totalRequests.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="my-3 h-2.5 w-full rounded-full bg-zinc-900 overflow-hidden flex">
          <div
            className="h-full rounded-l-full"
            style={{
              width: `${Math.max(4, safeSuccess)}%`,
              background: 'linear-gradient(90deg, #d946ef 0%, #f59e0b 100%)',
            }}
          />
          {safeErrPct > 0 && (
            <div
              className="h-full bg-rose-500/80"
              style={{ width: `${Math.max(2, safeErrPct)}%` }}
            />
          )}
        </div>

        <div className="flex items-end justify-between gap-2 text-[10px]">
          <div>
            <div className="text-zinc-500">Healthy 2xx/3xx</div>
            <div className="font-mono tabular-nums mt-0.5">
              <span className="text-fuchsia-400 font-medium">({safeSuccess}%)</span>{' '}
              <span className="text-zinc-200 font-semibold">{okCount.toLocaleString('en-IN')}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-zinc-500">Errors 4xx/5xx</div>
            <div className="font-mono tabular-nums mt-0.5">
              <span className="text-zinc-200 font-semibold">{errCount.toLocaleString('en-IN')}</span>{' '}
              <span className="text-rose-400">({safeErrPct}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Live Viewers & Emerald Equalizer Bars */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 flex items-end justify-between gap-3 min-h-[124px] relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background: 'radial-gradient(80% 90% at 85% 95%, rgba(16, 185, 129, 0.2) 0%, transparent 70%)',
          }}
        />
        <div className="relative z-10 flex flex-col justify-between h-full">
          <div>
            <div className="text-[11px] text-zinc-400">Live Sockets</div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              Peak {peakViewers.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="font-mono text-[28px] font-semibold tracking-tight leading-none tabular-nums text-zinc-50 mt-4">
            {liveViewers.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="relative z-10 flex items-end gap-1.5 h-[68px] shrink-0">
          {eqSource.map((v, i) => {
            const hPct = Math.max(18, Math.round((Number(v || 0) / eqMax) * 100));
            return (
              <div
                key={i}
                className="w-1.5 rounded-full transition-all duration-300"
                style={{
                  height: `${hPct}%`,
                  background: 'linear-gradient(180deg, #34d399 0%, #059669 100%)',
                  opacity: 0.55 + (i / eqSource.length) * 0.45,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Card 3: Latency Efficiency + Right Halftone Dot Matrix */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 flex items-center justify-between gap-3 min-h-[124px] relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            background: 'radial-gradient(75% 85% at 92% 55%, rgba(16, 185, 129, 0.22) 0%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col justify-between h-full min-w-0 flex-1">
          <div>
            <div className="text-[11px] text-zinc-400">API Response Speed</div>
            <div className={`text-[11px] font-medium mt-0.5 ${latencyStatus.cls}`}>
              {latencyStatus.label}
            </div>
          </div>
          <div className="flex items-end gap-5 mt-3">
            <div>
              <div className="font-mono text-[22px] font-semibold leading-none tabular-nums text-zinc-50">
                {avgLatencyMs}ms
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">Average</div>
            </div>
            <div>
              <div className="font-mono text-[14px] font-semibold leading-none tabular-nums text-zinc-300">
                {p95LatencyMs}ms
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">p95 Tail</div>
            </div>
          </div>
        </div>

        {/* Halftone dot matrix grid fading from right */}
        <div className="relative z-10 grid grid-cols-6 gap-1.5 shrink-0" aria-hidden="true">
          {Array.from({ length: 42 }).map((_, idx) => {
            const col = idx % 6;
            const row = Math.floor(idx / 6);
            const active = (col * 3 + row * 5) % 4 !== 0 || col >= 3;
            const op = ((col + 1) / 6) * (active ? 0.9 : 0.22);
            return (
              <span
                key={idx}
                className="h-1.5 w-1.5 rounded-[1px]"
                style={{
                  backgroundColor: col >= 4 && row % 2 === 0 ? '#6ee7b7' : '#10b981',
                  opacity: op,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Card 4: Server RAM Golden-Amber Semi-Arc Gauge */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 flex flex-col justify-between min-h-[124px] relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            background: 'radial-gradient(65% 75% at 50% 85%, rgba(245, 158, 11, 0.2) 0%, transparent 72%)',
          }}
        />
        <div className="relative z-10 text-[11px] text-zinc-400">Server Memory Pressure</div>

        <div className="relative z-10 flex items-end justify-between gap-2 mt-2">
          <div>
            <div className="text-[10px] text-zinc-500">Used</div>
            <div className="font-mono text-[12px] font-semibold tabular-nums text-zinc-200">
              {ramUsedMb}M
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            <svg viewBox="0 0 92 52" className="w-[88px] h-[48px] overflow-visible">
              <path
                d="M 10 46 A 36 36 0 0 1 82 46"
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 10 46 A 36 36 0 0 1 82 46"
                fill="none"
                stroke={safeRam >= 85 ? '#f43f5e' : '#eab308'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={arcOffset}
              />
              <text
                x="46"
                y="45"
                textAnchor="middle"
                fill={safeRam >= 85 ? '#fb7185' : '#eab308'}
                fontSize="13"
                fontWeight="700"
                fontFamily="monospace"
              >
                {Math.round(safeRam)}%
              </text>
            </svg>
          </div>

          <div className="text-right">
            <div className="text-[10px] text-zinc-500">Free</div>
            <div className="font-mono text-[12px] font-semibold tabular-nums text-zinc-200">
              {ramFreeMb}M
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. THERMAL STACKED HISTOGRAM (Reference Img 1)
   Dense vertical stacked bars on faint vertical gridlines: Red -> Orange -> Amber -> Yellow
   ============================================================================ */
export interface MultiSeriesConfig {
  key: string;
  label: string;
  color: string;
}

export function ThermalStackedHistogram({
  data,
  series,
  visibleKeys,
  height = 240,
}: {
  data: any[];
  series: MultiSeriesConfig[];
  visibleKeys?: Record<string, boolean>;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeSeries = series.filter((s) => (visibleKeys ? visibleKeys[s.key] !== false : true));
  const points = data.length > 0 ? data : [];

  const maxStack = useMemo(() => {
    let m = 1;
    for (const pt of points) {
      const sum = activeSeries.reduce((acc, s) => acc + Math.max(0, Number(pt[s.key] || 0)), 0);
      if (sum > m) m = sum;
    }
    return m;
  }, [points, activeSeries]);

  if (points.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center font-mono text-[11px] text-zinc-500">
        No interval buckets in selected range
      </div>
    );
  }

  const w = 840;
  const padB = 22;
  const plotH = height - padB;
  const count = points.length;
  const slotW = w / Math.max(1, count);
  const barW = Math.max(3, Math.min(14, slotW * 0.62));
  const xStepLabel = Math.max(1, Math.ceil(count / 16));

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${w} ${height}`}
        className="w-full h-auto block overflow-visible"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
          setHoverIdx(Math.min(count - 1, Math.floor(ratio * count)));
        }}
      >
        {/* Crisp vertical gridlines like Img 1 */}
        {points.map((pt, i) => {
          const xCenter = i * slotW + slotW / 2;
          const showTick = i % xStepLabel === 0 || i === count - 1;
          return (
            <g key={`grid-${i}`}>
              {(i % Math.max(1, Math.floor(count / 24)) === 0) && (
                <line
                  x1={xCenter}
                  x2={xCenter}
                  y1={0}
                  y2={plotH}
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth={1}
                />
              )}
              {showTick && (
                <text
                  x={xCenter}
                  y={height - 4}
                  textAnchor="middle"
                  fill={hoverIdx === i ? '#f4f4f5' : '#71717a'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {pt.label || i + 1}
                </text>
              )}
            </g>
          );
        })}

        {/* Stacked thermal bars */}
        {points.map((pt, i) => {
          const x = i * slotW + (slotW - barW) / 2;
          let currentBottom = plotH;
          const isHover = hoverIdx === i;
          return (
            <g key={`bar-${i}`} opacity={hoverIdx !== null && !isHover ? 0.52 : 1}>
              {activeSeries.map((s) => {
                const raw = Math.max(0, Number(pt[s.key] || 0));
                if (raw <= 0) return null;
                const segH = Math.max(2, (raw / maxStack) * (plotH - 12));
                const y = Math.max(0, currentBottom - segH);
                currentBottom = y - 1;
                return (
                  <rect
                    key={s.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={segH}
                    rx={1}
                    fill={s.color}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && points[hoverIdx] && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-lg border border-white/[0.14] bg-[#0c0d12]/95 px-3 py-2 text-[11px] font-mono shadow-2xl"
          style={{
            left: `${Math.min(78, Math.max(2, (hoverIdx / Math.max(1, count - 1)) * 84))}%`,
          }}
        >
          <div className="text-zinc-400 border-b border-white/[0.08] pb-1 mb-1">
            {points[hoverIdx].label || `#${hoverIdx + 1}`}
          </div>
          {activeSeries.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className="text-zinc-50 font-semibold tabular-nums">
                {Number(points[hoverIdx][s.key] || 0).toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. CAPSULE STACKED BAR CHART (Reference Img 7 — Code Section)
   Dense vertical rounded-capsule bars: emerald->cyan gradient, dark slate, violet
   ============================================================================ */
export function CapsuleStackedChart({
  data,
  series,
  visibleKeys,
  height = 240,
}: {
  data: any[];
  series: MultiSeriesConfig[];
  visibleKeys?: Record<string, boolean>;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeSeries = series.filter((s) => (visibleKeys ? visibleKeys[s.key] !== false : true));
  const points = data.length > 0 ? data : [];

  const maxStack = useMemo(() => {
    let m = 1;
    for (const pt of points) {
      const sum = activeSeries.reduce((acc, s) => acc + Math.max(0, Number(pt[s.key] || 0)), 0);
      if (sum > m) m = sum;
    }
    return m;
  }, [points, activeSeries]);

  if (points.length === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center font-mono text-[11px] text-zinc-500">
        Waiting for telemetry buckets...
      </div>
    );
  }

  const w = 840;
  const padB = 20;
  const plotH = height - padB;
  const count = points.length;
  const slotW = w / Math.max(1, count);
  const barW = Math.max(4, Math.min(12, slotW * 0.56));
  const xStep = Math.max(1, Math.ceil(count / 12));

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${w} ${height}`}
        className="w-full h-auto block overflow-visible"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
          setHoverIdx(Math.min(count - 1, Math.floor(ratio * count)));
        }}
      >
        <defs>
          <linearGradient id="gcCapsuleBaseGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>

        {points.map((pt, i) => {
          const x = i * slotW + (slotW - barW) / 2;
          let currentBottom = plotH;
          const isHover = hoverIdx === i;
          return (
            <g key={`cap-${i}`} opacity={hoverIdx !== null && !isHover ? 0.55 : 1}>
              {activeSeries.map((s, sIdx) => {
                const raw = Math.max(0, Number(pt[s.key] || 0));
                if (raw <= 0) return null;
                const segH = Math.max(4, (raw / maxStack) * (plotH - 14));
                const y = Math.max(0, currentBottom - segH);
                currentBottom = y - 2.5;
                const fill = sIdx === 0 ? 'url(#gcCapsuleBaseGrad)' : s.color;
                return (
                  <rect
                    key={s.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={segH}
                    rx={barW / 2}
                    fill={fill}
                  />
                );
              })}
              {(i % xStep === 0 || i === count - 1) && (
                <text
                  x={x + barW / 2}
                  y={height - 3}
                  textAnchor="middle"
                  fill={isHover ? '#f4f4f5' : '#71717a'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && points[hoverIdx] && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-lg border border-white/[0.14] bg-[#0c0d12]/95 px-3 py-2 text-[11px] font-mono shadow-2xl"
          style={{
            left: `${Math.min(78, Math.max(2, (hoverIdx / Math.max(1, count - 1)) * 84))}%`,
          }}
        >
          <div className="text-zinc-400 border-b border-white/[0.08] pb-1 mb-1">
            {points[hoverIdx].label}
          </div>
          {activeSeries.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
              <span className="text-zinc-50 font-semibold tabular-nums">
                {Number(points[hoverIdx][s.key] || 0).toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5. MULTI-SERIES STACKED AREA HERO (Reference Img 5)
   Rich layered fills (amber, cyan, indigo, rose, magenta) + dark floating tooltip
   ============================================================================ */
export function MultiSeriesStackedArea({
  data,
  series,
  visibleKeys,
  height = 250,
}: {
  data: any[];
  series: MultiSeriesConfig[];
  visibleKeys: Record<string, boolean>;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeSeries = series.filter((s) => visibleKeys[s.key] !== false);
  const points = data.length > 0 ? data : [];

  const { maxY, stackedPolygons } = useMemo(() => {
    if (points.length === 0 || activeSeries.length === 0) {
      return { maxY: 1, stackedPolygons: [] as any[] };
    }
    const totals = points.map((pt) =>
      activeSeries.reduce((sum, s) => sum + Math.max(0, Number(pt[s.key] || 0)), 0),
    );
    const maxVal = Math.max(1, ...totals);

    const w = 840;
    const padL = 44;
    const padR = 12;
    const padT = 10;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = height - padT - padB;

    const xAt = (i: number) =>
      points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    const yAt = (v: number) => padT + plotH - (v / maxVal) * plotH;

    const layers: Array<{ key: string; label: string; color: string; path: string; linePath: string }> = [];
    const cumulativePrev = new Array(points.length).fill(0);

    for (const s of activeSeries) {
      const upperPts: Array<{ x: number; y: number }> = [];
      const lowerPts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < points.length; i++) {
        const val = Math.max(0, Number(points[i][s.key] || 0));
        const nextCum = cumulativePrev[i] + val;
        upperPts.push({ x: xAt(i), y: yAt(nextCum) });
        lowerPts.push({ x: xAt(i), y: yAt(cumulativePrev[i]) });
        cumulativePrev[i] = nextCum;
      }

      const linePath = upperPts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      const lowerRev = [...lowerPts]
        .reverse()
        .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      layers.push({
        key: s.key,
        label: s.label,
        color: s.color,
        path: `${linePath} ${lowerRev} Z`,
        linePath,
      });
    }

    return { maxY: maxVal, stackedPolygons: layers };
  }, [points, activeSeries, height]);

  if (points.length === 0 || activeSeries.length === 0) {
    return (
      <div className="h-[240px] flex items-center justify-center font-mono text-[11px] text-zinc-500">
        {activeSeries.length === 0 ? 'Select at least one series chip above' : 'Waiting for traffic data...'}
      </div>
    );
  }

  const w = 840;
  const padL = 44;
  const padR = 12;
  const padT = 10;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = height - padT - padB;
  const xStep = Math.max(1, Math.ceil(points.length / 10));
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        viewBox={`0 0 ${w} ${height}`}
        className="w-full h-auto block overflow-visible"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * w;
          const ratio = Math.max(0, Math.min(1, (relX - padL) / Math.max(1, plotW)));
          setHoverIdx(Math.min(points.length - 1, Math.round(ratio * (points.length - 1))));
        }}
      >
        {yTicks.map((t, i) => {
          const y = padT + plotH - t * plotH;
          const val = Math.round(maxY * t);
          return (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth={1} />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="#71717a" fontSize="9.5" fontFamily="monospace">
                {formatCompact(val)}
              </text>
            </g>
          );
        })}

        {stackedPolygons.map((layer) => (
          <g key={layer.key}>
            <path d={layer.path} fill={layer.color} fillOpacity={0.78} />
            <path d={layer.linePath} fill="none" stroke={layer.color} strokeWidth={1.6} />
          </g>
        ))}

        {points.map((pt, i) => {
          if (i % xStep !== 0 && i !== points.length - 1) return null;
          const x = points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
          return (
            <text
              key={`xlab-${i}`}
              x={x}
              y={height - 5}
              textAnchor="middle"
              fill={hoverIdx === i ? '#f4f4f5' : '#71717a'}
              fontSize="9.5"
              fontFamily="monospace"
            >
              {pt.label}
            </text>
          );
        })}

        {hoverIdx !== null && (
          <line
            x1={points.length <= 1 ? padL + plotW / 2 : padL + (hoverIdx / (points.length - 1)) * plotW}
            x2={points.length <= 1 ? padL + plotW / 2 : padL + (hoverIdx / (points.length - 1)) * plotW}
            y1={padT}
            y2={padT + plotH}
            stroke="rgba(255,255,255,0.35)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
      </svg>

      {hoverIdx !== null && points[hoverIdx] && (
        <div
          className="pointer-events-none absolute top-3 z-20 rounded-xl border border-white/[0.14] bg-[#141311]/95 px-3.5 py-2.5 text-[11px] shadow-2xl backdrop-blur-md min-w-[164px]"
          style={{
            left: `${Math.min(72, Math.max(6, (hoverIdx / Math.max(1, points.length - 1)) * 78))}%`,
          }}
        >
          <div className="font-mono text-[10px] text-zinc-400 border-b border-white/[0.08] pb-1.5 mb-1.5">
            {points[hoverIdx].label}
          </div>
          <div className="space-y-1">
            {[...activeSeries].reverse().map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2 text-zinc-300">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.label}
                </span>
                <span className="font-mono font-semibold text-zinc-50 tabular-nums">
                  {Number(points[hoverIdx][s.key] || 0).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   6. SYMMETRIC STREAMGRAPH RIBBON (Reference Img 6 — Sales Report Ribbon)
   Centered glowing emerald/blue/indigo flow with 3 vertical milestone pill axes
   ============================================================================ */
export function StreamRibbonChart({
  points,
  primaryKey,
  secondaryKey,
  height = 190,
}: {
  points: Array<{ label: string; [key: string]: any }>;
  primaryKey: string;
  secondaryKey?: string;
  height?: number;
}) {
  const safePts = points.length >= 2 ? points : [{ label: '0', [primaryKey]: 1 }, { label: '1', [primaryKey]: 1 }];
  const w = 680;
  const cy = height / 2;
  const maxHalfH = height * 0.36;

  const vals = safePts.map((p) => {
    const a = Math.max(0.2, Number(p[primaryKey] || 0));
    const b = secondaryKey ? Math.max(0.1, Number(p[secondaryKey] || 0)) : a * 0.45;
    return { a, b, total: a + b, label: p.label };
  });
  const maxTot = Math.max(1, ...vals.map((v) => v.total));

  const buildBandPath = (scaleFactor: number) => {
    const topPts = vals.map((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * w;
      const half = Math.max(3, (v.total / maxTot) * maxHalfH * scaleFactor);
      return `${x.toFixed(1)},${(cy - half).toFixed(1)}`;
    });
    const botPts = [...vals].reverse().map((v, idx) => {
      const origIdx = vals.length - 1 - idx;
      const x = (origIdx / Math.max(1, vals.length - 1)) * w;
      const half = Math.max(3, (v.total / maxTot) * maxHalfH * scaleFactor);
      return `${x.toFixed(1)},${(cy + half).toFixed(1)}`;
    });
    return `M ${topPts.join(' L ')} L ${botPts.join(' L ')} Z`;
  };

  const markerIndices = [
    Math.floor((vals.length - 1) * 0.22),
    Math.floor((vals.length - 1) * 0.5),
    Math.floor((vals.length - 1) * 0.8),
  ];

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto block overflow-visible">
        <defs>
          <linearGradient id="gcRibbonCenter" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#00ffa3" />
          </linearGradient>
          <linearGradient id="gcRibbonMid" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
          <linearGradient id="gcRibbonOuter" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#312e81" />
            <stop offset="100%" stopColor="#4c1d95" />
          </linearGradient>
        </defs>

        <path d={buildBandPath(1.0)} fill="url(#gcRibbonOuter)" fillOpacity={0.9} />
        <path d={buildBandPath(0.68)} fill="url(#gcRibbonMid)" fillOpacity={0.92} />
        <path d={buildBandPath(0.38)} fill="url(#gcRibbonCenter)" fillOpacity={0.98} />

        {markerIndices.map((idx, mIdx) => {
          const v = vals[idx] || vals[0];
          const x = (idx / Math.max(1, vals.length - 1)) * w;
          const rawPrimary = Number(safePts[idx]?.[primaryKey] || 0);
          const rawSecondary = secondaryKey ? Number(safePts[idx]?.[secondaryKey] || 0) : Math.round(rawPrimary * 0.35);
          return (
            <g key={mIdx}>
              <line
                x1={x}
                x2={x}
                y1={24}
                y2={height - 24}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth={1.2}
              />
              <rect
                x={x - 32}
                y={4}
                width={64}
                height={20}
                rx={10}
                fill="#0b0c10"
                stroke="rgba(255,255,255,0.16)"
              />
              <text
                x={x}
                y={17.5}
                textAnchor="middle"
                fill="#f4f4f5"
                fontSize="10"
                fontWeight="600"
                fontFamily="monospace"
              >
                {formatCompact(rawPrimary)}
              </text>

              <rect
                x={x - 32}
                y={height - 24}
                width={64}
                height={20}
                rx={10}
                fill="#0b0c10"
                stroke="rgba(255,255,255,0.16)"
              />
              <text
                x={x}
                y={height - 10.5}
                textAnchor="middle"
                fill="#a1a1aa"
                fontSize="10"
                fontFamily="monospace"
              >
                {secondaryKey ? formatCompact(rawSecondary) : v.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
   7. PROPORTIONAL HORIZONTAL BUBBLES (Reference Img 7 — Community Reactions)
   Clean circular bubbles sized by % share with gradient spotlight on peak item
   ============================================================================ */
export function BubbleDistribution({
  items,
  emptyLabel = 'No distribution samples yet',
}: {
  items: Array<{ name: string; count: number }>;
  emptyLabel?: string;
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const total = items.reduce((s, x) => s + (Number(x.count) || 0), 0);

  if (total === 0) {
    return (
      <div className="py-8 text-center font-mono text-[11px] text-zinc-500">
        {emptyLabel}
      </div>
    );
  }

  let peakIdx = 0;
  items.forEach((x, idx) => {
    if ((x.count || 0) > (items[peakIdx]?.count || 0)) peakIdx = idx;
  });
  const activeIdx = selectedIdx !== null && items[selectedIdx] ? selectedIdx : peakIdx;

  return (
    <div className="flex flex-wrap items-end justify-around gap-4 py-2">
      {items.map((item, idx) => {
        const pct = Math.max(1, Math.round(((item.count || 0) / total) * 100));
        const diameter = Math.round(44 + Math.min(1, pct / 45) * 48);
        const isHighlighted = idx === activeIdx;
        return (
          <button
            key={item.name}
            type="button"
            onClick={() => setSelectedIdx(idx)}
            className="flex flex-col items-center gap-2 cursor-pointer group focus:outline-none"
          >
            <div
              className="rounded-full flex items-center justify-center font-mono font-semibold tabular-nums transition-transform duration-150 group-hover:scale-105"
              style={{
                width: diameter,
                height: diameter,
                fontSize: diameter >= 76 ? 14 : 11,
                background: isHighlighted
                  ? 'linear-gradient(135deg, #34d399 0%, #38bdf8 100%)'
                  : 'rgba(161, 161, 170, 0.24)',
                color: isHighlighted ? '#051314' : '#e4e4e7',
                border: isHighlighted ? '1px solid rgba(255,255,255,0.4)' : '1px solid rgba(255,255,255,0.08)',
              }}
            >
              {pct}%
            </div>
            <div className="text-center">
              <div className="text-[11px] font-medium capitalize text-zinc-200">{item.name}</div>
              <div className="font-mono text-[10px] text-zinc-500 tabular-nums">
                {Number(item.count || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
