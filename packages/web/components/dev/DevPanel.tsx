'use client';

import React from 'react';

export const DEV_COLORS = {
  bg: '#050507',
  shell: '#08080b',
  panel: '#0c0c10',
  panelRaised: '#131319',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  grid: 'rgba(255, 255, 255, 0.06)',
  text: '#f5f5f7',
  textMuted: '#a1a1aa',
  textDim: '#71717a',
  cyan: '#22d3ee',
  sky: '#38bdf8',
  lime: '#34d399',
  emerald: '#10b981',
  mint: '#2dd4bf',
  amber: '#f59e0b',
  gold: '#eab308',
  orange: '#ea580c',
  crimson: '#dc2626',
  pink: '#ec4899',
  rose: '#f43f5e',
  violet: '#8b5cf6',
  indigo: '#6366f1',
  cobalt: '#3b82f6',
} as const;

export type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';

export interface DevPanelProps {
  title: string;
  subtitle?: string;
  kicker?: string;
  meta?: string;
  metaTone?: 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
  rightSlot?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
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
  slate: 'text-zinc-400',
};

export function BracketReadout({
  label,
  value,
  swatch,
  tone = 'default',
  active = true,
  onClick,
}: {
  label: string;
  value?: string | number;
  swatch?: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose' | 'cyan';
  active?: boolean;
  onClick?: () => void;
}) {
  const valTone =
    tone === 'emerald'
      ? 'text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-400'
        : tone === 'rose'
          ? 'text-rose-400'
          : tone === 'cyan'
            ? 'text-cyan-400'
            : 'text-zinc-100';

  const content = (
    <>
      <span className="text-zinc-600 select-none font-mono">[</span>
      <span className="inline-flex items-center gap-2 min-w-0">
        {swatch && (
          <span
            className="h-2 w-2 rounded-[2px] shrink-0"
            style={{ backgroundColor: swatch, opacity: active ? 1 : 0.3 }}
          />
        )}
        <span className="text-zinc-400 truncate">{label}{value !== undefined ? ':' : ''}</span>
        {value !== undefined && (
          <span className={`font-semibold tabular-nums ${valTone}`}>{value}</span>
        )}
      </span>
      <span className="text-zinc-600 select-none font-mono">]</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-md border text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
          active
            ? 'border-white/[0.12] bg-[#0e0f14] hover:border-white/[0.22] text-zinc-200'
            : 'border-white/[0.05] bg-[#08090c] text-zinc-500 opacity-60 hover:opacity-85'
        }`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="inline-flex items-center justify-between gap-3 px-2.5 py-1 font-mono text-[11px] whitespace-nowrap">
      {content}
    </div>
  );
}

export function PixelSignalMatrix({ activeCount = 10 }: { activeCount?: number }) {
  const blocks = [1, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1];
  return (
    <div className="flex items-center gap-2 text-zinc-500 select-none" aria-hidden="true">
      <span className="font-mono text-[13px] text-zinc-400 font-semibold">[</span>
      <div className="flex items-center gap-2">
        {blocks.map((on, i) => (
          <span
            key={i}
            className="h-2 w-2 rounded-[1px]"
            style={{
              backgroundColor: on
                ? i < activeCount
                  ? 'rgba(255,255,255,0.22)'
                  : 'rgba(255,255,255,0.1)'
                : 'transparent',
            }}
          />
        ))}
      </div>
      <span className="font-mono text-[13px] text-zinc-400 font-semibold">]</span>
    </div>
  );
}

export function DevPanel({
  title,
  subtitle,
  kicker,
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
      className={`rounded-xl border border-white/[0.08] bg-[#0b0c10] flex flex-col min-w-0 overflow-hidden ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.07] shrink-0">
        <div className="min-w-0">
          {kicker && (
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-emerald-400 mb-0.5 truncate">
              {kicker}
            </div>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-100 truncate">
              {title}
            </h3>
            {statusLabel && (
              <>
                <span className="text-zinc-600 text-[11px]" aria-hidden="true">·</span>
                <span className={`font-mono text-[11px] font-medium whitespace-nowrap shrink-0 ${META_TONE_CLASS[toneKey] || META_TONE_CLASS.slate}`}>
                  {statusLabel}
                </span>
              </>
            )}
          </div>
          {subtitle && (
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{subtitle}</p>
          )}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0 flex-wrap">{rightSlot}</div>}
      </header>
      <div className={`p-4 flex-1 min-h-0 min-w-0 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function GrafanaTooltip({ active, payload, label, suffix = '' }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/[0.14] bg-[#0c0d12]/95 px-3 py-2.5 shadow-2xl backdrop-blur-md text-[11px] min-w-[148px]">
      {label !== undefined && (
        <div className="font-mono text-[10px] text-zinc-400 border-b border-white/[0.08] pb-1.5 mb-1.5">
          {String(label)}
        </div>
      )}
      <div className="space-y-1.5">
        {payload.map((entry: any, idx: number) => (
          <div key={`${entry.dataKey || entry.name}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-zinc-300">
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || entry.stroke || DEV_COLORS.cyan }}
              />
              <span className="truncate max-w-[120px]">{entry.name || entry.dataKey}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-zinc-50">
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
    <div className="h-full min-h-[128px] flex flex-col items-center justify-center text-center px-4 py-7 rounded-lg border border-dashed border-white/[0.1] bg-[#07080b]">
      <div className="text-[12px] font-medium text-zinc-300">{label}</div>
      {hint && <p className="text-[11px] text-zinc-500 mt-1 max-w-[320px] leading-relaxed">{hint}</p>}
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
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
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

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>) {
  if (!rows || rows.length === 0 || typeof window === 'undefined') return;
  const headers = Array.from(
    rows.reduce<Set<string>>((set, row) => {
      Object.keys(row || {}).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );
  const esc = (v: unknown) => {
    const str = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
