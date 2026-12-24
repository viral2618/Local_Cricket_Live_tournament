'use client';

import React from 'react';

export const DEV_COLORS = {
  bg: '#151c26',
  panel: '#212a38',
  panelRaised: '#263142',
  border: '#303e52',
  grid: '#2b374b',
  text: '#f1f5f9',
  textMuted: '#94a3b8',
  textDim: '#64748b',
  cyan: '#22d3ee',
  sky: '#38bdf8',
  lime: '#84cc16',
  emerald: '#34d399',
  amber: '#facc15',
  orange: '#fb923c',
  pink: '#ec4899',
  rose: '#f43f5e',
  violet: '#a855f7',
  indigo: '#818cf8',
} as const;

export type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';

export interface DevPanelProps {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'cyan' | 'lime' | 'amber' | 'pink' | 'violet' | 'slate';
  accent?: boolean;
  rightSlot?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const BADGE_CLASS: Record<NonNullable<DevPanelProps['badgeTone']>, string> = {
  cyan: 'border-cyan-400/40 text-cyan-300 bg-cyan-400/10',
  lime: 'border-lime-400/40 text-lime-300 bg-lime-400/10',
  amber: 'border-amber-400/40 text-amber-300 bg-amber-400/10',
  pink: 'border-pink-400/40 text-pink-300 bg-pink-400/10',
  violet: 'border-purple-400/40 text-purple-300 bg-purple-400/10',
  slate: 'border-slate-500/40 text-slate-300 bg-slate-500/10',
};

export function DevPanel({
  title,
  subtitle,
  badge,
  badgeTone = 'slate',
  accent = false,
  rightSlot,
  className = '',
  bodyClassName = '',
  children,
}: DevPanelProps) {
  return (
    <section
      className={`relative rounded-[4px] border border-[#303e52] bg-[#212a38] flex flex-col min-w-0 overflow-hidden ${className}`}
    >
      {accent && (
        <>
          <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-cyan-400/70" />
          <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-cyan-400/70" />
          <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-pink-400/50" />
          <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-pink-400/50" />
        </>
      )}
      <header className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#2b374b] shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[12px] font-semibold tracking-wide text-[#e2e8f0] truncate">{title}</h3>
            {badge && (
              <span
                className={`inline-flex items-center px-1.5 py-[1px] rounded-[2px] border font-mono text-[9px] uppercase tracking-[0.08em] shrink-0 ${BADGE_CLASS[badgeTone]}`}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-[10px] font-mono text-[#7a8ba3] truncate mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {rightSlot}
          <span className="text-[#4c5f78] font-mono text-[11px] select-none leading-none">⋮</span>
        </div>
      </header>
      <div className={`p-3.5 flex-1 min-h-0 min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function GrafanaTooltip({ active, payload, label, suffix = '' }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-[3px] border border-[#3e506b] bg-[#141b25]/95 px-2.5 py-2 shadow-xl backdrop-blur-sm text-[11px]">
      {label !== undefined && (
        <div className="font-mono text-[10px] text-[#94a3b8] border-b border-[#263244] pb-1 mb-1.5">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry: any, idx: number) => (
          <div key={`${entry.dataKey || entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[#cbd5e1]">
              <span
                className="inline-block h-2 w-2 rounded-[1px] shrink-0"
                style={{ backgroundColor: entry.color || entry.stroke || DEV_COLORS.cyan }}
              />
              <span>{entry.name || entry.dataKey}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-[#f8fafc]">
              {typeof entry.value === 'number' ? entry.value.toLocaleString() : String(entry.value ?? '—')}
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
    <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4 py-6 border border-dashed border-[#2d3b50] rounded-[3px] bg-[#19212d]/60">
      <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#94a3b8]">{label}</div>
      {hint && <p className="text-[11px] text-[#64748b] mt-1 max-w-[300px] leading-relaxed">{hint}</p>}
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
