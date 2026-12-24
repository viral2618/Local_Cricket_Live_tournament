'use client';

import React, { useMemo, useState } from 'react';
import { formatDateTimeShort, formatUptime } from './DevPanel';

type PriorityFilter = 'All' | 'High' | 'Medium' | 'Low';

const PRIORITY_STYLE: Record<'High' | 'Medium' | 'Low', { border: string; badge: string; dot: string; desc: string }> = {
  High: {
    border: 'border-l-pink-500 border-[#3d2f45]',
    badge: 'bg-pink-500/15 text-pink-300 border-pink-500/40',
    dot: 'bg-pink-400',
    desc: 'Users abhi atke hain',
  },
  Medium: {
    border: 'border-l-amber-400 border-[#3c3b36]',
    badge: 'bg-amber-400/15 text-amber-300 border-amber-400/40',
    dot: 'bg-amber-300',
    desc: 'Slow ya feature issue',
  },
  Low: {
    border: 'border-l-cyan-400 border-[#2e3f55]',
    badge: 'bg-cyan-400/15 text-cyan-300 border-cyan-400/40',
    dot: 'bg-cyan-300',
    desc: 'Baad me dekh sakte ho',
  },
};

function formatTime12(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export function DevIssuesView({
  data,
  onOpenLogs,
}: {
  data: any;
  onOpenLogs: () => void;
}) {
  const [filter, setFilter] = useState<PriorityFilter>('All');
  const [showRules, setShowRules] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState<any | null>(null);

  const issues: any[] = data?.issues || [];
  const summary = data?.summary || { total: 0, high: 0, medium: 0, low: 0 };
  const labels = data?.labels || { app: 'gullycast-api', env: 'production', version: '—' };
  const topHealth = data?.topHealth || {};
  const health5m = data?.health5m || {};
  const rules: any[] = data?.rules || [];
  const recentChanges: any[] = data?.recentChanges || [];

  const filteredIssues = useMemo(() => {
    if (filter === 'All') return issues;
    return issues.filter((i) => i.priority === filter);
  }, [issues, filter]);

  if (!data) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-[104px] rounded-[4px] border border-[#2c3a4f] bg-[#1e2735] animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3 max-w-4xl mx-auto w-full">
      {/* Compact Consistent Labels Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[4px] border border-[#2d3b50] bg-[#1a222f] font-mono text-[10px]">
        <div className="flex flex-wrap items-center gap-2 text-[#94a3b8]">
          <span className="text-cyan-300">app:{labels.app}</span>
          <span className="text-[#4c5f78]">·</span>
          <span className={labels.env === 'production' ? 'text-lime-300' : 'text-amber-300'}>
            env:{labels.env}
          </span>
          <span className="text-[#4c5f78]">·</span>
          <span className="text-purple-300">ver:{labels.version}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowRules((v) => !v)}
          className="text-[#cbd5e1] hover:text-cyan-300 underline cursor-pointer shrink-0"
        >
          {showRules ? 'Hide Rules' : `Rules (${rules.length})`}
        </button>
      </div>

      {/* Tiny 4-Stat Health Strip (zero DB load) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3 py-2">
          <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#7a8ba3]">RAM Load</div>
          <div className={`font-mono text-[18px] font-bold tabular-nums mt-0.5 ${(topHealth.ramPct || 0) >= 85 ? 'text-pink-400' : 'text-cyan-300'}`}>
            {topHealth.ramPct ?? 0}%
          </div>
          <div className="font-mono text-[9px] text-[#64748b]">{topHealth.ramUsedMb ?? 0}/{topHealth.ramTotalMb ?? 0} MB</div>
        </div>
        <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3 py-2">
          <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#7a8ba3]">Live Viewers</div>
          <div className="font-mono text-[18px] font-bold tabular-nums text-lime-300 mt-0.5">
            {topHealth.connectedClients ?? 0}
          </div>
          <div className="font-mono text-[9px] text-[#64748b]">Peak: {topHealth.peakClients ?? 0}</div>
        </div>
        <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3 py-2">
          <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#7a8ba3]">5m Error Rate</div>
          <div className={`font-mono text-[18px] font-bold tabular-nums mt-0.5 ${(health5m.errorRatePct || 0) > 5 ? 'text-pink-400' : 'text-emerald-300'}`}>
            {health5m.errorRatePct ?? 0}%
          </div>
          <div className="font-mono text-[9px] text-[#64748b]">{health5m.requests ?? 0} req · p95 {health5m.p95Ms ?? 0}ms</div>
        </div>
        <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3 py-2">
          <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-[#7a8ba3]">Uptime</div>
          <div className="font-mono text-[18px] font-bold tabular-nums text-[#f8fafc] mt-0.5">
            {formatUptime(topHealth.uptimeSec || 0)}
          </div>
          <div className="font-mono text-[9px] text-[#64748b]">5xx (5m): {topHealth.recent5xxCount ?? 0}</div>
        </div>
      </div>

      {/* Expandable Active Rules Box */}
      {showRules && (
        <div className="rounded-[4px] border border-[#303e52] bg-[#1a222f] p-3 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-cyan-300">
            Active Starting Rules (0% DB Load)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[3px] border text-[11px] font-mono ${
                  r.active
                    ? 'border-pink-500/50 bg-pink-500/10 text-pink-200'
                    : 'border-[#2c3a4f] bg-[#151c26] text-[#cbd5e1]'
                }`}
              >
                <span className="truncate">{r.label}</span>
                <span className={`text-[9px] uppercase shrink-0 ${r.active ? 'text-pink-300 font-bold' : 'text-lime-400'}`}>
                  {r.active ? 'TRIGGERED' : 'OK'}
                </span>
              </div>
            ))}
          </div>
          {recentChanges.length > 0 && (
            <div className="pt-2 border-t border-[#293548]">
              <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#7a8ba3] mb-1.5">
                Recent Deploys & Changes
              </div>
              <div className="space-y-1">
                {recentChanges.slice(0, 4).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#94a3b8]">
                    <span className="truncate text-[#e2e8f0]">{c.title}</span>
                    <span className="shrink-0">{formatDateTimeShort(c.ts)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Priority Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {([
            { key: 'All', count: summary.total },
            { key: 'High', count: summary.high },
            { key: 'Medium', count: summary.medium },
            { key: 'Low', count: summary.low },
          ] as Array<{ key: PriorityFilter; count: number }>).map((chip) => {
            const active = filter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilter(chip.key)}
                className={`px-3 py-1.5 rounded-[3px] border font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? chip.key === 'High'
                      ? 'border-pink-400/70 bg-pink-500/20 text-pink-200 font-semibold'
                      : chip.key === 'Medium'
                        ? 'border-amber-400/70 bg-amber-400/20 text-amber-200 font-semibold'
                        : 'border-cyan-400/70 bg-cyan-400/15 text-cyan-200 font-semibold'
                    : 'border-[#303e52] bg-[#1a222f] text-[#94a3b8] hover:text-[#f1f5f9]'
                }`}
              >
                {chip.key} ({chip.count})
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[10px] text-[#64748b]">
          Grouped · Tap any issue for timeline
        </span>
      </div>

      {/* Main Issues List (Home Screen) */}
      {filteredIssues.length === 0 ? (
        <div className="rounded-[4px] border border-lime-500/30 bg-[#1a2528] p-6 text-center space-y-2">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-lime-400/40 bg-lime-400/10 font-mono text-lime-300 text-[16px] font-bold">
            OK
          </div>
          <h2 className="text-[16px] font-semibold text-[#f1f5f9]">
            {filter === 'All' ? 'Sab smooth chal raha hai — 0 active issues' : `No ${filter} priority issues`}
          </h2>
          <p className="text-[12px] text-[#94a3b8] max-w-md mx-auto leading-relaxed">
            Rules continuously check error rate, health checks, live score freshness (&gt;30s), latency, aur server RAM with near-0% load.
          </p>
          {recentChanges[0] && (
            <div className="pt-2 font-mono text-[10px] text-[#7a8ba3]">
              Latest change: {recentChanges[0].title} · {formatDateTimeShort(recentChanges[0].ts)}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredIssues.map((issue) => {
            const st = PRIORITY_STYLE[issue.priority as 'High' | 'Medium' | 'Low'] || PRIORITY_STYLE.Low;
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => setSelectedIssue(issue)}
                className={`w-full text-left rounded-[4px] border border-l-[4px] bg-[#212a38] hover:bg-[#263142] transition-colors p-3.5 sm:p-4 cursor-pointer ${st.border}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[2px] border font-mono text-[9px] uppercase font-semibold tracking-wider ${st.badge}`}>
                        <i className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {issue.priority}
                      </span>
                      <span className="font-mono text-[10px] text-[#7a8ba3]">{st.desc}</span>
                    </div>
                    <h3 className="text-[15px] sm:text-[16px] font-semibold text-[#f8fafc] mt-1.5 leading-snug break-words">
                      {issue.title}
                    </h3>
                  </div>
                  {issue.count > 1 && (
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-[2px] border border-[#3a4b63] bg-[#161e2a] text-cyan-300 shrink-0 tabular-nums">
                      ×{issue.count.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>

                <div className="mt-2 font-mono text-[11px] text-[#cbd5e1]">
                  {formatTime12(issue.sinceTs)} se, lagbhag{' '}
                  <span className="text-[#f8fafc] font-semibold">
                    {Number(issue.affectedUsersApprox || 0).toLocaleString('en-IN')}
                  </span>{' '}
                  users affected
                </div>

                <div className="mt-2 space-y-1 text-[12px] leading-relaxed">
                  <p className="text-amber-200/95">{issue.probableCause}</p>
                  <p className="text-[#94a3b8]">
                    <span className="text-cyan-300 font-medium">Agla step:</span> {issue.nextStep}
                  </p>
                </div>

                <div className="mt-2.5 pt-2 border-t border-[#2b374b] flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] text-[#64748b]">
                  <span className="truncate">
                    {issue.labels?.app} · {issue.labels?.env} · {issue.labels?.version}
                  </span>
                  <span className="text-cyan-300 shrink-0">Timeline dekho →</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Issue Timeline Drawer / Modal (Mobile bottom sheet + Desktop centered modal) */}
      {selectedIssue && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedIssue(null)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-t-[8px] sm:rounded-[4px] border border-[#3a4b63] bg-[#1a222f] p-4 sm:p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#2b374b] pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-1.5 py-[1px] rounded-[2px] border font-mono text-[9px] uppercase font-semibold ${
                      PRIORITY_STYLE[selectedIssue.priority as 'High' | 'Medium' | 'Low']?.badge || PRIORITY_STYLE.Low.badge
                    }`}
                  >
                    {selectedIssue.priority}
                  </span>
                  {selectedIssue.count > 1 && (
                    <span className="font-mono text-[10px] text-cyan-300">
                      Grouped ×{selectedIssue.count.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
                <h2 className="text-[17px] font-bold text-[#f8fafc] mt-1.5 break-words">{selectedIssue.title}</h2>
                <div className="font-mono text-[10px] text-[#7a8ba3] mt-1">
                  {selectedIssue.labels?.app} · {selectedIssue.labels?.env} · {selectedIssue.labels?.version}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="px-2.5 py-1 rounded-[2px] border border-[#3a4b63] bg-[#131a24] font-mono text-[11px] text-[#cbd5e1] hover:text-white cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>

            {/* Chronological Story Timeline */}
            <div className="space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#7a8ba3]">
                Issue Timeline (Kya hua & Kab)
              </div>
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[1px] before:bg-[#324259]">
                {(selectedIssue.timeline || []).map((step: any, idx: number) => {
                  const dotColor =
                    step.stage === 'change'
                      ? 'bg-purple-400'
                      : step.stage === 'event'
                        ? 'bg-pink-400'
                        : 'bg-cyan-400';
                  return (
                    <div key={idx} className="relative">
                      <span className={`absolute -left-5 top-1.5 h-3 w-3 rounded-full border-2 border-[#1a222f] ${dotColor}`} />
                      <div className="rounded-[3px] border border-[#2c3a4f] bg-[#212a38] p-2.5">
                        <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#7a8ba3]">
                          <span className="uppercase">{step.stage === 'change' ? 'Change' : step.stage === 'event' ? 'Error / Rule' : 'User Impact'}</span>
                          <span>{formatDateTimeShort(step.ts)}</span>
                        </div>
                        <div className="text-[13px] font-semibold text-[#f1f5f9] mt-1">{step.title}</div>
                        <div className="font-mono text-[11px] text-[#94a3b8] mt-1 break-words">{step.detail}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[3px] border border-amber-400/30 bg-amber-400/10 p-3 text-[12px] text-amber-100 leading-relaxed">
              {selectedIssue.probableCause}
              <div className="text-[10px] font-mono text-amber-200/75 mt-1">
                Note: Deploy/badlaav ke turant baad error aana pakka saboot nahi hota, isliye ise &ldquo;shayad&rdquo; likha gaya hai.
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[12px] text-[#cbd5e1]">
                <span className="text-cyan-300 font-semibold">Agla step:</span> {selectedIssue.nextStep}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedIssue(null);
                  onOpenLogs();
                }}
                className="px-3 py-1.5 rounded-[3px] border border-cyan-400/50 bg-cyan-400/15 hover:bg-cyan-400/25 font-mono text-[11px] text-cyan-200 cursor-pointer shrink-0"
              >
                Live Logs Kholo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
