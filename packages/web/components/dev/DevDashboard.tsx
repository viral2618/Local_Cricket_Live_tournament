'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  ComposedChart,
  ScatterChart,
  Scatter,
  ZAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAuthStore } from '@/store/authStore';
import { appSocket } from '@/lib/appSocket';
import {
  DEV_COLORS,
  DevPanel,
  EmptyTelemetry,
  GrafanaTooltip,
  TimeRangeKey,
  formatCompact,
  formatTimeShort,
  formatUptime,
} from './DevPanel';
import {
  ArcVisitorGauge,
  DotMatrixPulse,
  RadialRingGauge,
  SpeedometerGauge,
} from './DevGauges';
import {
  AuditView,
  ErrorsSentryView,
  LiveLogsView,
  OperationsView,
  TrafficView,
} from './DevViews';
import { DevIssuesView } from './DevIssuesView';
import { DevPaymentSettings } from './DevPaymentSettings';

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const IS_PLACEHOLDER_API = /your-api\.up\.railway\.app|yourdomain\.com/i.test(RAW_API_URL);
const API_BASE = !IS_PLACEHOLDER_API && RAW_API_URL ? RAW_API_URL.replace(/\/+$/, '') : '';

type TabKey = 'issues' | 'overview' | 'traffic' | 'errors' | 'logs' | 'operations' | 'payment' | 'audit';
type StreamMode = 'live' | 'manual';
type SocketStatus = 'connecting' | 'live' | 'offline';

interface GateStatus {
  loading: boolean;
  configured: boolean;
  emailConfigured: boolean;
  passcodeConfigured: boolean;
  isDeveloperEmail: boolean;
  unlocked: boolean;
  error: string;
}

const TIME_RANGES: TimeRangeKey[] = ['15m', '1h', '6h', '24h', '7d'];
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'issues', label: 'Issues' },
  { key: 'overview', label: 'Charts' },
  { key: 'traffic', label: 'Traffic' },
  { key: 'errors', label: 'Errors & Sentry' },
  { key: 'logs', label: 'Logs' },
  { key: 'operations', label: 'Matches & Ads' },
  { key: 'payment', label: 'Payments' },
  { key: 'audit', label: 'Audit' },
];

const STATUS_RING_COLORS = {
  s2xx: DEV_COLORS.emerald,
  s3xx: DEV_COLORS.violet,
  s4xx: DEV_COLORS.amber,
  s5xx: DEV_COLORS.rose,
};

const PAGE_BAR_COLORS = [
  DEV_COLORS.cyan,
  DEV_COLORS.emerald,
  DEV_COLORS.violet,
  DEV_COLORS.amber,
  DEV_COLORS.rose,
  DEV_COLORS.sky,
];

