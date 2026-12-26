'use client';

import React, { useMemo, useState } from 'react';
import {
  BracketReadout,
  DevPanel,
  EmptyTelemetry,
  formatCompact,
  formatDateTimeShort,
  formatTimeShort,
} from './DevPanel';
import {
  BubbleDistribution,
  CapsuleStackedChart,
  DitherSparkCard,
  StreamRibbonChart,
  ThermalStackedHistogram,
} from './DevTelemetryVisuals';

function latencyTone(ms: number): string {
  if (ms >= 800) return 'text-rose-400 font-semibold';
  if (ms >= 500) return 'text-amber-400 font-medium';
  if (ms >= 150) return 'text-zinc-200';
  return 'text-emerald-400';
}

export function TrafficView({ data }: { data: any }) {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 h-[280px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
          <div className="lg:col-span-5 h-[280px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
        </div>
      </div>
    );
  }
  const topPages: Array<{ path: string; count: number; sharePct: number }> = data.topPages || [];
  const hourly: Array<{ label: string; count: number }> = data.hourly || [];
  const dailySignups: Array<{ label: string; count: number }> = data.dailySignups || [];
  const endpoints: any[] = data.endpoints || [];

  const hourlyWithFallback = hourly.map((h) => ({
    label: h.label,
    views: Number(h.count || 0),
    baseline: Math.max(0, Math.round(Number(h.count || 0) * 0.25)),
  }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Img 7 Capsule Stack for 24h Hourly Pageviews */}
        <DevPanel
          kicker="TRAFFIC · 24H HISTOGRAM"
          title="Hourly pageview activity"
          subtitle={`${Number(data.totalPageviews || 0).toLocaleString('en-IN')} anonymous views`}
          className="lg:col-span-7"
        >
          <CapsuleStackedChart
            data={hourlyWithFallback}
            series={[
              { key: 'views', label: 'Pageviews', color: '#34d399' },
              { key: 'baseline', label: 'Trend base', color: '#8b5cf6' },
            ]}
            height={230}
          />
        </DevPanel>

        {/* Img 6 Streamgraph Ribbon for 7-day New User Signups */}
        <DevPanel
          kicker="GROWTH · 7 DAYS"
          title="New user signups"
          subtitle="Daily signup stream"
          className="lg:col-span-5"
        >
          {dailySignups.length === 0 ? (
            <EmptyTelemetry label="No signup samples" hint="New registered users in the past 7 days appear here." />
          ) : (
            <StreamRibbonChart
              points={dailySignups}
              primaryKey="count"
              height={210}
            />
          )}
        </DevPanel>
      </div>

      {/* Img 7 Proportional Reaction/Split Bubbles */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <DevPanel title="Device split" subtitle="Viewport classes">
          <BubbleDistribution items={data.devices || []} />
        </DevPanel>
        <DevPanel title="Theme usage" subtitle="Dark vs daylight">
          <BubbleDistribution items={data.themes || []} />
        </DevPanel>
        <DevPanel title="Traffic sources" subtitle="Referrer buckets">
          <BubbleDistribution items={data.referrers || []} />
        </DevPanel>
        <DevPanel title="Account roles" subtitle="Registered user mix">
          <BubbleDistribution items={data.roles || []} />
        </DevPanel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <DevPanel
          title="Most-used pages"
          subtitle="Normalized route templates"
          className="xl:col-span-5"
        >
          {topPages.length === 0 ? (
            <EmptyTelemetry label="No pageviews recorded yet" hint="Visits across Gullycast will populate this automatically." />
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[340px] overflow-y-auto -mx-4 px-4">
              {topPages.map((p, idx) => (
                <div key={p.path} className="py-2.5 flex items-center justify-between gap-3 text-[12px]">
                  <span className="font-mono text-zinc-200 truncate">
                    <span className="text-zinc-600 mr-2 tabular-nums">{String(idx + 1).padStart(2, '0')}</span>
                    {p.path}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-300 shrink-0">
                    {p.count.toLocaleString('en-IN')} <span className="text-emerald-400 ml-1">{p.sharePct}%</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </DevPanel>

        <DevPanel
          title="API endpoint latency"
          subtitle="Sorted by volume · Hairline telemetry grid"
          className="xl:col-span-7"
        >
          {endpoints.length === 0 ? (
            <EmptyTelemetry label="No API traffic in window" />
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto -mx-4 px-4">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#0b0c10] text-zinc-500 text-[11px] font-medium">
                  <tr>
                    <th className="py-2 pr-3 border-b border-white/[0.08]">Endpoint</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Hits</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Err %</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Avg</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">p95</th>
                    <th className="py-2 pl-2.5 border-b border-white/[0.08] text-right">Max</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-[11px] tabular-nums divide-y divide-white/[0.06]">
                  {endpoints.map((ep) => (
                    <tr key={ep.route} className="h-[38px] hover:bg-white/[0.03] transition-colors">
                      <td className="pr-3 text-zinc-200 max-w-[260px] truncate">{ep.route}</td>
                      <td className="px-2.5 text-right text-cyan-400">{ep.count}</td>
                      <td className={`px-2.5 text-right ${ep.errorRate > 0 ? 'text-rose-400' : 'text-zinc-600'}`}>
                        {ep.errorRate}%
                      </td>
                      <td className={`px-2.5 text-right ${latencyTone(ep.avgMs)}`}>{ep.avgMs}ms</td>
                      <td className={`px-2.5 text-right ${latencyTone(ep.p95Ms)}`}>{ep.p95Ms}ms</td>
                      <td className="pl-2.5 text-right text-zinc-400">{ep.maxMs}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DevPanel>
      </div>
    </div>
  );
}

export function ErrorsSentryView({ data }: { data: any }) {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-[110px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
        <div className="h-[260px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
      </div>
    );
  }
  const timeline: any[] = data.timeline || [];
  const groups: any[] = data.groups || [];
  const sentry = data.sentry || { configured: false, dsnConfigured: false, status: 'unconfigured', issues: [] };

  const s5Vals = timeline.map((t) => Number(t.s5xx || 0));
  const s4Vals = timeline.map((t) => Number(t.s4xx || 0));
  const errRateVals = timeline.map((t) => Number(t.errorRate || 0));

  return (
    <div className="space-y-4">
      {/* Img 4 Halftone Dithered Error Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <DitherSparkCard
          title="5xx Server Errors"
          value={String(data.totals?.s5xx ?? 0)}
          sub="Server faults in window"
          values={s5Vals}
          tone="crimson"
        />
        <DitherSparkCard
          title="4xx Client Errors"
          value={String(data.totals?.s4xx ?? 0)}
          sub="Auth, validation, or missing resources"
          values={s4Vals}
          tone="amber"
        />
        <DitherSparkCard
          title="Error Rate"
          value={`${data.totals?.errorRatePct ?? 0}%`}
          sub={data.lastErrorSample ? `Last: ${data.lastErrorSample}` : 'No uncaught error recorded'}
          values={errRateVals}
          tone="violet"
        />
      </div>

      {/* Img 1 Thermal Histogram for Error Burst Timeline */}
      <DevPanel title="Error burst timeline" subtitle="Rolling 4xx and 5xx counts">
        <ThermalStackedHistogram
          data={timeline}
          series={[
            { key: 's5xx', label: '5xx Server', color: '#dc2626' },
            { key: 's4xx', label: '4xx Client', color: '#f59e0b' },
          ]}
          height={220}
        />
      </DevPanel>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <DevPanel
          title="Grouped backend errors"
          subtitle="Built-in redacted signatures"
          className="xl:col-span-6"
        >
          {groups.length === 0 ? (
            <EmptyTelemetry label="Zero errors in this window" hint="Server is running cleanly with no 4xx/5xx signatures recorded." />
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[400px] overflow-y-auto -mx-4 px-4">
              {groups.map((g) => (
                <div key={g.signature} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 font-mono text-[12px]">
                      <span className={g.status >= 500 ? 'text-rose-400 font-semibold' : 'text-amber-400 font-semibold'}>
                        {g.status}
                      </span>
                      <span className="text-zinc-200 truncate">{g.method} {g.route}</span>
                    </div>
                    <span className="font-mono text-[12px] font-semibold text-zinc-100 tabular-nums shrink-0">×{g.count}</span>
                  </div>
                  <p className="font-mono text-[11px] text-zinc-400 break-words">{g.sampleMessage}</p>
                  <div className="font-mono text-[10px] text-zinc-500">
                    Last seen {formatDateTimeShort(g.lastSeenIso)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DevPanel>

        <DevPanel
          title="Sentry unresolved issues"
          subtitle={sentry.configured ? `${sentry.org}/${sentry.project}` : 'Optional read-only API sync'}
          meta={sentry.status === 'ok' ? 'Synced' : sentry.status === 'error' ? 'Error' : 'Not configured'}
          metaTone={sentry.status === 'ok' ? 'emerald' : sentry.status === 'error' ? 'rose' : 'slate'}
          className="xl:col-span-6"
        >
          {sentry.status === 'unconfigured' ? (
            <div className="space-y-4 text-[12px] text-zinc-300">
              <p className="text-zinc-400 leading-relaxed">
                Live backend errors on the left already work with zero external setup. Add these variables to your server <span className="font-mono text-zinc-200">.env</span> to connect Sentry:
              </p>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-200">1. Error capture (API + Web SDK)</span>
                  <span className={sentry.dsnConfigured ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {sentry.dsnConfigured ? 'DSN set' : 'Missing'}
                  </span>
                </div>
                <pre className="font-mono text-[11px] bg-[#06070a] border border-white/[0.08] rounded-lg p-3 text-cyan-300 overflow-x-auto leading-relaxed">
{`SENTRY_DSN=https://<key>@o<id>.ingest.sentry.io/<proj>
NEXT_PUBLIC_SENTRY_DSN=https://<key>@o<id>.ingest.sentry.io/<proj>`}
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-200">2. Show issues inside this console (Read-only token)</span>
                  <span className="text-zinc-500 font-mono">project:read, event:read</span>
                </div>
                <pre className="font-mono text-[11px] bg-[#06070a] border border-white/[0.08] rounded-lg p-3 text-zinc-200 overflow-x-auto leading-relaxed">
{`SENTRY_AUTH_TOKEN=sntrys_...
SENTRY_ORG=your-org-slug
SENTRY_PROJECT=your-project-slug`}
                </pre>
              </div>
              <p className="text-[11px] text-zinc-500">
                Optional for EU region or self-hosted Sentry: <span className="font-mono text-zinc-400">SENTRY_BASE_URL=https://de.sentry.io</span>
              </p>
            </div>
          ) : sentry.status === 'error' ? (
            <EmptyTelemetry label="Sentry sync failed" hint={sentry.error || 'Verify SENTRY_AUTH_TOKEN scopes (project:read, event:read) and org/project slugs.'} />
          ) : sentry.issues.length === 0 ? (
            <EmptyTelemetry label="Zero unresolved Sentry issues" hint="Sentry synced cleanly with no open issues." />
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[400px] overflow-y-auto -mx-4 px-4">
              {sentry.issues.map((issue: any) => (
                <div key={issue.id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-violet-400">{issue.shortId}</span>
                        <span aria-hidden="true" className="text-zinc-700">·</span>
                        <span className={issue.level === 'fatal' || issue.level === 'error' ? 'text-rose-400' : 'text-amber-400'}>
                          {issue.level}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-zinc-100 mt-0.5 break-words">{issue.title}</div>
                      {issue.culprit && (
                        <div className="font-mono text-[11px] text-zinc-500 mt-0.5 truncate">{issue.culprit}</div>
                      )}
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0 tabular-nums">
                      <div className="text-zinc-200 font-semibold">{issue.count} events</div>
                      <div className="text-zinc-500">{issue.userCount} users</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-0.5">
                    <span className="font-mono">Last {formatDateTimeShort(issue.lastSeen)}</span>
                    {issue.permalink && (
                      <a
                        href={issue.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-amber-300 hover:underline"
                      >
                        Open in Sentry
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DevPanel>
      </div>
    </div>
  );
}

export function LiveLogsView({
  data,
  level,
  statusFilter,
  query,
  paused,
  isStreamLive,
  onLevelChange,
  onStatusChange,
  onQueryChange,
  onTogglePause,
}: {
  data: any;
  level: string;
  statusFilter: string;
  query: string;
  paused: boolean;
  isStreamLive?: boolean;
  onLevelChange: (v: string) => void;
  onStatusChange: (v: string) => void;
  onQueryChange: (v: string) => void;
  onTogglePause: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const entries: any[] = data?.entries || [];
  const selected = useMemo(() => entries.find((e) => e.id === selectedId) || null, [entries, selectedId]);

  return (
    <DevPanel
      kicker="STREAMING LOGS"
      title="Live request & system logs"
      subtitle="Tokens, emails, and UTRs automatically redacted"
      meta={paused ? 'Paused' : isStreamLive ? 'Real-time stream' : 'Snapshot'}
      metaTone={paused ? 'amber' : isStreamLive ? 'emerald' : 'slate'}
      rightSlot={
        <div className="flex items-center gap-2">
          <BracketReadout label="Shown" value={entries.length} />
          <BracketReadout label="Buf" value={data?.totalBuffered ?? 0} tone="cyan" />
          <button
            type="button"
            onClick={onTogglePause}
            className="px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#07080b] hover:bg-white/[0.06] text-[12px] font-medium text-zinc-200 cursor-pointer transition-colors whitespace-nowrap"
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <select
          value={level}
          onChange={(e) => onLevelChange(e.target.value)}
          className="rounded-lg border border-white/[0.1] bg-[#07080b] px-3 py-2 text-[12px] text-zinc-200 focus:outline-none focus:border-amber-400/60"
        >
          <option value="all">All levels</option>
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="rounded-lg border border-white/[0.1] bg-[#07080b] px-3 py-2 text-[12px] text-zinc-200 focus:outline-none focus:border-amber-400/60"
        >
          <option value="all">All statuses</option>
          <option value="2xx">2xx OK</option>
          <option value="3xx">3xx Redirect</option>
          <option value="4xx">4xx Client</option>
          <option value="5xx">5xx Server</option>
        </select>
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search route, method, request ID, or message..."
          className="flex-1 min-w-[220px] rounded-lg border border-white/[0.1] bg-[#07080b] px-3 py-2 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className={`${selected ? 'xl:col-span-8' : 'xl:col-span-12'} rounded-lg border border-white/[0.07] bg-[#06070a] overflow-x-auto max-h-[560px] overflow-y-auto`}>
          {entries.length === 0 ? (
            <EmptyTelemetry label="No matching log entries" hint="Adjust filters or wait for incoming API traffic." />
          ) : (
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead className="sticky top-0 bg-[#0b0c10] text-zinc-500 text-[10px] font-medium">
                <tr>
                  <th className="py-2 px-3 border-b border-white/[0.08]">Time</th>
                  <th className="py-2 px-2.5 border-b border-white/[0.08]">Level</th>
                  <th className="py-2 px-2.5 border-b border-white/[0.08]">Method</th>
                  <th className="py-2 px-2.5 border-b border-white/[0.08]">Status</th>
                  <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Latency</th>
                  <th className="py-2 px-3 border-b border-white/[0.08]">Route &amp; message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {entries.map((e) => {
                  const lvlColor =
                    e.level === 'error'
                      ? 'text-rose-400'
                      : e.level === 'warn'
                        ? 'text-amber-400'
                        : 'text-zinc-400';
                  const stColor =
                    !e.status
                      ? 'text-zinc-600'
                      : e.status >= 500
                        ? 'text-rose-400 font-semibold'
                        : e.status >= 400
                          ? 'text-amber-400 font-semibold'
                          : 'text-emerald-400';
                  const active = e.id === selectedId;
                  return (
                    <tr
                      key={e.id}
                      onClick={() => setSelectedId(active ? null : e.id)}
                      className={`h-[36px] cursor-pointer transition-colors hover:bg-white/[0.03] ${active ? 'bg-amber-400/[0.08]' : ''}`}
                    >
                      <td className="px-3 text-zinc-500 whitespace-nowrap tabular-nums">{formatTimeShort(e.ts)}</td>
                      <td className={`px-2.5 whitespace-nowrap capitalize ${lvlColor}`}>{e.level}</td>
                      <td className="px-2.5 text-zinc-300 whitespace-nowrap">{e.method || e.source}</td>
                      <td className={`px-2.5 tabular-nums whitespace-nowrap ${stColor}`}>{e.status ?? '—'}</td>
                      <td className={`px-2.5 text-right tabular-nums whitespace-nowrap ${typeof e.durationMs === 'number' ? latencyTone(e.durationMs) : 'text-zinc-600'}`}>
                        {typeof e.durationMs === 'number' ? `${e.durationMs}ms` : '—'}
                      </td>
                      <td className="px-3 text-zinc-200 max-w-[460px] truncate">
                        <span className="text-amber-300 mr-2.5">{e.route}</span>
                        <span className="text-zinc-400">{e.message}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selected && (
          <div className="xl:col-span-4 rounded-lg border border-white/[0.08] bg-[#07080b] p-4 space-y-3 text-[12px] h-fit">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
              <span className="font-semibold text-zinc-100">Log inspector</span>
              <button type="button" onClick={() => setSelectedId(null)} className="text-zinc-400 hover:text-white cursor-pointer">
                Close
              </button>
            </div>
            <div className="space-y-2 font-mono text-[11px]">
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Time</span><span className="text-zinc-200 text-right">{selected.ts}</span></div>
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Request ID</span><span className="text-amber-300">{selected.requestId || '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Source</span><span className="text-zinc-200">{selected.source}</span></div>
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Route</span><span className="text-zinc-100 text-right break-all">{selected.method || ''} {selected.route}</span></div>
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Status</span><span className="text-emerald-400">{selected.status ?? '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-zinc-500">Duration</span><span className="text-zinc-200">{typeof selected.durationMs === 'number' ? `${selected.durationMs}ms` : '—'}</span></div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#050507] p-3 font-mono text-[11px] text-zinc-300 break-words leading-relaxed">
              {selected.message}
            </div>
          </div>
        )}
      </div>
    </DevPanel>
  );
}

export function OperationsView({ data }: { data: any }) {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-[92px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
        <div className="h-[320px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
      </div>
    );
  }
  const summary = data.summary || {};
  const matches: any[] = data.matches || [];
  const ads: any[] = data.ads || [];
  const statusCounts = summary.adStatusCounts || { paid: 0, pending: 0, rejected: 0, unpaid: 0 };

  const adBubbles = [
    { name: 'Paid', count: statusCounts.paid || 0 },
    { name: 'Pending', count: statusCounts.pending || 0 },
    { name: 'Rejected', count: statusCounts.rejected || 0 },
    { name: 'Unpaid', count: statusCounts.unpaid || 0 },
  ].filter((d) => d.count > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 rounded-xl border border-white/[0.08] bg-[#0b0c10] divide-x divide-y lg:divide-y-0 divide-white/[0.06] overflow-hidden">
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-zinc-400">Live matches</div>
          <div className="font-mono text-[24px] font-semibold text-emerald-400 tabular-nums mt-1">{summary.liveMatches ?? 0}</div>
          <div className="text-[11px] text-zinc-500">{summary.totalMatches ?? 0} total</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-zinc-400">Highlights</div>
          <div className="font-mono text-[24px] font-semibold text-cyan-400 tabular-nums mt-1">{summary.totalHighlights ?? 0}</div>
          <div className="text-[11px] text-zinc-500">Clips recorded</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-zinc-400">Ad impressions</div>
          <div className="font-mono text-[24px] font-semibold text-violet-400 tabular-nums mt-1">{formatCompact(summary.totalAdViews ?? 0)}</div>
          <div className="text-[11px] text-zinc-500">Banner views</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-zinc-400">Ad taps</div>
          <div className="font-mono text-[24px] font-semibold text-amber-400 tabular-nums mt-1">{formatCompact(summary.totalAdTaps ?? 0)}</div>
          <div className="text-[11px] text-zinc-500 tabular-nums">
            {summary.totalAdViews > 0 ? `${((summary.totalAdTaps / summary.totalAdViews) * 100).toFixed(1)}% CTR` : '0% CTR'}
          </div>
        </div>
        <div className="px-4 py-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] text-zinc-400">Verified revenue</div>
          <div className="font-mono text-[24px] font-semibold text-zinc-50 tabular-nums mt-1">
            ₹{Number(summary.totalVerifiedRevenueInr ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-zinc-500">{statusCounts.pending || 0} pending review</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <DevPanel title="Matches & live viewers" subtitle="Socket.IO room distribution" className="xl:col-span-8">
          {matches.length === 0 ? (
            <EmptyTelemetry label="No matches found" />
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto -mx-4 px-4">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#0b0c10] text-zinc-500 text-[11px] font-medium">
                  <tr>
                    <th className="py-2 pr-3 border-b border-white/[0.08]">Match</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08]">Status</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Viewers</th>
                    <th className="py-2 px-2.5 border-b border-white/[0.08] text-right">Clips</th>
                    <th className="py-2 pl-2.5 border-b border-white/[0.08]">Stream</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {matches.map((m) => (
                    <tr key={m.id} className="h-[44px] hover:bg-white/[0.03] transition-colors">
                      <td className="pr-3">
                        <div className="text-zinc-100 font-medium truncate max-w-[280px]">{m.title}</div>
                        <div className="text-[11px] text-zinc-500 truncate max-w-[280px]">{m.venue || '—'}</div>
                      </td>
                      <td className={`px-2.5 text-[11px] font-medium capitalize ${m.status === 'live' ? 'text-rose-400' : m.status === 'upcoming' ? 'text-amber-300' : 'text-zinc-400'}`}>
                        {m.status}
                      </td>
                      <td className="px-2.5 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {m.liveViewers}
                      </td>
                      <td className="px-2.5 text-right font-mono tabular-nums text-zinc-300">{m.highlights}</td>
                      <td className="pl-2.5 text-[11px] text-zinc-400">
                        {m.streamingEnabled ? 'Enabled' : 'Off'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DevPanel>

        <div className="xl:col-span-4 space-y-4">
          <DevPanel title="Ad payment states" subtitle="Direct UPI + email approval">
            <BubbleDistribution items={adBubbles} emptyLabel="No ad campaigns recorded" />
          </DevPanel>
          <DevPanel title="Top sponsor campaigns" subtitle="Read-only impression metrics">
            {ads.length === 0 ? (
              <EmptyTelemetry label="No ad campaigns yet" />
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[210px] overflow-y-auto -mx-4 px-4">
                {ads.slice(0, 8).map((a) => (
                  <div key={a.id} className="py-2.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-100 truncate font-medium">{a.title}</span>
                      <span className="font-mono text-[11px] capitalize text-amber-300 shrink-0">{a.paymentStatus}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 mt-0.5 tabular-nums">
                      <span>{a.sponsorName || 'Sponsor'}</span>
                      <span className="font-mono">{a.views} views · {a.taps} taps</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DevPanel>
        </div>
      </div>
    </div>
  );
}

export function AuditView({
  data,
  query,
  onQueryChange,
}: {
  data: any;
  query: string;
  onQueryChange: (v: string) => void;
}) {
  const entries: any[] = data?.entries || [];
  return (
    <DevPanel
      kicker="IMMUTABLE LOG"
      title="Audit trail"
      subtitle={`${entries.length} recent records · Read-only`}
    >
      <div className="mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search actor, action, target, or details..."
          className="w-full max-w-md rounded-lg border border-white/[0.1] bg-[#07080b] px-3 py-2 text-[12px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60"
        />
      </div>
      {entries.length === 0 ? (
        <EmptyTelemetry label="No audit log entries" hint="Admin and developer actions appear here chronologically." />
      ) : (
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-lg border border-white/[0.07]">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="sticky top-0 bg-[#0b0c10] text-zinc-500 text-[11px] font-medium">
              <tr>
                <th className="py-2 px-3 border-b border-white/[0.08]">Time</th>
                <th className="py-2 px-2.5 border-b border-white/[0.08]">Actor</th>
                <th className="py-2 px-2.5 border-b border-white/[0.08]">Action</th>
                <th className="py-2 px-2.5 border-b border-white/[0.08]">Target</th>
                <th className="py-2 px-3 border-b border-white/[0.08]">Details</th>
              </tr>
            </thead>
            <tbody className="font-mono text-[11px] divide-y divide-white/[0.05] bg-[#06070a]">
              {entries.map((row, idx) => (
                <tr key={row.id || idx} className="h-[38px] hover:bg-white/[0.03] transition-colors">
                  <td className="px-3 text-zinc-500 whitespace-nowrap tabular-nums">
                    {row.created_at ? formatDateTimeShort(row.created_at) : '—'}
                  </td>
                  <td className="px-2.5 text-cyan-400 whitespace-nowrap">
                    {row.actor || row.actor_email || row.user_email || 'system'}
                  </td>
                  <td className="px-2.5 text-amber-300 whitespace-nowrap">
                    {row.action || row.event || '—'}
                  </td>
                  <td className="px-2.5 text-zinc-300 whitespace-nowrap">
                    {row.target || `${row.target_type || '—'} ${row.target_id ? String(row.target_id).slice(0, 8) : ''}`}
                  </td>
                  <td className="px-3 text-zinc-400 max-w-[360px] truncate">
                    {typeof row.detail === 'string'
                      ? row.detail
                      : typeof row.details === 'string'
                        ? row.details
                        : row.details
                          ? JSON.stringify(row.details)
                          : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DevPanel>
  );
}
