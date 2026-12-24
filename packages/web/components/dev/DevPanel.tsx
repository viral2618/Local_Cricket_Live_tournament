'use client';

import React from 'react';

export const DEV_COLORS = {
  bg: '#0b0f17',
  panel: '#111722',
  panelRaised: '#17202e',
  border: '#202938',
  grid: '#1d2635',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  textDim: '#64748b',
  cyan: '#22d3ee',
  sky: '#38bdf8',
  lime: '#22c55e',
  emerald: '#10b981',
  amber: '#f59e0b',
  orange: '#fb923c',
  pink: '#f43f5e',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  indigo: '#6366f1',
} as const;

export type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';

export interface DevPanelProps {
  title: string;
  subtitle?: string;
  meta?: string;
  metaTone?: 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
  rightSlot?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
  // Kept optional for compatibility with any caller passing legacy badge/accent props
  badge?: string;
  badgeTone?: 'cyan' | 'lime' | 'amber' | 'pink' | 'violet' | 'slate';
  accent?: boolean;
}

const META_TONE_CLASS: Record<string, string> = {
  cyan: 'text-cyan-400',
  emerald: 'text-emerald-400',
  lime: 'text-emerald-400',
  amber: 'text-amber-400',
  rose: 'text-rose-400',
  pink: 'text-rose-400',
  violet: 'text-violet-400',
  slate: 'text-slate-400',
};

export function DevPanel({
  title,
  subtitle,
  meta,
  metaTone = 'slate',
  badge,
  badgeTone,
  rightSlot,
  className = '',
  bodyClassName = '',
  children,
}: DevPanelProps) {
  const statusLabel = meta || badge;
  const toneKey = meta ? metaTone : badgeTone || 'slate';

  return (
    <section
      className={`rounded-xl border border-[#202938] bg-[#111722] flex flex-col min-w-0 overflow-hidden ${className}`}
    >
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#1b2432] shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-slate-100 truncate">
              {title}
            </h3>
            {statusLabel && (
              <>
                <span className="text-slate-600 text-[11px]" aria-hidden="true">·</span>
                <span className={`font-mono text-[11px] font-medium whitespace-nowrap shrink-0 ${META_TONE_CLASS[toneKey] || META_TONE_CLASS.slate}`}>
                  {statusLabel}
                </span>
              </>
            )}
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </header>
      <div className={`p-4 flex-1 min-h-0 min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function GrafanaTooltip({ active, payload, label, suffix = '' }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-[#2b374a] bg-[#0d131d]/95 px-3 py-2 shadow-2xl backdrop-blur-md text-[11px]">
      {label !== undefined && (
        <div className="font-mono text-[10px] text-slate-400 border-b border-[#1e2938] pb-1 mb-1.5">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry: any, idx: number) => (
          <div key={`${entry.dataKey || entry.name}-${idx}`} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-2 text-slate-300">
              <span
                className="inline-block h-2 w-2 rounded-[2px] shrink-0"
                style={{ backgroundColor: entry.color || entry.stroke || DEV_COLORS.cyan }}
              />
              <span>{entry.name || entry.dataKey}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-50">
              {typeof entry.value === 'number' ? entry.value.toLocaleString('en-IN') : String(entry.value ?? '—')}
              {suffix}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyTelemetry({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="h-full min-h-[128px] flex flex-col items-center justify-center text-center px-4 py-7 rounded-lg border border-dashed border-[#243044] bg-[#0e141e]/60">
      <div className="text-[12px] font-medium text-slate-300">{label}</div>
      {hint && <p className="text-[11px] text-slate-500 mt-1 max-w-[320px] leading-relaxed">{hint}</p>}
    </div>
  );
}

export function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export function formatCompact(n: number): string {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString('en-IN');
}

export function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-IN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function formatDateTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
