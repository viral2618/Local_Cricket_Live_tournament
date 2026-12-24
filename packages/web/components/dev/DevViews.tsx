'use client';

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  DEV_COLORS,
  DevPanel,
  EmptyTelemetry,
  GrafanaTooltip,
  formatCompact,
  formatDateTimeShort,
  formatTimeShort,
} from './DevPanel';

const PIE_PALETTE = [
  DEV_COLORS.cyan,
  DEV_COLORS.emerald,
  DEV_COLORS.violet,
  DEV_COLORS.amber,
  DEV_COLORS.rose,
  DEV_COLORS.sky,
];

function latencyTone(ms: number): string {
  if (ms >= 800) return 'text-rose-400 font-semibold';
  if (ms >= 500) return 'text-amber-400 font-medium';
  if (ms >= 150) return 'text-slate-200';
  return 'text-emerald-400';
}

function SimpleDonutPanel({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: Array<{ name: string; count: number }>;
}) {
  const total = data.reduce((s, d) => s + (d.count || 0), 0);
  return (
    <DevPanel title={title} subtitle={subtitle}>
      {total === 0 ? (
        <EmptyTelemetry label="No samples yet" hint="Real data appears automatically as users visit." />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4 h-full">
          <div className="relative h-[144px] w-[144px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={44}
                  outerRadius={64}
                  paddingAngle={2}
                  stroke="#111722"
                  strokeWidth={2}
                >
                  {data.map((_, i) => (
                    <Cell key={i} fill={PIE_PALETTE[i % PIE_PALETTE.length]} />
                  ))}
                </Pie>
                <Tooltip content={<GrafanaTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-[16px] font-semibold tabular-nums text-slate-50">{formatCompact(total)}</span>
              <span className="text-[10px] text-slate-500">Total</span>
            </div>
          </div>
          <div className="flex-1 min-w-0 w-full space-y-2.5">
            {data.map((d, i) => {
              const pct = total > 0 ? Math.round((d.count / total) * 100) : 0;
              return (
                <div key={d.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[12px] gap-2">
                    <span className="flex items-center gap-2 text-slate-300 capitalize truncate">
                      <span
                        className="h-2 w-2 rounded-[2px] shrink-0"
                        style={{ backgroundColor: PIE_PALETTE[i % PIE_PALETTE.length] }}
                      />
                      {d.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-200 shrink-0">
                      {d.count.toLocaleString('en-IN')} <span className="text-slate-500">{pct}%</span>
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-[#1b2432] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: PIE_PALETTE[i % PIE_PALETTE.length] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </DevPanel>
  );
}

export function TrafficView({ data }: { data: any }) {
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 h-[280px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
          <div className="lg:col-span-5 h-[280px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
        </div>
      </div>
    );
  }
  const topPages: Array<{ path: string; count: number; sharePct: number }> = data.topPages || [];
  const hourly: Array<{ label: string; count: number }> = data.hourly || [];
  const dailySignups: Array<{ label: string; count: number }> = data.dailySignups || [];
  const endpoints: any[] = data.endpoints || [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <DevPanel
          title="Hourly pageview activity"
          subtitle={`Last 24 hours · ${Number(data.totalPageviews || 0).toLocaleString('en-IN')} anonymous views`}
          className="lg:col-span-7"
        >
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<GrafanaTooltip suffix=" views" />} cursor={{ fill: 'rgba(34,211,238,0.06)' }} />
                <Bar dataKey="count" name="Pageviews" fill={DEV_COLORS.cyan} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DevPanel>

        <DevPanel
          title="New user signups"
          subtitle="Last 7 days"
          className="lg:col-span-5"
        >
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySignups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gcSignupGradClean" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={DEV_COLORS.emerald} stopOpacity={0.32} />
                    <stop offset="100%" stopColor={DEV_COLORS.emerald} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<GrafanaTooltip suffix=" users" />} />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="New signups"
                  stroke={DEV_COLORS.emerald}
                  strokeWidth={2}
                  fill="url(#gcSignupGradClean)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </DevPanel>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <SimpleDonutPanel title="Device split" subtitle="Viewport classes" data={data.devices || []} />
        <SimpleDonutPanel title="Theme usage" subtitle="Dark vs daylight" data={data.themes || []} />
        <SimpleDonutPanel title="Traffic sources" subtitle="Referrer buckets" data={data.referrers || []} />
        <SimpleDonutPanel title="Account roles" subtitle="Registered user mix" data={data.roles || []} />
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
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {topPages.map((p, idx) => {
                const color = PIE_PALETTE[idx % PIE_PALETTE.length];
                return (
                  <div key={p.path} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono text-slate-200 truncate">
                        <span className="text-slate-600 mr-2 tabular-nums">{String(idx + 1).padStart(2, '0')}</span>
                        {p.path}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-300 shrink-0">
                        {p.count.toLocaleString('en-IN')} <span className="text-slate-500">{p.sharePct}%</span>
                      </span>
                    </div>
                    <div className="h-1 w-full bg-[#1b2432] rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(2, p.sharePct)}%`, backgroundColor: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DevPanel>

        <DevPanel
          title="API endpoint latency"
          subtitle="Sorted by volume · Color-coded by response speed"
          className="xl:col-span-7"
        >
          {endpoints.length === 0 ? (
            <EmptyTelemetry label="No API traffic in window" />
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto -mx-4 px-4">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#111722] text-slate-500 text-[11px] font-medium">
                  <tr>
                    <th className="py-2 pr-3 border-b border-[#1b2432]">Endpoint</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">Hits</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">Err %</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">Avg</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">p95</th>
                    <th className="py-2 pl-2.5 border-b border-[#1b2432] text-right">Max</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-[11px] tabular-nums divide-y divide-[#18212f]">
                  {endpoints.map((ep) => (
                    <tr key={ep.route} className="h-[38px] hover:bg-[#17202e] transition-colors">
                      <td className="pr-3 text-slate-200 max-w-[260px] truncate">{ep.route}</td>
                      <td className="px-2.5 text-right text-cyan-400">{ep.count}</td>
                      <td className={`px-2.5 text-right ${ep.errorRate > 0 ? 'text-rose-400' : 'text-slate-600'}`}>
                        {ep.errorRate}%
                      </td>
                      <td className={`px-2.5 text-right ${latencyTone(ep.avgMs)}`}>{ep.avgMs}ms</td>
                      <td className={`px-2.5 text-right ${latencyTone(ep.p95Ms)}`}>{ep.p95Ms}ms</td>
                      <td className="pl-2.5 text-right text-slate-400">{ep.maxMs}ms</td>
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
        <div className="h-[110px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
        <div className="h-[260px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
      </div>
    );
  }
  const timeline: any[] = data.timeline || [];
  const groups: any[] = data.groups || [];
  const sentry = data.sentry || { configured: false, dsnConfigured: false, status: 'unconfigured', issues: [] };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 rounded-xl border border-[#202938] bg-[#111722] divide-y sm:divide-y-0 sm:divide-x divide-[#1b2432] overflow-hidden">
        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400">5xx server errors</div>
          <div className={`font-mono text-[28px] font-semibold tabular-nums mt-1 ${(data.totals?.s5xx ?? 0) > 0 ? 'text-rose-400' : 'text-slate-50'}`}>
            {data.totals?.s5xx ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">In selected time window</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400">4xx client errors</div>
          <div className="font-mono text-[28px] font-semibold tabular-nums text-amber-400 mt-1">
            {data.totals?.s4xx ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Auth, validation, or missing resources</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400">Error rate</div>
          <div className={`font-mono text-[28px] font-semibold tabular-nums mt-1 ${(data.totals?.errorRatePct ?? 0) > 5 ? 'text-rose-400' : 'text-cyan-400'}`}>
            {data.totals?.errorRatePct ?? 0}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {data.lastErrorSample ? `Last: ${data.lastErrorSample}` : 'No uncaught error recorded'}
          </div>
        </div>
      </div>

      <DevPanel title="Error burst timeline" subtitle="Rolling 4xx and 5xx counts">
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gcErr5Clean" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={DEV_COLORS.rose} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={DEV_COLORS.rose} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gcErr4Clean" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={DEV_COLORS.amber} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={DEV_COLORS.amber} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip content={<GrafanaTooltip />} />
              <Area type="monotone" dataKey="s4xx" name="4xx errors" stroke={DEV_COLORS.amber} strokeWidth={2} fill="url(#gcErr4Clean)" />
              <Area type="monotone" dataKey="s5xx" name="5xx errors" stroke={DEV_COLORS.rose} strokeWidth={2} fill="url(#gcErr5Clean)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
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
            <div className="divide-y divide-[#1b2432] max-h-[400px] overflow-y-auto -mx-4 px-4">
              {groups.map((g) => (
                <div key={g.signature} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 font-mono text-[12px]">
                      <span className={g.status >= 500 ? 'text-rose-400 font-semibold' : 'text-amber-400 font-semibold'}>
                        {g.status}
                      </span>
                      <span className="text-slate-200 truncate">{g.method} {g.route}</span>
                    </div>
                    <span className="font-mono text-[12px] font-semibold text-slate-100 tabular-nums shrink-0">×{g.count}</span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400 break-words">{g.sampleMessage}</p>
                  <div className="font-mono text-[10px] text-slate-500">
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
            <div className="space-y-4 text-[12px] text-slate-300">
              <p className="text-slate-400 leading-relaxed">
                Live backend errors on the left already work with zero external setup. Add these variables to your server <span className="font-mono text-slate-200">.env</span> to connect Sentry:
              </p>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">1. Error capture (API + Web SDK)</span>
                  <span className={sentry.dsnConfigured ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
                    {sentry.dsnConfigured ? 'DSN set' : 'Missing'}
                  </span>
                </div>
                <pre className="font-mono text-[11px] bg-[#0b0f17] border border-[#1d2736] rounded-lg p-3 text-cyan-300 overflow-x-auto leading-relaxed">
{`SENTRY_DSN=https://<key>@o<id>.ingest.sentry.io/<proj>
NEXT_PUBLIC_SENTRY_DSN=https://<key>@o<id>.ingest.sentry.io/<proj>`}
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">2. Show issues inside this console (Read-only token)</span>
                  <span className="text-slate-500 font-mono">project:read, event:read</span>
                </div>
                <pre className="font-mono text-[11px] bg-[#0b0f17] border border-[#1d2736] rounded-lg p-3 text-slate-200 overflow-x-auto leading-relaxed">
{`SENTRY_AUTH_TOKEN=sntrys_...
SENTRY_ORG=your-org-slug
SENTRY_PROJECT=your-project-slug`}
                </pre>
              </div>
              <p className="text-[11px] text-slate-500">
                Optional for EU region or self-hosted Sentry: <span className="font-mono text-slate-400">SENTRY_BASE_URL=https://de.sentry.io</span>
              </p>
            </div>
          ) : sentry.status === 'error' ? (
            <EmptyTelemetry label="Sentry sync failed" hint={sentry.error || 'Verify SENTRY_AUTH_TOKEN scopes (project:read, event:read) and org/project slugs.'} />
          ) : sentry.issues.length === 0 ? (
            <EmptyTelemetry label="Zero unresolved Sentry issues" hint="Sentry synced cleanly with no open issues." />
          ) : (
            <div className="divide-y divide-[#1b2432] max-h-[400px] overflow-y-auto -mx-4 px-4">
              {sentry.issues.map((issue: any) => (
                <div key={issue.id} className="py-3 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-violet-400">{issue.shortId}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className={issue.level === 'fatal' || issue.level === 'error' ? 'text-rose-400' : 'text-amber-400'}>
                          {issue.level}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-slate-100 mt-0.5 break-words">{issue.title}</div>
                      {issue.culprit && (
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">{issue.culprit}</div>
                      )}
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0 tabular-nums">
                      <div className="text-slate-200 font-semibold">{issue.count} events</div>
                      <div className="text-slate-500">{issue.userCount} users</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span className="font-mono">Last {formatDateTimeShort(issue.lastSeen)}</span>
                    {issue.permalink && (
                      <a
                        href={issue.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 hover:underline"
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
      title="Live request & system logs"
      subtitle={`${entries.length} shown · ${data?.totalBuffered ?? 0} buffered (tokens, emails and UTRs redacted)`}
      meta={paused ? 'Paused' : isStreamLive ? 'Real-time stream' : 'Snapshot'}
      metaTone={paused ? 'amber' : isStreamLive ? 'emerald' : 'slate'}
      rightSlot={
        <button
          type="button"
          onClick={onTogglePause}
          className="px-3 py-1.5 rounded-lg border border-[#283446] bg-[#0e141e] hover:bg-[#182231] text-[12px] font-medium text-slate-200 cursor-pointer transition-colors whitespace-nowrap"
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <select
          value={level}
          onChange={(e) => onLevelChange(e.target.value)}
          className="rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 text-[12px] text-slate-200 focus:outline-none focus:border-cyan-500"
        >
          <option value="all">All levels</option>
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 text-[12px] text-slate-200 focus:outline-none focus:border-cyan-500"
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
          className="flex-1 min-w-[220px] rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 text-[12px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className={`${selected ? 'xl:col-span-8' : 'xl:col-span-12'} rounded-lg border border-[#1d2736] bg-[#0b1018] overflow-x-auto max-h-[560px] overflow-y-auto`}>
          {entries.length === 0 ? (
            <EmptyTelemetry label="No matching log entries" hint="Adjust filters or wait for incoming API traffic." />
          ) : (
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead className="sticky top-0 bg-[#111722] text-slate-500 text-[10px] font-medium">
                <tr>
                  <th className="py-2 px-3 border-b border-[#1d2736]">Time</th>
                  <th className="py-2 px-2.5 border-b border-[#1d2736]">Level</th>
                  <th className="py-2 px-2.5 border-b border-[#1d2736]">Method</th>
                  <th className="py-2 px-2.5 border-b border-[#1d2736]">Status</th>
                  <th className="py-2 px-2.5 border-b border-[#1d2736] text-right">Latency</th>
                  <th className="py-2 px-3 border-b border-[#1d2736]">Route &amp; message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#151d29]">
                {entries.map((e) => {
                  const lvlColor =
                    e.level === 'error'
                      ? 'text-rose-400'
                      : e.level === 'warn'
                        ? 'text-amber-400'
                        : 'text-slate-400';
                  const stColor =
                    !e.status
                      ? 'text-slate-600'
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
                      className={`h-[36px] cursor-pointer transition-colors hover:bg-[#141c29] ${active ? 'bg-[#1a2434]' : ''}`}
                    >
                      <td className="px-3 text-slate-500 whitespace-nowrap tabular-nums">{formatTimeShort(e.ts)}</td>
                      <td className={`px-2.5 whitespace-nowrap capitalize ${lvlColor}`}>{e.level}</td>
                      <td className="px-2.5 text-slate-300 whitespace-nowrap">{e.method || e.source}</td>
                      <td className={`px-2.5 tabular-nums whitespace-nowrap ${stColor}`}>{e.status ?? '—'}</td>
                      <td className={`px-2.5 text-right tabular-nums whitespace-nowrap ${typeof e.durationMs === 'number' ? latencyTone(e.durationMs) : 'text-slate-600'}`}>
                        {typeof e.durationMs === 'number' ? `${e.durationMs}ms` : '—'}
                      </td>
                      <td className="px-3 text-slate-200 max-w-[460px] truncate">
                        <span className="text-cyan-400 mr-2.5">{e.route}</span>
                        <span className="text-slate-400">{e.message}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selected && (
          <div className="xl:col-span-4 rounded-lg border border-[#202938] bg-[#0e141e] p-4 space-y-3 text-[12px] h-fit">
            <div className="flex items-center justify-between border-b border-[#1b2432] pb-2.5">
              <span className="font-semibold text-slate-100">Log inspector</span>
              <button type="button" onClick={() => setSelectedId(null)} className="text-slate-400 hover:text-white cursor-pointer">
                Close
              </button>
            </div>
            <div className="space-y-2 font-mono text-[11px]">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Time</span><span className="text-slate-200 text-right">{selected.ts}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Request ID</span><span className="text-cyan-400">{selected.requestId || '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Source</span><span className="text-slate-200">{selected.source}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Route</span><span className="text-slate-100 text-right break-all">{selected.method || ''} {selected.route}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Status</span><span className="text-emerald-400">{selected.status ?? '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Duration</span><span className="text-slate-200">{typeof selected.durationMs === 'number' ? `${selected.durationMs}ms` : '—'}</span></div>
            </div>
            <div className="rounded-lg border border-[#1d2736] bg-[#0b1018] p-3 font-mono text-[11px] text-slate-300 break-words leading-relaxed">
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
        <div className="h-[92px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
        <div className="h-[320px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
      </div>
    );
  }
  const summary = data.summary || {};
  const matches: any[] = data.matches || [];
  const ads: any[] = data.ads || [];
  const statusCounts = summary.adStatusCounts || { paid: 0, pending: 0, rejected: 0, unpaid: 0 };

  const adPie = [
    { name: 'Verified paid', count: statusCounts.paid || 0 },
    { name: 'Pending approval', count: statusCounts.pending || 0 },
    { name: 'Rejected', count: statusCounts.rejected || 0 },
    { name: 'Unpaid draft', count: statusCounts.unpaid || 0 },
  ].filter((d) => d.count > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 rounded-xl border border-[#202938] bg-[#111722] divide-x divide-y lg:divide-y-0 divide-[#1b2432] overflow-hidden">
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Live matches</div>
          <div className="font-mono text-[24px] font-semibold text-emerald-400 tabular-nums mt-1">{summary.liveMatches ?? 0}</div>
          <div className="text-[11px] text-slate-500">{summary.totalMatches ?? 0} total</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Highlights</div>
          <div className="font-mono text-[24px] font-semibold text-cyan-400 tabular-nums mt-1">{summary.totalHighlights ?? 0}</div>
          <div className="text-[11px] text-slate-500">Clips recorded</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Ad impressions</div>
          <div className="font-mono text-[24px] font-semibold text-violet-400 tabular-nums mt-1">{formatCompact(summary.totalAdViews ?? 0)}</div>
          <div className="text-[11px] text-slate-500">Banner views</div>
        </div>
        <div className="px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Ad taps</div>
          <div className="font-mono text-[24px] font-semibold text-amber-400 tabular-nums mt-1">{formatCompact(summary.totalAdTaps ?? 0)}</div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {summary.totalAdViews > 0 ? `${((summary.totalAdTaps / summary.totalAdViews) * 100).toFixed(1)}% CTR` : '0% CTR'}
          </div>
        </div>
        <div className="px-4 py-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] text-slate-400">Verified revenue</div>
          <div className="font-mono text-[24px] font-semibold text-slate-50 tabular-nums mt-1">
            ₹{Number(summary.totalVerifiedRevenueInr ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500">{statusCounts.pending || 0} pending review</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <DevPanel title="Matches & live viewers" subtitle="Socket.IO room distribution" className="xl:col-span-8">
          {matches.length === 0 ? (
            <EmptyTelemetry label="No matches found" />
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto -mx-4 px-4">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#111722] text-slate-500 text-[11px] font-medium">
                  <tr>
                    <th className="py-2 pr-3 border-b border-[#1b2432]">Match</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432]">Status</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">Viewers</th>
                    <th className="py-2 px-2.5 border-b border-[#1b2432] text-right">Clips</th>
                    <th className="py-2 pl-2.5 border-b border-[#1b2432]">Stream</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18212f]">
                  {matches.map((m) => (
                    <tr key={m.id} className="h-[44px] hover:bg-[#17202e] transition-colors">
                      <td className="pr-3">
                        <div className="text-slate-100 font-medium truncate max-w-[280px]">{m.title}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[280px]">{m.venue || '—'}</div>
                      </td>
                      <td className={`px-2.5 text-[11px] font-medium capitalize ${m.status === 'live' ? 'text-rose-400' : m.status === 'upcoming' ? 'text-cyan-400' : 'text-slate-400'}`}>
                        {m.status}
                      </td>
                      <td className="px-2.5 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {m.liveViewers}
                      </td>
                      <td className="px-2.5 text-right font-mono tabular-nums text-slate-300">{m.highlights}</td>
                      <td className="pl-2.5 text-[11px] text-slate-400">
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
          <SimpleDonutPanel title="Ad payment states" subtitle="Direct UPI + email approval" data={adPie} />
          <DevPanel title="Top sponsor campaigns" subtitle="Read-only impression metrics">
            {ads.length === 0 ? (
              <EmptyTelemetry label="No ad campaigns yet" />
            ) : (
              <div className="divide-y divide-[#1b2432] max-h-[210px] overflow-y-auto -mx-4 px-4">
                {ads.slice(0, 8).map((a) => (
                  <div key={a.id} className="py-2.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-100 truncate font-medium">{a.title}</span>
                      <span className="font-mono text-[11px] capitalize text-cyan-400 shrink-0">{a.paymentStatus}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-0.5 tabular-nums">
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
      title="Audit trail"
      subtitle={`${entries.length} recent records · Read-only`}
    >
      <div className="mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search actor, action, target, or details..."
          className="w-full max-w-md rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 text-[12px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
        />
      </div>
      {entries.length === 0 ? (
        <EmptyTelemetry label="No audit log entries" hint="Admin and developer actions appear here chronologically." />
      ) : (
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-lg border border-[#1d2736]">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="sticky top-0 bg-[#111722] text-slate-500 text-[11px] font-medium">
              <tr>
                <th className="py-2 px-3 border-b border-[#1d2736]">Time</th>
                <th className="py-2 px-2.5 border-b border-[#1d2736]">Actor</th>
                <th className="py-2 px-2.5 border-b border-[#1d2736]">Action</th>
                <th className="py-2 px-2.5 border-b border-[#1d2736]">Target</th>
                <th className="py-2 px-3 border-b border-[#1d2736]">Details</th>
              </tr>
            </thead>
            <tbody className="font-mono text-[11px] divide-y divide-[#151d29] bg-[#0b1018]">
              {entries.map((row, idx) => (
                <tr key={row.id || idx} className="h-[38px] hover:bg-[#141c29] transition-colors">
                  <td className="px-3 text-slate-500 whitespace-nowrap tabular-nums">
                    {row.created_at ? formatDateTimeShort(row.created_at) : '—'}
                  </td>
                  <td className="px-2.5 text-cyan-400 whitespace-nowrap">
                    {row.actor || row.actor_email || row.user_email || 'system'}
                  </td>
                  <td className="px-2.5 text-amber-400 whitespace-nowrap">
                    {row.action || row.event || '—'}
                  </td>
                  <td className="px-2.5 text-slate-300 whitespace-nowrap">
                    {row.target || `${row.target_type || '—'} ${row.target_id ? String(row.target_id).slice(0, 8) : ''}`}
                  </td>
                  <td className="px-3 text-slate-400 max-w-[360px] truncate">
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
