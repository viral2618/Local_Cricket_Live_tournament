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
  DEV_COLORS.lime,
  DEV_COLORS.pink,
  DEV_COLORS.violet,
  DEV_COLORS.amber,
  DEV_COLORS.emerald,
];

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
          <div className="relative h-[160px] w-[160px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="count"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={70}
                  paddingAngle={2}
                  stroke="#151c26"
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
              <span className="font-mono text-[18px] font-bold tabular-nums text-[#f8fafc]">{formatCompact(total)}</span>
              <span className="font-mono text-[9px] uppercase text-[#7a8ba3]">Total</span>
            </div>
          </div>
          <div className="flex-1 min-w-0 w-full space-y-2">
            {data.map((d, i) => {
              const pct = total > 0 ? Math.round((d.count / total) * 100) : 0;
              return (
                <div key={d.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className="flex items-center gap-1.5 text-[#cbd5e1] capitalize truncate">
                      <i
                        className="h-2 w-2 rounded-[1px] shrink-0"
                        style={{ backgroundColor: PIE_PALETTE[i % PIE_PALETTE.length] }}
                      />
                      {d.name}
                    </span>
                    <span className="font-mono tabular-nums text-[#e2e8f0] shrink-0">
                      {d.count.toLocaleString()} <span className="text-[#64748b]">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-[2px] bg-[#161e2a] overflow-hidden">
                    <div
                      className="h-full rounded-[2px]"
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
  if (!data) return <EmptyTelemetry label="Loading traffic analytics..." />;
  const topPages: Array<{ path: string; count: number; sharePct: number }> = data.topPages || [];
  const hourly: Array<{ label: string; count: number }> = data.hourly || [];
  const dailySignups: Array<{ label: string; count: number }> = data.dailySignups || [];
  const endpoints: any[] = data.endpoints || [];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <DevPanel
          title="Hourly Pageview Activity (Last 24h)"
          subtitle={`${Number(data.totalPageviews || 0).toLocaleString()} total anonymous views · Zero PII stored`}
          badge="LIVE"
          badgeTone="cyan"
          className="lg:col-span-7"
        >
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<GrafanaTooltip suffix=" views" />} cursor={{ fill: 'rgba(34,211,238,0.08)' }} />
                <Bar dataKey="count" name="Pageviews" fill={DEV_COLORS.cyan} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DevPanel>

        <DevPanel
          title="New User Signups (Last 7 Days)"
          subtitle="Live database registration trend"
          badge="DB"
          badgeTone="lime"
          className="lg:col-span-5"
        >
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySignups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gcSignupGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={DEV_COLORS.lime} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={DEV_COLORS.lime} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<GrafanaTooltip suffix=" users" />} />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="New Signups"
                  stroke={DEV_COLORS.lime}
                  strokeWidth={2}
                  fill="url(#gcSignupGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </DevPanel>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <SimpleDonutPanel title="Device Split" subtitle="Viewport classes" data={data.devices || []} />
        <SimpleDonutPanel title="Theme Usage" subtitle="Dark vs Daylight" data={data.themes || []} />
        <SimpleDonutPanel title="Traffic Sources" subtitle="Referrer buckets" data={data.referrers || []} />
        <SimpleDonutPanel title="Account Roles" subtitle="Registered user mix" data={data.roles || []} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <DevPanel
          title="Most-Used Pages Leaderboard"
          subtitle="Normalized route templates (UUIDs grouped)"
          className="xl:col-span-5"
        >
          {topPages.length === 0 ? (
            <EmptyTelemetry label="No pageviews recorded yet" hint="Navigate Gullycast pages to start collecting anonymous route popularity." />
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {topPages.map((p, idx) => {
                const color = PIE_PALETTE[idx % PIE_PALETTE.length];
                return (
                  <div key={p.path} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-[#e2e8f0] truncate">
                        <span className="text-[#64748b] mr-2">#{idx + 1}</span>
                        {p.path}
                      </span>
                      <span className="font-mono tabular-nums text-[#cbd5e1] shrink-0">
                        {p.count.toLocaleString()} <span className="text-[#64748b]">({p.sharePct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#161e2a] rounded-[2px] overflow-hidden">
                      <div className="h-full rounded-[2px]" style={{ width: `${Math.max(2, p.sharePct)}%`, backgroundColor: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DevPanel>

        <DevPanel
          title="Top API Endpoints & Latency"
          subtitle="Sorted by volume inside selected window"
          className="xl:col-span-7"
        >
          {endpoints.length === 0 ? (
            <EmptyTelemetry label="No API traffic in window" />
          ) : (
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-[#1a222f] text-[#7a8ba3] font-mono text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="py-2 px-2.5 border-b border-[#2b374b]">Endpoint</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b] text-right">Hits</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b] text-right">Err %</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b] text-right">Avg</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b] text-right">p95</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b] text-right">Max</th>
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums divide-y divide-[#263244]">
                  {endpoints.map((ep) => (
                    <tr key={ep.route} className="hover:bg-[#273346]/70">
                      <td className="py-1.5 px-2.5 text-[#e2e8f0] max-w-[260px] truncate">{ep.route}</td>
                      <td className="py-1.5 px-2.5 text-right text-cyan-300">{ep.count}</td>
                      <td className={`py-1.5 px-2.5 text-right ${ep.errorRate > 0 ? 'text-pink-400' : 'text-[#64748b]'}`}>
                        {ep.errorRate}%
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-[#cbd5e1]">{ep.avgMs}ms</td>
                      <td className={`py-1.5 px-2.5 text-right ${ep.p95Ms >= 800 ? 'text-amber-300' : 'text-lime-300'}`}>
                        {ep.p95Ms}ms
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-[#94a3b8]">{ep.maxMs}ms</td>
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
  if (!data) return <EmptyTelemetry label="Loading errors & Sentry feed..." />;
  const timeline: any[] = data.timeline || [];
  const groups: any[] = data.groups || [];
  const sentry = data.sentry || { configured: false, status: 'unconfigured', issues: [] };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <DevPanel title="5xx Server Errors" badge={data.totals?.s5xx > 0 ? 'ALERT' : 'OK'} badgeTone={data.totals?.s5xx > 0 ? 'pink' : 'lime'}>
          <div className="font-mono text-[28px] font-bold tabular-nums text-pink-400">{data.totals?.s5xx ?? 0}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3] mt-1">In selected time window</div>
        </DevPanel>
        <DevPanel title="4xx Client Errors" badge="HTTP" badgeTone="amber">
          <div className="font-mono text-[28px] font-bold tabular-nums text-amber-300">{data.totals?.s4xx ?? 0}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3] mt-1">Auth, validation, or 404 responses</div>
        </DevPanel>
        <DevPanel title="Error Rate" badge="RATIO" badgeTone={data.totals?.errorRatePct > 5 ? 'pink' : 'cyan'}>
          <div className="font-mono text-[28px] font-bold tabular-nums text-cyan-300">{data.totals?.errorRatePct ?? 0}%</div>
          <div className="text-[10px] font-mono text-[#7a8ba3] mt-1 truncate">
            {data.lastErrorSample ? `Last: ${data.lastErrorSample}` : 'No uncaught error recorded'}
          </div>
        </DevPanel>
      </div>

      <DevPanel title="Error Burst Timeline (4xx vs 5xx)" subtitle="Live rolling status-code spikes">
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="gcErr5" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={DEV_COLORS.pink} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={DEV_COLORS.pink} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="gcErr4" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={DEV_COLORS.amber} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={DEV_COLORS.amber} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip content={<GrafanaTooltip />} />
              <Area type="monotone" dataKey="s4xx" name="4xx Errors" stroke={DEV_COLORS.amber} strokeWidth={2} fill="url(#gcErr4)" />
              <Area type="monotone" dataKey="s5xx" name="5xx Errors" stroke={DEV_COLORS.pink} strokeWidth={2} fill="url(#gcErr5)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </DevPanel>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <DevPanel
          title="Grouped Live Backend Errors"
          subtitle="Built-in redacted error signatures"
          badge="LIVE"
          badgeTone="cyan"
          className="xl:col-span-6"
        >
          {groups.length === 0 ? (
            <EmptyTelemetry label="Zero errors in this window" hint="Server is running cleanly with no 4xx/5xx signatures recorded." />
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {groups.map((g) => (
                <div key={g.signature} className="rounded-[3px] border border-[#2d3b50] bg-[#18202c] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono text-[10px] px-1.5 py-[1px] rounded-[2px] border shrink-0 ${
                          g.status >= 500
                            ? 'border-pink-400/40 text-pink-300 bg-pink-400/10'
                            : 'border-amber-400/40 text-amber-300 bg-amber-400/10'
                        }`}
                      >
                        {g.status}
                      </span>
                      <span className="font-mono text-[11px] text-[#e2e8f0] truncate">
                        {g.method} {g.route}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-[#f8fafc] shrink-0">×{g.count}</span>
                  </div>
                  <p className="font-mono text-[10px] text-[#94a3b8] mt-1.5 break-words">{g.sampleMessage}</p>
                  <div className="font-mono text-[9px] text-[#64748b] mt-1">
                    Last seen {formatDateTimeShort(g.lastSeenIso)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DevPanel>

        <DevPanel
          title="Sentry Unresolved Issues (Optional Sync)"
          subtitle={sentry.configured ? `${sentry.org}/${sentry.project}` : 'Read-only REST API proxy'}
          badge={sentry.status === 'ok' ? 'SYNCED' : sentry.status === 'error' ? 'ERROR' : 'OPTIONAL'}
          badgeTone={sentry.status === 'ok' ? 'lime' : sentry.status === 'error' ? 'pink' : 'violet'}
          className="xl:col-span-6"
        >
          {sentry.status === 'unconfigured' ? (
            <div className="rounded-[3px] border border-dashed border-purple-400/35 bg-[#18202c] p-4 space-y-2.5 text-[12px] text-[#cbd5e1]">
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-purple-300">
                Sentry API Sync Not Configured Yet
              </div>
              <p className="text-[11px] text-[#94a3b8] leading-relaxed">
                Built-in live backend logs above are already active. To pull full stack-trace issues from Sentry directly into this panel, add these read-only server env vars on EC2:
              </p>
              <div className="font-mono text-[10px] bg-[#121822] border border-[#2a3648] rounded-[3px] p-2.5 text-cyan-300 space-y-0.5">
                <div>SENTRY_AUTH_TOKEN=sntrys_...</div>
                <div>SENTRY_ORG=your-org-slug</div>
                <div>SENTRY_PROJECT=your-project-slug</div>
              </div>
              <div className="font-mono text-[10px] text-[#7a8ba3]">
                SDK ingest status: {sentry.dsnConfigured ? 'SENTRY_DSN is set' : 'SENTRY_DSN not set yet'}
              </div>
            </div>
          ) : sentry.status === 'error' ? (
            <EmptyTelemetry label="Sentry Sync Failed" hint={sentry.error || 'Check token permissions (project:read, event:read) and org/project slugs.'} />
          ) : sentry.issues.length === 0 ? (
            <EmptyTelemetry label="Zero Unresolved Sentry Issues" hint="Sentry synced successfully with zero open issues." />
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {sentry.issues.map((issue: any) => (
                <div key={issue.id} className="rounded-[3px] border border-[#2d3b50] bg-[#18202c] p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-purple-300">{issue.shortId}</span>
                        <span className="font-mono text-[9px] uppercase px-1.5 py-[1px] rounded-[2px] border border-pink-400/40 text-pink-300 bg-pink-400/10">
                          {issue.level}
                        </span>
                      </div>
                      <div className="text-[12px] font-medium text-[#f1f5f9] mt-1 break-words">{issue.title}</div>
                      {issue.culprit && (
                        <div className="font-mono text-[10px] text-[#7a8ba3] mt-0.5 truncate">{issue.culprit}</div>
                      )}
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-[12px] font-bold text-cyan-300">{issue.count} evt</div>
                      <div className="text-[9px] text-[#7a8ba3]">{issue.userCount} usr</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[9px] font-mono text-[#64748b] mt-2">
                    <span>Last: {formatDateTimeShort(issue.lastSeen)}</span>
                    {issue.permalink && (
                      <a
                        href={issue.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-300 hover:underline"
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
      title="Live Structured Server Logs"
      subtitle={`${entries.length} shown · ${data?.totalBuffered ?? 0} buffered (tokens, emails & UTRs redacted)`}
      badge={paused ? 'PAUSED' : 'STREAMING'}
      badgeTone={paused ? 'amber' : 'lime'}
      rightSlot={
        <button
          type="button"
          onClick={onTogglePause}
          className="px-2 py-1 rounded-[2px] border border-[#3a4b63] bg-[#18202c] hover:bg-[#232f40] font-mono text-[10px] text-[#e2e8f0] cursor-pointer"
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <select
          value={level}
          onChange={(e) => onLevelChange(e.target.value)}
          className="rounded-[2px] border border-[#33435a] bg-[#161e2a] px-2 py-1.5 font-mono text-[11px] text-[#e2e8f0] focus:outline-none focus:border-cyan-400"
        >
          <option value="all">Level: ALL</option>
          <option value="info">INFO</option>
          <option value="warn">WARN</option>
          <option value="error">ERROR</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="rounded-[2px] border border-[#33435a] bg-[#161e2a] px-2 py-1.5 font-mono text-[11px] text-[#e2e8f0] focus:outline-none focus:border-cyan-400"
        >
          <option value="all">Status: ALL</option>
          <option value="2xx">2xx OK</option>
          <option value="3xx">3xx Redirect</option>
          <option value="4xx">4xx Client</option>
          <option value="5xx">5xx Server</option>
        </select>
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Filter route, method, requestId, message..."
          className="flex-1 min-w-[200px] rounded-[2px] border border-[#33435a] bg-[#161e2a] px-2.5 py-1.5 font-mono text-[11px] text-[#e2e8f0] placeholder:text-[#64748b] focus:outline-none focus:border-cyan-400"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className={`${selected ? 'xl:col-span-8' : 'xl:col-span-12'} rounded-[3px] border border-[#2b374b] bg-[#121822] overflow-x-auto max-h-[540px] overflow-y-auto`}>
          {entries.length === 0 ? (
            <EmptyTelemetry label="No matching log entries" hint="Adjust filters or wait for incoming API traffic." />
          ) : (
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead className="sticky top-0 bg-[#1a222f] text-[#7a8ba3] text-[10px] uppercase tracking-wider">
                <tr>
                  <th className="py-1.5 px-2.5 border-b border-[#2b374b]">Time</th>
                  <th className="py-1.5 px-2 border-b border-[#2b374b]">Level</th>
                  <th className="py-1.5 px-2 border-b border-[#2b374b]">Method</th>
                  <th className="py-1.5 px-2 border-b border-[#2b374b]">Status</th>
                  <th className="py-1.5 px-2 border-b border-[#2b374b] text-right">Latency</th>
                  <th className="py-1.5 px-2.5 border-b border-[#2b374b]">Route & Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1d2635]">
                {entries.map((e) => {
                  const lvlColor =
                    e.level === 'error'
                      ? 'text-pink-400'
                      : e.level === 'warn'
                        ? 'text-amber-300'
                        : 'text-cyan-300';
                  const stColor =
                    !e.status
                      ? 'text-[#64748b]'
                      : e.status >= 500
                        ? 'text-pink-400'
                        : e.status >= 400
                          ? 'text-amber-300'
                          : 'text-lime-300';
                  const active = e.id === selectedId;
                  return (
                    <tr
                      key={e.id}
                      onClick={() => setSelectedId(active ? null : e.id)}
                      className={`cursor-pointer hover:bg-[#1e293b] ${active ? 'bg-[#223045]' : ''}`}
                    >
                      <td className="py-1.5 px-2.5 text-[#64748b] whitespace-nowrap">{formatTimeShort(e.ts)}</td>
                      <td className={`py-1.5 px-2 uppercase font-semibold whitespace-nowrap ${lvlColor}`}>{e.level}</td>
                      <td className="py-1.5 px-2 text-[#cbd5e1] whitespace-nowrap">{e.method || e.source}</td>
                      <td className={`py-1.5 px-2 tabular-nums whitespace-nowrap ${stColor}`}>{e.status ?? '—'}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-[#94a3b8] whitespace-nowrap">
                        {typeof e.durationMs === 'number' ? `${e.durationMs}ms` : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-[#e2e8f0] max-w-[440px] truncate">
                        <span className="text-sky-300 mr-2">{e.route}</span>
                        <span className="text-[#94a3b8]">{e.message}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {selected && (
          <div className="xl:col-span-4 rounded-[3px] border border-[#303e52] bg-[#18202c] p-3 space-y-2.5 font-mono text-[11px] h-fit">
            <div className="flex items-center justify-between border-b border-[#2b374b] pb-2">
              <span className="text-cyan-300 font-semibold uppercase tracking-wider text-[10px]">Log Entry Inspector</span>
              <button type="button" onClick={() => setSelectedId(null)} className="text-[#94a3b8] hover:text-white cursor-pointer">
                Close
              </button>
            </div>
            <div className="space-y-1.5 text-[11px]">
              <div><span className="text-[#64748b]">Timestamp:</span> <span className="text-[#e2e8f0]">{selected.ts}</span></div>
              <div><span className="text-[#64748b]">Request ID:</span> <span className="text-cyan-300">{selected.requestId || '—'}</span></div>
              <div><span className="text-[#64748b]">Source:</span> <span className="text-[#e2e8f0]">{selected.source}</span></div>
              <div><span className="text-[#64748b]">Route:</span> <span className="text-sky-300 break-all">{selected.method || ''} {selected.route}</span></div>
              <div><span className="text-[#64748b]">Status:</span> <span className="text-lime-300">{selected.status ?? '—'}</span></div>
              <div><span className="text-[#64748b]">Duration:</span> <span className="text-[#e2e8f0]">{typeof selected.durationMs === 'number' ? `${selected.durationMs}ms` : '—'}</span></div>
            </div>
            <div className="rounded-[2px] border border-[#2a3648] bg-[#121822] p-2.5 text-[#cbd5e1] break-words leading-relaxed">
              {selected.message}
            </div>
          </div>
        )}
      </div>
    </DevPanel>
  );
}

export function OperationsView({ data }: { data: any }) {
  if (!data) return <EmptyTelemetry label="Loading matches & ads snapshot..." />;
  const summary = data.summary || {};
  const matches: any[] = data.matches || [];
  const ads: any[] = data.ads || [];
  const statusCounts = summary.adStatusCounts || { paid: 0, pending: 0, rejected: 0, unpaid: 0 };

  const adPie = [
    { name: 'Verified Paid', count: statusCounts.paid || 0 },
    { name: 'Pending Dev Email', count: statusCounts.pending || 0 },
    { name: 'Rejected', count: statusCounts.rejected || 0 },
    { name: 'Unpaid Draft', count: statusCounts.unpaid || 0 },
  ].filter((d) => d.count > 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <DevPanel title="Live Matches" badge="MATCH" badgeTone="lime">
          <div className="font-mono text-[26px] font-bold text-lime-300 tabular-nums">{summary.liveMatches ?? 0}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3]">{summary.totalMatches ?? 0} total matches</div>
        </DevPanel>
        <DevPanel title="Highlights Clips" badge="MEDIA" badgeTone="cyan">
          <div className="font-mono text-[26px] font-bold text-cyan-300 tabular-nums">{summary.totalHighlights ?? 0}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3]">Recorded across matches</div>
        </DevPanel>
        <DevPanel title="Ad Impressions" badge="REDIS" badgeTone="violet">
          <div className="font-mono text-[26px] font-bold text-purple-300 tabular-nums">{formatCompact(summary.totalAdViews ?? 0)}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3]">Live banner views</div>
        </DevPanel>
        <DevPanel title="Ad Taps" badge="CTR" badgeTone="amber">
          <div className="font-mono text-[26px] font-bold text-amber-300 tabular-nums">{formatCompact(summary.totalAdTaps ?? 0)}</div>
          <div className="text-[10px] font-mono text-[#7a8ba3]">
            {summary.totalAdViews > 0 ? `${((summary.totalAdTaps / summary.totalAdViews) * 100).toFixed(1)}% CTR` : '0% CTR'}
          </div>
        </DevPanel>
        <DevPanel title="Verified Ad Revenue" badge="READ-ONLY" badgeTone="cyan">
          <div className="font-mono text-[26px] font-bold text-[#f8fafc] tabular-nums">
            ₹{Number(summary.totalVerifiedRevenueInr ?? 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[10px] font-mono text-[#7a8ba3]">{statusCounts.pending || 0} pending review</div>
        </DevPanel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <DevPanel title="Matches & Live Viewer Distribution" subtitle="Real-time Socket.IO room viewers" className="xl:col-span-8">
          {matches.length === 0 ? (
            <EmptyTelemetry label="No matches found" />
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="sticky top-0 bg-[#1a222f] font-mono text-[10px] uppercase text-[#7a8ba3]">
                  <tr>
                    <th className="py-2 px-2.5 border-b border-[#2b374b]">Match</th>
                    <th className="py-2 px-2 border-b border-[#2b374b]">Status</th>
                    <th className="py-2 px-2 border-b border-[#2b374b] text-right">Live Viewers</th>
                    <th className="py-2 px-2 border-b border-[#2b374b] text-right">Clips</th>
                    <th className="py-2 px-2.5 border-b border-[#2b374b]">Stream</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263244]">
                  {matches.map((m) => (
                    <tr key={m.id} className="hover:bg-[#273346]/60">
                      <td className="py-2 px-2.5">
                        <div className="text-[#f1f5f9] font-medium truncate max-w-[260px]">{m.title}</div>
                        <div className="font-mono text-[10px] text-[#64748b] truncate max-w-[260px]">{m.venue || '—'}</div>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`font-mono text-[9px] uppercase px-1.5 py-[2px] rounded-[2px] border ${
                            m.status === 'live'
                              ? 'border-pink-400/50 text-pink-300 bg-pink-400/15'
                              : m.status === 'upcoming'
                                ? 'border-cyan-400/40 text-cyan-300 bg-cyan-400/10'
                                : 'border-slate-500/40 text-slate-300 bg-slate-500/10'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-lime-300 font-semibold">
                        {m.liveViewers}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-[#cbd5e1]">{m.highlights}</td>
                      <td className="py-2 px-2.5 font-mono text-[10px] text-[#94a3b8]">
                        {m.streamingEnabled ? 'Enabled' : 'Off'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DevPanel>

        <div className="xl:col-span-4 space-y-3">
          <SimpleDonutPanel title="Ad Payment States" subtitle="Direct UPI + dev email approval" data={adPie} />
          <DevPanel title="Top Sponsor Campaigns" subtitle="Read-only impression metrics">
            {ads.length === 0 ? (
              <EmptyTelemetry label="No ad campaigns yet" />
            ) : (
              <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                {ads.slice(0, 8).map((a) => (
                  <div key={a.id} className="rounded-[2px] border border-[#2d3b50] bg-[#18202c] p-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#f1f5f9] truncate font-medium">{a.title}</span>
                      <span className="font-mono text-[9px] uppercase text-cyan-300 shrink-0">{a.paymentStatus}</span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-[#7a8ba3] mt-1">
                      <span>{a.sponsorName || 'Sponsor'}</span>
                      <span>{a.views} views · {a.taps} taps</span>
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
      title="Admin & System Audit Trail"
      subtitle={`${entries.length} recent records · Strictly read-only`}
      badge="AUDIT"
      badgeTone="violet"
    >
      <div className="mb-3">
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search actor, action, target, or details..."
          className="w-full max-w-md rounded-[2px] border border-[#33435a] bg-[#161e2a] px-2.5 py-1.5 font-mono text-[11px] text-[#e2e8f0] placeholder:text-[#64748b] focus:outline-none focus:border-cyan-400"
        />
      </div>
      {entries.length === 0 ? (
        <EmptyTelemetry label="No audit log entries" hint="Admin actions recorded in audit_logs will appear here chronologically." />
      ) : (
        <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-[3px] border border-[#2b374b]">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="sticky top-0 bg-[#1a222f] font-mono text-[10px] uppercase text-[#7a8ba3]">
              <tr>
                <th className="py-2 px-2.5 border-b border-[#2b374b]">Time</th>
                <th className="py-2 px-2.5 border-b border-[#2b374b]">Actor</th>
                <th className="py-2 px-2.5 border-b border-[#2b374b]">Action</th>
                <th className="py-2 px-2.5 border-b border-[#2b374b]">Target</th>
                <th className="py-2 px-2.5 border-b border-[#2b374b]">Details</th>
              </tr>
            </thead>
            <tbody className="font-mono divide-y divide-[#232f40] bg-[#161e2a]">
              {entries.map((row, idx) => (
                <tr key={row.id || idx} className="hover:bg-[#1f2a3b]">
                  <td className="py-1.5 px-2.5 text-[#64748b] whitespace-nowrap">
                    {row.created_at ? formatDateTimeShort(row.created_at) : '—'}
                  </td>
                  <td className="py-1.5 px-2.5 text-cyan-300 whitespace-nowrap">
                    {row.actor || row.actor_email || row.user_email || 'system'}
                  </td>
                  <td className="py-1.5 px-2.5 text-amber-300 whitespace-nowrap">
                    {row.action || row.event || '—'}
                  </td>
                  <td className="py-1.5 px-2.5 text-[#cbd5e1] whitespace-nowrap">
                    {row.target || `${row.target_type || '—'} ${row.target_id ? String(row.target_id).slice(0, 8) : ''}`}
                  </td>
                  <td className="py-1.5 px-2.5 text-[#94a3b8] max-w-[360px] truncate">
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
