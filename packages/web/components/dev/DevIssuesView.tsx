'use client';

import React, { useMemo, useState } from 'react';
import {
  BracketReadout,
  PixelSignalMatrix,
  formatDateTimeShort,
  formatUptime,
} from './DevPanel';
import { SegmentedClusterBar, WatchDialCluster } from './DevGauges';

type PriorityFilter = 'All' | 'High' | 'Medium' | 'Low';

const PRIORITY_STYLE: Record<'High' | 'Medium' | 'Low', { label: string; text: string; desc: string }> = {
  High: { label: 'High priority', text: 'text-rose-400', desc: 'Users impacted right now' },
  Medium: { label: 'Medium priority', text: 'text-amber-400', desc: 'Slow or degraded endpoint' },
  Low: { label: 'Low priority', text: 'text-cyan-400', desc: 'Review when convenient' },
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
      <div className="space-y-4 max-w-6xl mx-auto w-full">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-[92px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
          ))}
        </div>
        <div className="h-[220px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
      </div>
    );
  }

  const ramPct = Number(topHealth.ramPct ?? 0);
  const errRate = Number(health5m.errorRatePct ?? 0);
  const p95 = Number(health5m.p95Ms ?? 0);
  const cpuPct = Number(topHealth.cpuPctApprox ?? 0);

  return (
    <div className="space-y-5 max-w-6xl mx-auto w-full">
      {/* Img 1 Header Banner */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070a] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2">
          <PixelSignalMatrix activeCount={Math.max(4, Math.min(18, Math.round((100 - errRate) / 6)))} />
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-mono text-[20px] sm:text-[24px] font-bold uppercase tracking-[0.14em] text-zinc-50 leading-none">
              SYSTEM WATCH
            </h1>
            <span className="font-mono text-[11px] text-zinc-500">
              {labels.app} · <span className={labels.env === 'production' ? 'text-emerald-400' : 'text-amber-400'}>{labels.env}</span> · {labels.version}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BracketReadout label="RAM" value={`${ramPct}%`} tone={ramPct >= 85 ? 'rose' : ramPct >= 70 ? 'amber' : 'emerald'} />
          <BracketReadout label="CPU" value={`${topHealth.load1m ?? 0}`} tone={cpuPct >= 85 ? 'rose' : 'default'} />
          <BracketReadout label="SOCKETS" value={topHealth.connectedClients ?? 0} tone="emerald" />
          <BracketReadout label="UPTIME" value={formatUptime(topHealth.uptimeSec || 0)} tone="amber" />
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#0d0e13] hover:bg-white/[0.06] font-mono text-[11px] text-zinc-200 cursor-pointer transition-colors"
          >
            {showRules ? 'Hide rules' : `Rules (${rules.length})`}
          </button>
        </div>
      </div>

      {/* Real-time 6-metric server health strip + Img 2/3 Watch/Cluster telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-6 grid grid-cols-2 sm:grid-cols-3 rounded-xl border border-white/[0.08] bg-[#0b0c10] divide-x divide-y divide-white/[0.06] overflow-hidden">
          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">Server RAM</div>
            <div className={`font-mono text-[24px] font-semibold tabular-nums mt-1 ${ramPct >= 85 ? 'text-rose-400' : ramPct >= 70 ? 'text-amber-400' : 'text-zinc-50'}`}>
              {ramPct}%
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              {topHealth.ramUsedMb ?? 0}/{topHealth.ramTotalMb ?? 0} MiB
            </div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">CPU load (1m)</div>
            <div className={`font-mono text-[24px] font-semibold tabular-nums mt-1 ${cpuPct >= 85 ? 'text-rose-400' : cpuPct >= 65 ? 'text-amber-400' : 'text-zinc-50'}`}>
              {topHealth.load1m ?? 0}
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              {topHealth.cpuCount ?? 1} vCPU · RSS {topHealth.rssMb ?? 0} MB
            </div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">Live viewers</div>
            <div className="font-mono text-[24px] font-semibold tabular-nums text-emerald-400 mt-1">
              {topHealth.connectedClients ?? 0}
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              Peak {topHealth.peakClients ?? 0} sockets
            </div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">5m error rate</div>
            <div className={`font-mono text-[24px] font-semibold tabular-nums mt-1 ${errRate > 5 ? 'text-rose-400' : errRate > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {errRate}%
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              {health5m.requests ?? 0} req · {Math.max(Number(topHealth.recent5xxCount ?? 0), Number(health5m.s5xx ?? 0))} 5xx
            </div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">p95 latency</div>
            <div className={`font-mono text-[24px] font-semibold tabular-nums mt-1 ${p95 >= 800 ? 'text-rose-400' : p95 >= 400 ? 'text-amber-400' : 'text-cyan-400'}`}>
              {p95}ms
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5">
              Last 5 minutes
            </div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] text-zinc-400">Process uptime</div>
            <div className="font-mono text-[22px] font-semibold tabular-nums text-zinc-50 mt-1 truncate">
              {formatUptime(topHealth.uptimeSec || 0)}
            </div>
            <div className="font-mono text-[10px] text-zinc-500 mt-0.5 tabular-nums">
              Swap {topHealth.swapPct ?? 0}%
            </div>
          </div>
        </div>

        <div className="xl:col-span-6 rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 flex flex-col justify-between gap-3">
          <WatchDialCluster
            apiOkPct={Math.max(0, Math.round((100 - errRate) * 10) / 10)}
            apiReqCount={Number(health5m.requests ?? 0)}
            ramPct={ramPct}
            ramDetail={`${topHealth.ramUsedMb ?? 0}/${topHealth.ramTotalMb ?? 0} MiB`}
            matchPct={Math.min(100, Math.max(0, cpuPct))}
            matchValue={`${cpuPct}%`}
            matchCaption={`${topHealth.cpuCount ?? 1} vCPU`}
            thirdTitle="CPU"
            thirdSub="Load"
            thirdCenterLabel="1m util"
          />
          <SegmentedClusterBar
            label="5m Latency Budget"
            valueText={`${p95}ms / 1500ms`}
            badgeNumber={summary.total}
            pct={Math.min(100, (p95 / 1500) * 100)}
            tone={p95 >= 800 ? 'rose' : p95 >= 400 ? 'amber' : 'emerald'}
            modeTag={summary.total === 0 ? 'OK' : 'ACT'}
          />
        </div>
      </div>

      {/* Expandable Active Rules & Recent Deploys */}
      {showRules && (
        <section className="rounded-xl border border-white/[0.08] bg-[#0b0c10] p-4 space-y-4">
          <div>
            <h3 className="text-[13px] font-semibold text-zinc-100">Active monitoring rules</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Evaluated purely in memory with zero database queries.</p>
          </div>
          <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.07] overflow-hidden">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#07080b] text-[12px]"
              >
                <span className="text-zinc-200 truncate">{r.label}</span>
                <span className={`font-mono text-[11px] font-medium shrink-0 ${r.active ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {r.active ? 'Triggered' : 'Nominal'}
                </span>
              </div>
            ))}
          </div>
          {recentChanges.length > 0 && (
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="text-[12px] font-medium text-zinc-300">Recent changes</div>
              <div className="space-y-1.5">
                {recentChanges.slice(0, 4).map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="text-zinc-300 truncate">{c.title}</span>
                    <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">{formatDateTimeShort(c.ts)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Segmented Priority Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0b0c10] border border-white/[0.08] overflow-x-auto max-w-full">
          {([
            { key: 'All', count: summary.total },
            { key: 'High', count: summary.high },
            { key: 'Medium', count: summary.medium },
            { key: 'Low', count: summary.low },
          ] as Array<{ key: PriorityFilter; count: number }>).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-400/15 border border-amber-400/35 text-amber-200'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                {tab.key} <span className="font-mono text-[11px] text-zinc-500 ml-1 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[11px] text-zinc-500">Select an issue to view its timeline</span>
      </div>

      {/* Main Issues List */}
      {filteredIssues.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] px-6 py-12 text-center space-y-2">
          <div className="text-[15px] font-semibold text-zinc-100">
            {filter === 'All' ? 'All systems nominal — no active issues' : `No ${filter.toLowerCase()} priority issues`}
          </div>
          <p className="text-[12px] text-zinc-400 max-w-md mx-auto leading-relaxed">
            Rules continuously watch error rates, health checks, live score freshness, latency spikes, and server memory in real time.
          </p>
          {recentChanges[0] && (
            <div className="pt-2 font-mono text-[11px] text-zinc-500">
              Latest change: {recentChanges[0].title} · {formatDateTimeShort(recentChanges[0].ts)}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0c10] divide-y divide-white/[0.06] overflow-hidden">
          {filteredIssues.map((issue) => {
            const st = PRIORITY_STYLE[issue.priority as 'High' | 'Medium' | 'Low'] || PRIORITY_STYLE.Low;
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => setSelectedIssue(issue)}
                className="w-full text-left px-4 sm:px-5 py-4 hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`font-medium ${st.text}`}>{st.label}</span>
                      <span aria-hidden="true" className="text-zinc-700">·</span>
                      <span className="text-zinc-400">{st.desc}</span>
                      <span aria-hidden="true" className="text-zinc-700">·</span>
                      <span className="font-mono text-zinc-500 tabular-nums">Since {formatTime12(issue.sinceTs)}</span>
                    </div>
                    <h3 className="text-[14px] sm:text-[15px] font-semibold text-zinc-100 leading-snug break-words">
                      {issue.title}
                    </h3>
                    <p className="text-[12px] text-amber-300/90 leading-relaxed pt-0.5">{issue.probableCause}</p>
                    <p className="text-[12px] text-zinc-400 leading-relaxed">
                      <span className="text-zinc-200 font-medium">Next step:</span> {issue.nextStep}
                    </p>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <div className="font-mono text-[14px] font-semibold tabular-nums text-zinc-100">
                      ×{Number(issue.count || 1).toLocaleString('en-IN')}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 tabular-nums whitespace-nowrap">
                      ~{Number(issue.affectedUsersApprox || 0).toLocaleString('en-IN')} users
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Issue Timeline Modal / Sheet */}
      {selectedIssue && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedIssue(null)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-white/[0.12] bg-[#0b0c10] p-5 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className={PRIORITY_STYLE[selectedIssue.priority as 'High' | 'Medium' | 'Low']?.text || 'text-cyan-400'}>
                    {selectedIssue.priority} priority
                  </span>
                  {selectedIssue.count > 1 && (
                    <>
                      <span aria-hidden="true" className="text-zinc-700">·</span>
                      <span className="font-mono text-zinc-400 tabular-nums">
                        {selectedIssue.count.toLocaleString('en-IN')} occurrences
                      </span>
                    </>
                  )}
                </div>
                <h2 className="text-[17px] font-semibold text-zinc-50 mt-1 break-words">{selectedIssue.title}</h2>
                <div className="font-mono text-[11px] text-zinc-500 mt-1">
                  {selectedIssue.labels?.app} · {selectedIssue.labels?.env} · {selectedIssue.labels?.version}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#07080b] text-[12px] text-zinc-300 hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              <div className="text-[12px] font-medium text-zinc-300">Event timeline</div>
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[6px] before:top-2 before:bottom-2 before:w-px before:bg-white/[0.1]">
                {(selectedIssue.timeline || []).map((step: any, idx: number) => {
                  const dotColor =
                    step.stage === 'change'
                      ? 'bg-violet-400'
                      : step.stage === 'event'
                        ? 'bg-rose-400'
                        : 'bg-cyan-400';
                  return (
                    <div key={idx} className="relative">
                      <span className={`absolute -left-5 top-2 h-3 w-3 rounded-full border-2 border-[#0b0c10] ${dotColor}`} />
                      <div className="rounded-lg border border-white/[0.08] bg-[#07080b] p-3">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                          <span>{step.stage === 'change' ? 'Change' : step.stage === 'event' ? 'Trigger' : 'User impact'}</span>
                          <span className="font-mono tabular-nums">{formatDateTimeShort(step.ts)}</span>
                        </div>
                        <div className="text-[13px] font-medium text-zinc-100 mt-1">{step.title}</div>
                        <div className="font-mono text-[11px] text-zinc-400 mt-1 break-words">{step.detail}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3.5 text-[12px] text-amber-100 leading-relaxed">
              {selectedIssue.probableCause}
              <div className="text-[11px] text-amber-200/70 mt-1">
                Correlation with a recent change does not guarantee causation.
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[12px] text-zinc-300">
                <span className="text-zinc-100 font-medium">Next step:</span> {selectedIssue.nextStep}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedIssue(null);
                  onOpenLogs();
                }}
                className="px-4 py-2 rounded-lg border border-amber-400/40 bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 text-[12px] font-semibold cursor-pointer shrink-0 transition-colors"
              >
                Open live logs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