function MiniSparkCard({
  title,
  value,
  sub,
  data,
  dataKey,
  color,
}: {
  title: string;
  value: string;
  sub: string;
  data: any[];
  dataKey: string;
  color: string;
}) {
  const gradId = `spark_${dataKey}_${title.replace(/[^a-z0-9]/gi, '')}`;
  return (
    <section className="rounded-xl border border-[#202938] bg-[#111722] flex flex-col justify-between overflow-hidden min-w-0">
      <div className="px-4 pt-3.5">
        <div className="text-[12px] text-slate-400 truncate">{title}</div>
        <div className="font-mono text-[24px] font-semibold leading-tight tabular-nums text-slate-50 mt-1">
          {value}
        </div>
        <div className="font-mono text-[11px] text-slate-500 truncate mt-0.5">{sub}</div>
      </div>
      <div className="h-[52px] w-full mt-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Tooltip content={<GrafanaTooltip />} />
            <Area
              type="monotone"
              dataKey={dataKey}
              name={title}
              stroke={color}
              strokeWidth={1.8}
              fill={`url(#${gradId})`}
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function matchesLogFilters(entry: any, level: string, statusFilter: string, query: string): boolean {
  if (level !== 'all' && entry.level !== level) return false;
  if (statusFilter !== 'all') {
    const s = Number(entry.status || 0);
    if (statusFilter === '2xx' && (s < 200 || s >= 300)) return false;
    if (statusFilter === '3xx' && (s < 300 || s >= 400)) return false;
    if (statusFilter === '4xx' && (s < 400 || s >= 500)) return false;
    if (statusFilter === '5xx' && s < 500) return false;
  }
  const q = query.trim().toLowerCase();
  if (q) {
    const hay = `${entry.method || ''} ${entry.route || ''} ${entry.status || ''} ${entry.message || ''} ${entry.requestId || ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export default function DevDashboard() {
  const { token, user, isAuthenticated, _hasHydrated } = useAuthStore();

  // Strictly memory-only dev token (never persisted to localStorage)
  const [devToken, setDevToken] = useState<string>('');
  const [devExpiresAt, setDevExpiresAt] = useState<number>(0);

  const [gate, setGate] = useState<GateStatus>({
    loading: true,
    configured: true,
    emailConfigured: true,
    passcodeConfigured: true,
    isDeveloperEmail: false,
    unlocked: false,
    error: '',
  });

  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [activeTab, setActiveTab] = useState<TabKey>('issues');
  const [range, setRange] = useState<TimeRangeKey>('1h');
  // Default: true zero-polling real-time Socket.IO stream (0% idle load on t3.micro)
  const [streamMode, setStreamMode] = useState<StreamMode>('live');
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('offline');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [fetchError, setFetchError] = useState('');

  // Telemetry state per view (lazy loaded only when tab is opened)
  const [issuesData, setIssuesData] = useState<any>(null);
  const [overviewData, setOverviewData] = useState<any>(null);
  const [trafficData, setTrafficData] = useState<any>(null);
  const [errorsData, setErrorsData] = useState<any>(null);
  const [logsData, setLogsData] = useState<any>(null);
  const [opsData, setOpsData] = useState<any>(null);
  const [auditData, setAuditData] = useState<any>(null);

  // Filter state
  const [logLevel, setLogLevel] = useState('all');
  const [logStatus, setLogStatus] = useState('all');
  const [logQuery, setLogQuery] = useState('');
  const [logsPaused, setLogsPaused] = useState(false);
  const [auditQuery, setAuditQuery] = useState('');

  const activeTokenRef = useRef(devToken);
  activeTokenRef.current = devToken;
  const logFilterRef = useRef({ level: logLevel, status: logStatus, query: logQuery, paused: logsPaused });
  logFilterRef.current = { level: logLevel, status: logStatus, query: logQuery, paused: logsPaused };
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const socketRef = useRef<ReturnType<typeof appSocket> | null>(null);

  const lockConsole = useCallback((reason?: string, notifyServer = false) => {
    if (socketRef.current) {
      try {
        socketRef.current.emit('dev:unsubscribe');
        socketRef.current.disconnect();
      } catch {}
      socketRef.current = null;
    }
    setSocketStatus('offline');
    if (notifyServer && token && activeTokenRef.current) {
      void fetch(`${API_BASE}/api/dev/lock`, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Dev-Token': activeTokenRef.current,
        },
      }).catch(() => {});
    }
    setDevToken('');
    setDevExpiresAt(0);
    setIssuesData(null);
    setOverviewData(null);
    setTrafficData(null);
    setErrorsData(null);
    setLogsData(null);
    setOpsData(null);
    setAuditData(null);
    setGate((prev) => ({ ...prev, unlocked: false }));
    if (reason) setUnlockError(reason);
  }, [token]);

  // Gate 1 verification against /api/dev/status
  useEffect(() => {
    if (!_hasHydrated) return;
    if (!token || !isAuthenticated()) {
      setGate({
        loading: false,
        configured: true,
        emailConfigured: true,
        passcodeConfigured: true,
        isDeveloperEmail: false,
        unlocked: false,
        error: '',
      });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/dev/status`, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${token}`,
            ...(activeTokenRef.current ? { 'X-Dev-Token': activeTokenRef.current } : {}),
          },
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.status === 403) {
          setGate({
            loading: false,
            configured: true,
            emailConfigured: true,
            passcodeConfigured: true,
            isDeveloperEmail: false,
            unlocked: false,
            error: 'Access denied.',
          });
          return;
        }
        if (!res.ok) {
          setGate({
            loading: false,
            configured: Boolean(data?.configured),
            emailConfigured: Boolean(data?.emailConfigured),
            passcodeConfigured: Boolean(data?.passcodeConfigured),
            isDeveloperEmail: false,
            unlocked: false,
            error: data?.error || 'Unable to verify developer access.',
          });
          return;
        }
        setGate({
          loading: false,
          configured: Boolean(data?.configured),
          emailConfigured: Boolean(data?.emailConfigured),
          passcodeConfigured: Boolean(data?.passcodeConfigured),
          isDeveloperEmail: Boolean(data?.isDeveloperEmail),
          unlocked: Boolean(data?.unlocked),
          error: '',
        });
      } catch {
        if (!cancelled) {
          setGate((prev) => ({ ...prev, loading: false, error: 'Unable to reach API server.' }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [_hasHydrated, token, isAuthenticated]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !passcode.trim()) return;
    setUnlockBusy(true);
    setUnlockError('');
    try {
      const res = await fetch(`${API_BASE}/api/dev/unlock`, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUnlockError(data?.error || 'Invalid passcode.');
        return;
      }
      setDevToken(data.devToken);
      setDevExpiresAt(Number(data.expiresAt || Date.now() + 2 * 3600_000));
      setPasscode('');
      setGate((prev) => ({ ...prev, unlocked: true, error: '' }));
    } catch {
      setUnlockError('Network error while unlocking.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const devFetchJson = useCallback(
    async (path: string) => {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Dev-Token': activeTokenRef.current,
        },
      });
      if (res.status === 401 || res.status === 403) {
        const body = await res.json().catch(() => ({}));
        lockConsole(body?.error || 'Session expired. Please unlock again.');
        throw new Error('LOCKED');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      return data;
    },
    [token, lockConsole],
  );

  const loadActiveData = useCallback(async () => {
    if (!token || !activeTokenRef.current) return;
    if (activeTab === 'payment') return;
    setSyncing(true);
    setFetchError('');
    try {
      if (activeTab === 'issues') {
        const d = await devFetchJson('/api/dev/issues');
        setIssuesData(d);
      } else if (activeTab === 'overview') {
        const d = await devFetchJson(`/api/dev/overview?range=${range}`);
        setOverviewData(d);
      } else if (activeTab === 'traffic') {
        const d = await devFetchJson(`/api/dev/traffic?range=${range}`);
        setTrafficData(d);
      } else if (activeTab === 'errors') {
        const d = await devFetchJson(`/api/dev/errors?range=${range}`);
        setErrorsData(d);
      } else if (activeTab === 'logs') {
        if (!logsPaused) {
          const qs = new URLSearchParams({
            level: logLevel,
            status: logStatus,
            q: logQuery,
            limit: '150',
          });
          const d = await devFetchJson(`/api/dev/logs?${qs.toString()}`);
          setLogsData(d);
        }
      } else if (activeTab === 'operations') {
        const d = await devFetchJson('/api/dev/operations');
        setOpsData(d);
      } else if (activeTab === 'audit') {
        const qs = new URLSearchParams({ q: auditQuery, limit: '150' });
        const d = await devFetchJson(`/api/dev/audit?${qs.toString()}`);
        setAuditData(d);
      }
      setLastSyncedAt(new Date().toISOString());
    } catch (err: any) {
      if (err?.message !== 'LOCKED') {
        setFetchError(err?.message || 'Telemetry refresh failed');
      }
    } finally {
      setSyncing(false);
    }
  }, [token, activeTab, range, logLevel, logStatus, logQuery, logsPaused, auditQuery, devFetchJson]);

  // Initial + tab/filter-driven fetch when unlocked
  useEffect(() => {
    if (!gate.unlocked || !devToken) return;
    void loadActiveData();
  }, [gate.unlocked, devToken, activeTab, range, logLevel, logStatus, logQuery, auditQuery, loadActiveData]);

  // Zero-polling Real-Time Socket.IO stream (activates ONLY while console is unlocked in Live mode)
  useEffect(() => {
    if (!gate.unlocked || !token || !devToken || streamMode !== 'live') {
      if (socketRef.current) {
        try {
          socketRef.current.emit('dev:unsubscribe');
          socketRef.current.disconnect();
        } catch {}
        socketRef.current = null;
      }
      setSocketStatus('offline');
      return;
    }

    setSocketStatus('connecting');
    const socket = appSocket(API_BASE);
    socketRef.current = socket;

    const subscribe = () => {
      socket.emit('dev:subscribe', { authToken: token, devToken }, (ack: any) => {
        if (ack?.ok) {
          setSocketStatus('live');
        } else {
          setSocketStatus('offline');
          if (ack?.error) lockConsole(ack.error);
        }
      });
    };

    socket.on('connect', subscribe);
    socket.on('disconnect', () => setSocketStatus('connecting'));
    socket.on('connect_error', () => setSocketStatus('offline'));

    socket.on('dev:revoked', (payload: { reason?: string }) => {
      lockConsole(payload?.reason || 'Session locked or replaced.');
    });

    // Live 2s zero-DB server health + issues push
    socket.on('dev:health', (snapshot: any) => {
      if (!snapshot) return;
      setIssuesData(snapshot);
      setLastSyncedAt(new Date().toISOString());
    });

    // Real-time micro-batched log push (150ms flush from server)
    socket.on('dev:logs', (payload: { entries?: any[] }) => {
      const incoming = payload?.entries;
      if (!Array.isArray(incoming) || incoming.length === 0) return;
      setLastSyncedAt(new Date().toISOString());
      const f = logFilterRef.current;
      if (f.paused) return;
      const filtered = incoming.filter((e) => matchesLogFilters(e, f.level, f.status, f.query));
      setLogsData((prev: any) => {
        if (!prev) return prev;
        const existingIds = new Set((prev.entries || []).map((x: any) => x.id));
        const fresh = filtered.filter((x) => !existingIds.has(x.id)).reverse();
        if (fresh.length === 0) {
          return { ...prev, totalBuffered: Math.min(350, Number(prev.totalBuffered || 0) + incoming.length) };
        }
        const merged = [...fresh, ...(prev.entries || [])].slice(0, 200);
        return {
          ...prev,
          totalBuffered: Math.min(350, Math.max(merged.length, Number(prev.totalBuffered || 0) + incoming.length)),
          entries: merged,
        };
      });
    });

    // Lightweight pulse on new pageviews when Traffic/Charts view is open
    socket.on('dev:pulse', () => {
      if (activeTabRef.current === 'traffic' || activeTabRef.current === 'overview') {
        setLastSyncedAt(new Date().toISOString());
      }
    });

    if (socket.connected) subscribe();

    return () => {
      try {
        socket.emit('dev:unsubscribe');
        socket.disconnect();
      } catch {}
      socketRef.current = null;
      setSocketStatus('offline');
    };
  }, [gate.unlocked, token, devToken, streamMode, lockConsole]);

  const series: any[] = overviewData?.series || [];
  const kpis = overviewData?.kpis || {};
  const watchdog = overviewData?.watchdog || {};
  const mem = watchdog.memory || { totalMb: 0, usedMb: 0, availableMb: 0, usedPct: 0, swapTotalMb: 0, swapUsedMb: 0, swapPct: 0 };
  const services = issuesData?.services || overviewData?.services || {};
  const endpoints: any[] = overviewData?.endpoints || [];
  const topPages: any[] = overviewData?.topPages || [];
  const devices: any[] = overviewData?.devices || [];
  const liveIssueCount = Number(issuesData?.summary?.total ?? 0);

  const statusDonutData = useMemo(() => {
    return [
      { name: '2xx OK', value: Number(kpis.s2xx || 0), color: STATUS_RING_COLORS.s2xx },
      { name: '3xx Redirect', value: Number(kpis.s3xx || 0), color: STATUS_RING_COLORS.s3xx },
      { name: '4xx Client', value: Number(kpis.s4xx || 0), color: STATUS_RING_COLORS.s4xx },
      { name: '5xx Server', value: Number(kpis.s5xx || 0), color: STATUS_RING_COLORS.s5xx },
    ].filter((x) => x.value > 0);
  }, [kpis.s2xx, kpis.s3xx, kpis.s4xx, kpis.s5xx]);

  const scatterData = useMemo(() => {
    return endpoints.slice(0, 20).map((ep, i) => ({
      idx: i + 1,
      route: ep.route,
      avgMs: ep.avgMs,
      p95Ms: ep.p95Ms,
      count: ep.count,
      errors: ep.errors,
    }));
  }, [endpoints]);

  const ramChartSeries = useMemo(() => {
    if (series.length === 0) return [];
    return series.map((p) => ({
      label: p.label,
      ramPct: p.ramPct || mem.usedPct || 0,
      viewers: p.viewers || 0,
    }));
  }, [series, mem.usedPct]);

  // ── Double-Gate Auth Screens ──
  if (!_hasHydrated || gate.loading) {
    return (
      <div className="min-h-screen bg-[#0b0f17] text-slate-300 flex items-center justify-center p-6">
        <div className="text-[13px] text-slate-400">Verifying developer access...</div>
      </div>
    );
  }

  if (!token || !isAuthenticated()) {
    return (
      <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[420px] rounded-xl border border-[#202938] bg-[#111722] p-6 space-y-4">
          <div className="flex items-center justify-between text-[12px] text-slate-400 border-b border-[#1b2432] pb-3">
            <span className="font-medium text-slate-200">Gullycast Ops</span>
            <span className="text-rose-400">Locked</span>
          </div>
          <div className="space-y-1.5">
            <h1 className="text-[20px] font-semibold tracking-tight text-slate-50">Developer console</h1>
            <p className="text-[13px] text-slate-400 leading-relaxed">
              Restricted to the verified developer account and protected by a secondary passcode.
            </p>
          </div>
          <Link
            href="/login?next=/dev"
            className="block w-full text-center rounded-lg bg-cyan-500 hover:bg-cyan-400 py-2.5 text-[13px] font-semibold text-[#041016] transition-colors"
          >
            Sign in with developer account
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.configured) {
    return (
      <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[500px] rounded-xl border border-[#202938] bg-[#111722] p-6 space-y-4">
          <div className="flex items-center justify-between text-[12px] border-b border-[#1b2432] pb-3">
            <span className="font-medium text-slate-200">Setup required</span>
            <span className="text-amber-400">Fail-closed</span>
          </div>
          <h1 className="text-[19px] font-semibold text-slate-50">Configure server secrets</h1>
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Set both environment variables on your API server to unlock the console:
          </p>
          <div className="rounded-lg border border-[#1d2736] bg-[#0b0f17] p-3.5 font-mono text-[12px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-200">DEVELOPER_EMAIL</span>
              <span className={gate.emailConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                {gate.emailConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-200">DEVELOPER_PASSCODE</span>
              <span className={gate.passcodeConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                {gate.passcodeConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
          </div>
          <p className="text-[12px] text-slate-500">
            Optional Sentry variables: <span className="font-mono text-slate-400">SENTRY_DSN, NEXT_PUBLIC_SENTRY_DSN, SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT</span>
          </p>
          <Link
            href="/home"
            className="inline-block rounded-lg border border-[#263244] bg-[#0e141e] hover:bg-[#17202e] px-4 py-2 text-[12px] font-medium text-slate-200 transition-colors"
          >
            Back to app
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.isDeveloperEmail) {
    return (
      <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[420px] rounded-xl border border-[#202938] bg-[#111722] p-6 space-y-4">
          <div className="text-[12px] text-rose-400 border-b border-[#1b2432] pb-3">403 · Access denied</div>
          <h1 className="text-[19px] font-semibold text-slate-50">Developer only</h1>
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Your signed-in account ({user?.email || 'unknown'}) is not authorized to open this console.
          </p>
          <Link
            href="/home"
            className="inline-block rounded-lg border border-[#263244] bg-[#0e141e] hover:bg-[#17202e] px-4 py-2 text-[12px] font-medium text-slate-200 transition-colors"
          >
            Return home
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.unlocked || !devToken) {
    return (
      <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-[420px] rounded-xl border border-[#202938] bg-[#111722] p-6 space-y-4"
        >
          <div className="flex items-center justify-between text-[12px] border-b border-[#1b2432] pb-3">
            <span className="font-medium text-slate-200">Gullycast Ops</span>
            <span className="text-emerald-400">Email verified</span>
          </div>

          <div className="space-y-1">
            <h1 className="text-[20px] font-semibold tracking-tight text-slate-50">Unlock console</h1>
            <p className="text-[12px] text-slate-400 truncate">
              {user?.email} · Memory-only 2h single session
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dev-passcode" className="block text-[12px] font-medium text-slate-300">
              Developer passcode
            </label>
            <div className="relative">
              <input
                id="dev-passcode"
                type={showPass ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoComplete="off"
                autoFocus
                placeholder="Enter passcode"
                className="w-full rounded-lg border border-[#263244] bg-[#0b0f17] px-3.5 py-2.5 pr-16 font-mono text-[13px] text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {unlockError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
              {unlockError}
            </div>
          )}

          <button
            type="submit"
            disabled={unlockBusy || !passcode.trim()}
            className="w-full rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 py-2.5 text-[13px] font-semibold text-[#041016] transition-colors cursor-pointer"
          >
            {unlockBusy ? 'Verifying...' : 'Unlock console'}
          </button>

          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
            <span>5 failed attempts lock for 15 minutes</span>
            <Link href="/home" className="hover:text-slate-300">Exit</Link>
          </div>
        </form>
      </div>
    );
  }

  // ── Authenticated Real-Time Command Center ──
  const expiresMins = devExpiresAt ? Math.max(0, Math.round((devExpiresAt - Date.now()) / 60000)) : 0;
  const maxVisitorScale = Math.max(20, Number(watchdog.peakClients || 0) * 2, Number(issuesData?.topHealth?.connectedClients ?? kpis.connectedClients ?? 0) + 10);
  const streamHealthPct =
    kpis.totalMatches > 0 ? Math.min(100, Math.round((Math.max(1, kpis.liveMatches + kpis.upcomingMatches) / kpis.totalMatches) * 100)) : 100;
  const liveConnectedClients = Number(issuesData?.topHealth?.connectedClients ?? kpis.connectedClients ?? 0);
  const liveRamPct = Number(issuesData?.topHealth?.ramPct ?? mem.usedPct ?? 0);
  const liveRamFreeMb = Number(issuesData?.topHealth?.ramAvailableMb ?? mem.availableMb ?? 0);

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col">
      {/* Clean Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#1b2432] bg-[#0b0f17]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[15px] font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
              Gullycast Ops
            </span>
            <span className="hidden sm:inline text-slate-700" aria-hidden="true">|</span>
            <div className="hidden sm:flex items-center gap-2 text-[12px] text-slate-400 whitespace-nowrap">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  streamMode === 'live' && socketStatus === 'live'
                    ? 'bg-emerald-400'
                    : streamMode === 'live' && socketStatus === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-slate-500'
                }`}
              />
              <span className={streamMode === 'live' && socketStatus === 'live' ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                {streamMode === 'live'
                  ? socketStatus === 'live'
                    ? 'Live'
                    : socketStatus === 'connecting'
                      ? 'Connecting'
                      : 'Offline'
                  : 'Manual'}
              </span>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {lastSyncedAt ? formatTimeShort(lastSyncedAt) : 'Starting...'}
              </span>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {expiresMins}m left
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {(activeTab === 'overview' || activeTab === 'traffic' || activeTab === 'errors') && (
              <div className="inline-flex items-center p-0.5 rounded-lg border border-[#202938] bg-[#111722]">
                {TIME_RANGES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 font-mono text-[11px] rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                      range === r
                        ? 'bg-[#1f293a] text-slate-50 font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setStreamMode((m) => (m === 'live' ? 'manual' : 'live'))}
              className={`px-3 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                streamMode === 'live'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-[#263244] bg-[#111722] text-slate-300 hover:text-white'
              }`}
            >
              {streamMode === 'live' ? 'Live push' : 'Manual'}
            </button>

            {activeTab !== 'payment' && (
              <button
                type="button"
                onClick={() => void loadActiveData()}
                disabled={syncing}
                className="px-3 py-1.5 rounded-lg border border-[#263244] bg-[#111722] hover:bg-[#182231] text-[12px] font-medium text-slate-200 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {syncing ? 'Syncing...' : 'Refresh'}
              </button>
            )}

            <button
              type="button"
              onClick={() => lockConsole(undefined, true)}
              className="px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-[12px] font-medium text-rose-300 cursor-pointer transition-colors whitespace-nowrap"
            >
              Lock
            </button>
          </div>
        </div>

        {/* Clean Tab Bar */}
        <nav className="max-w-[1600px] mx-auto px-4 flex items-center gap-1 overflow-x-auto border-t border-[#161e2b]">
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`relative px-3 py-2.5 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active ? 'text-slate-50' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
                {t.key === 'issues' && liveIssueCount > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-rose-400 tabular-nums">
                    {liveIssueCount}
                  </span>
                )}
                {active && (
                  <span className="absolute left-3 right-3 bottom-0 h-[2px] rounded-full bg-cyan-400" />
                )}
              </button>
            );
          })}
          <div className="ml-auto hidden lg:flex items-center gap-3 text-[11px] text-slate-500 pl-4 shrink-0 whitespace-nowrap">
            <span>
              Redis: <span className={services.redisConnected ? 'text-emerald-400' : 'text-amber-400'}>{services.redisConnected ? 'Connected' : 'Fallback'}</span>
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span>
              DB: <span className={services.dbConfigured ? 'text-emerald-400' : 'text-rose-400'}>{services.dbConfigured ? 'Ready' : 'Off'}</span>
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span>
              Sentry: <span className={services.sentryApiConfigured ? 'text-emerald-400' : services.sentryDsnConfigured ? 'text-cyan-400' : 'text-slate-400'}>
                {services.sentryApiConfigured ? 'Synced' : services.sentryDsnConfigured ? 'Ingest only' : 'Local'}
              </span>
            </span>
          </div>
        </nav>
      </header>

      <main className="p-4 flex-1 space-y-4 max-w-[1600px] w-full mx-auto">
        {fetchError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-[12px] text-rose-300 flex items-center justify-between gap-2">
            <span>Telemetry error: {fetchError}</span>
            <button type="button" onClick={() => void loadActiveData()} className="underline font-medium cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {activeTab === 'issues' && (
          <DevIssuesView data={issuesData} onOpenLogs={() => setActiveTab('logs')} />
        )}

        {activeTab === 'overview' && (
          <>
            {!overviewData ? (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-[132px] rounded-xl border border-[#202938] bg-[#111722] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="API requests"
                      value={formatCompact(kpis.requests ?? 0)}
                      sub={`${range} window`}
                      data={series}
                      dataKey="requests"
                      color={DEV_COLORS.violet}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Pageviews"
                      value={formatCompact(kpis.windowPageviews ?? 0)}
                      sub={`${formatCompact(kpis.totalPageviews ?? 0)} total`}
                      data={series}
                      dataKey="pageviews"
                      color={DEV_COLORS.emerald}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Avg latency"
                      value={`${kpis.avgLatencyMs ?? 0}ms`}
                      sub={`p95: ${kpis.p95LatencyMs ?? 0}ms`}
                      data={series}
                      dataKey="avgLatencyMs"
                      color={DEV_COLORS.cyan}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Error rate"
                      value={`${kpis.errorRatePct ?? 0}%`}
                      sub={`${(kpis.s4xx || 0) + (kpis.s5xx || 0)} errors`}
                      data={series}
                      dataKey="errorRate"
                      color={DEV_COLORS.rose}
                    />
                  </div>

                  <DevPanel title="API success" subtitle={`${kpis.requests ?? 0} requests`} className="lg:col-span-2" bodyClassName="flex items-center justify-center py-2">
                    <RadialRingGauge
                      pct={kpis.successRatePct ?? 100}
                      centerValue={`${kpis.successRatePct ?? 100}%`}
                      centerLabel="2xx/3xx"
                      color={DEV_COLORS.cyan}
                      secondaryColor={DEV_COLORS.emerald}
                      size={94}
                      strokeWidth={8}
                    />
                  </DevPanel>

                  <DevPanel title="Traffic mix" subtitle="OK vs errors" className="lg:col-span-2" bodyClassName="p-2.5">
                    <div className="h-[88px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={series.slice(-16)} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                          <Tooltip content={<GrafanaTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                          <Bar dataKey="s2xx" name="2xx OK" fill={DEV_COLORS.emerald} radius={[2, 2, 0, 0]} />
                          <Bar dataKey="s4xx" name="4xx" fill={DEV_COLORS.amber} radius={[2, 2, 0, 0]} />
                          <Bar dataKey="s5xx" name="5xx" fill={DEV_COLORS.rose} radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <DevPanel
                    title="Connected viewers"
                    subtitle={`Peak ${watchdog.peakClients ?? 0} · Match rooms ${watchdog.activeMatchViewers ?? 0}`}
                    className="lg:col-span-4"
                  >
                    <div className="h-[195px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={series} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="gcViewersClean" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={DEV_COLORS.emerald} stopOpacity={0.32} />
                              <stop offset="100%" stopColor={DEV_COLORS.emerald} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                          <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip content={<GrafanaTooltip suffix=" sockets" />} />
                          <Area
                            type="monotone"
                            dataKey="viewers"
                            name="Connected sockets"
                            stroke={DEV_COLORS.emerald}
                            strokeWidth={2}
                            fill="url(#gcViewersClean)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Live sockets"
                    subtitle={`Scale cap ${maxVisitorScale}`}
                    className="lg:col-span-2"
                  >
                    <ArcVisitorGauge
                      value={liveConnectedClients}
                      max={maxVisitorScale}
                      label="Connected"
                      sublabel={`Peak ${watchdog.peakClients ?? 0}`}
                    />
                  </DevPanel>

                  <DevPanel
                    title="Server memory"
                    subtitle={`${mem.usedMb} / ${mem.totalMb} MiB · Swap ${mem.swapUsedMb}/${mem.swapTotalMb} MiB`}
                    meta={liveRamPct >= 85 ? 'High' : 'Nominal'}
                    metaTone={liveRamPct >= 85 ? 'rose' : 'emerald'}
                    className="lg:col-span-4"
                  >
                    <div className="h-[195px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={ramChartSeries} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="gcRamClean" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={DEV_COLORS.cyan} stopOpacity={0.28} />
                              <stop offset="100%" stopColor={DEV_COLORS.cyan} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                          <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
                          <Tooltip content={<GrafanaTooltip suffix="%" />} />
                          <Area
                            type="monotone"
                            dataKey="ramPct"
                            name="RAM used"
                            stroke={DEV_COLORS.cyan}
                            strokeWidth={2}
                            fill="url(#gcRamClean)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="RAM pressure"
                    subtitle="/proc/meminfo live"
                    className="lg:col-span-2"
                  >
                    <SpeedometerGauge
                      pct={liveRamPct}
                      label="RAM used"
                      detail={`${liveRamFreeMb} MiB free`}
                    />
                  </DevPanel>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-[#202938] bg-[#111722] divide-x divide-y lg:divide-y-0 divide-[#1b2432] overflow-hidden">
                  <div className="px-4 py-3.5">
                    <div className="text-[11px] text-slate-400">Process uptime</div>
                    <div className="font-mono text-[20px] font-semibold tabular-nums text-emerald-400 mt-1">
                      {formatUptime(issuesData?.topHealth?.uptimeSec ?? watchdog.uptimeSec ?? 0)}
                    </div>
                  </div>
                  <div className="px-4 py-3.5">
                    <div className="text-[11px] text-slate-400">New users (24h / 7d)</div>
                    <div className="font-mono text-[20px] font-semibold tabular-nums text-cyan-400 mt-1">
                      +{kpis.newUsers24h ?? 0} <span className="text-[13px] text-slate-500">/ +{kpis.newUsers7d ?? 0}</span>
                    </div>
                  </div>
                  <div className="px-4 py-3.5">
                    <div className="text-[11px] text-slate-400">Recent 5xx (5m)</div>
                    <div className={`font-mono text-[20px] font-semibold tabular-nums mt-1 ${(issuesData?.topHealth?.recent5xxCount ?? watchdog.recent5xxCount ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {issuesData?.topHealth?.recent5xxCount ?? watchdog.recent5xxCount ?? 0}
                    </div>
                  </div>
                  <div className="px-4 py-3.5">
                    <div className="text-[11px] text-slate-400">Registered users</div>
                    <div className="font-mono text-[20px] font-semibold tabular-nums text-slate-50 mt-1">
                      {formatCompact(kpis.totalUsers ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                  <DevPanel
                    title="Requests, pageviews and p95 latency"
                    subtitle={`Window: ${range}`}
                    className="xl:col-span-7"
                  >
                    <div className="h-[268px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={series} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={20} />
                          <YAxis yAxisId="left" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <YAxis yAxisId="right" orientation="right" tick={{ fill: DEV_COLORS.amber, fontSize: 10 }} axisLine={false} tickLine={false} unit="ms" />
                          <Tooltip content={<GrafanaTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                          <Bar yAxisId="left" dataKey="requests" name="API requests" fill={DEV_COLORS.cyan} radius={[3, 3, 0, 0]} maxBarSize={14} />
                          <Bar yAxisId="left" dataKey="pageviews" name="Pageviews" fill={DEV_COLORS.emerald} radius={[3, 3, 0, 0]} maxBarSize={14} />
                          <Line yAxisId="right" type="monotone" dataKey="p95LatencyMs" name="p95 latency (ms)" stroke={DEV_COLORS.amber} strokeWidth={2} dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel title="Most-used pages" subtitle="Anonymous views" className="xl:col-span-3">
                    {topPages.length === 0 ? (
                      <EmptyTelemetry label="No pageviews yet" hint="Visits across Gullycast populate this live." />
                    ) : (
                      <div className="space-y-3">
                        {topPages.slice(0, 6).map((p, idx) => {
                          const color = PAGE_BAR_COLORS[idx % PAGE_BAR_COLORS.length];
                          return (
                            <div key={p.path} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[12px]">
                                <span className="font-mono text-slate-200 truncate">{p.path}</span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                                  {p.count} <span className="text-slate-600">{p.sharePct}%</span>
                                </span>
                              </div>
                              <div className="h-1 w-full rounded-full bg-[#1b2432] overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.max(3, p.sharePct)}%`, backgroundColor: color }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </DevPanel>

                  <DevPanel title="HTTP status mix" subtitle={`${kpis.requests ?? 0} total`} className="xl:col-span-2">
                    {statusDonutData.length === 0 ? (
                      <EmptyTelemetry label="Idle" />
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full">
                        <div className="relative h-[132px] w-[132px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie data={statusDonutData} dataKey="value" nameKey="name" innerRadius={40} outerRadius={58} paddingAngle={2} stroke="#111722" strokeWidth={2}>
                                {statusDonutData.map((d) => (
                                  <Cell key={d.name} fill={d.color} />
                                ))}
                              </Pie>
                              <Tooltip content={<GrafanaTooltip />} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                            <span className="font-mono text-[14px] font-semibold text-slate-50">{formatCompact(kpis.requests ?? 0)}</span>
                            <span className="text-[9px] text-slate-500">Requests</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 font-mono text-[10px]">
                          {statusDonutData.map((d) => (
                            <span key={d.name} className="inline-flex items-center gap-1.5 text-slate-300 tabular-nums">
                              <span className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: d.color }} />
                              {d.name.split(' ')[0]}: {d.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </DevPanel>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                  <DevPanel
                    title="Endpoint latency scatter"
                    subtitle="Average vs p95 latency (bubble size = hits)"
                    className="xl:col-span-4"
                  >
                    {scatterData.length === 0 ? (
                      <EmptyTelemetry label="No endpoint samples" />
                    ) : (
                      <div className="h-[205px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                            <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" />
                            <XAxis type="number" dataKey="avgMs" name="Avg" unit="ms" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <YAxis type="number" dataKey="p95Ms" name="p95" unit="ms" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <ZAxis type="number" dataKey="count" range={[40, 240]} name="Hits" />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3', stroke: '#334155' }}
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const pt = payload[0]?.payload;
                                return (
                                  <div className="rounded-lg border border-[#2b374a] bg-[#0d131d]/95 px-3 py-2 text-[11px] font-mono shadow-xl">
                                    <div className="text-cyan-400 font-medium max-w-[240px] truncate">{pt.route}</div>
                                    <div className="text-slate-200 mt-1">Hits: {pt.count} · Errors: {pt.errors}</div>
                                    <div className="text-amber-400">Avg: {pt.avgMs}ms · p95: {pt.p95Ms}ms</div>
                                  </div>
                                );
                              }}
                            />
                            <Scatter name="Endpoints" data={scatterData} fill={DEV_COLORS.cyan} fillOpacity={0.8} />
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </DevPanel>

                  <DevPanel
                    title="Response status trend"
                    subtitle="2xx vs 4xx vs 5xx over time"
                    className="xl:col-span-4"
                  >
                    <div className="h-[205px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={22} />
                          <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip content={<GrafanaTooltip />} />
                          <Line type="monotone" dataKey="s2xx" name="2xx success" stroke={DEV_COLORS.emerald} strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="s4xx" name="4xx client" stroke={DEV_COLORS.amber} strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="s5xx" name="5xx server" stroke={DEV_COLORS.rose} strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Core reliability"
                    subtitle="API health and interval pulse"
                    className="xl:col-span-4"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-around gap-3 pt-1">
                        <RadialRingGauge
                          pct={kpis.successRatePct ?? 100}
                          centerValue={`${kpis.successRatePct ?? 100}%`}
                          centerLabel="API OK"
                          color={DEV_COLORS.cyan}
                          secondaryColor={DEV_COLORS.emerald}
                          size={104}
                          strokeWidth={8}
                          caption={`${kpis.s2xx ?? 0} healthy`}
                        />
                        <RadialRingGauge
                          pct={streamHealthPct}
                          centerValue={`${kpis.liveMatches ?? 0}/${kpis.totalMatches ?? 0}`}
                          centerLabel="Matches"
                          color={DEV_COLORS.violet}
                          secondaryColor={DEV_COLORS.cyan}
                          size={104}
                          strokeWidth={8}
                          caption={`${devices.reduce((a, b) => a + (b.count || 0), 0)} device pings`}
                        />
                      </div>
                      <DotMatrixPulse points={series} />
                    </div>
                  </DevPanel>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'traffic' && <TrafficView data={trafficData} />}
        {activeTab === 'errors' && <ErrorsSentryView data={errorsData} />}
        {activeTab === 'logs' && (
          <LiveLogsView
            data={logsData}
            level={logLevel}
            statusFilter={logStatus}
            query={logQuery}
            paused={logsPaused}
            isStreamLive={streamMode === 'live' && socketStatus === 'live'}
            onLevelChange={setLogLevel}
            onStatusChange={setLogStatus}
            onQueryChange={setLogQuery}
            onTogglePause={() => setLogsPaused((v) => !v)}
          />
        )}
        {activeTab === 'operations' && <OperationsView data={opsData} />}
        {activeTab === 'payment' && (
          <DevPaymentSettings
            apiBase={API_BASE}
            authToken={token}
            devToken={devToken}
            onAuthExpired={(msg) => lockConsole(msg)}
          />
        )}
        {activeTab === 'audit' && (
          <AuditView data={auditData} query={auditQuery} onQueryChange={setAuditQuery} />
        )}
      </main>
    </div>
  );
}
