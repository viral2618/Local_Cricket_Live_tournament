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
type RefreshMs = 0 | 30000 | 60000;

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
  { key: 'payment', label: 'Payment Setup' },
  { key: 'audit', label: 'Audit' },
];

const STATUS_RING_COLORS = {
  s2xx: DEV_COLORS.cyan,
  s3xx: DEV_COLORS.violet,
  s4xx: DEV_COLORS.amber,
  s5xx: DEV_COLORS.pink,
};

const PAGE_BAR_COLORS = [
  DEV_COLORS.cyan,
  DEV_COLORS.lime,
  DEV_COLORS.violet,
  DEV_COLORS.pink,
  DEV_COLORS.amber,
  DEV_COLORS.emerald,
  DEV_COLORS.sky,
  DEV_COLORS.orange,
];

function MiniSparkCard({
  title,
  value,
  sub,
  data,
  dataKey,
  color,
  badge,
}: {
  title: string;
  value: string;
  sub: string;
  data: any[];
  dataKey: string;
  color: string;
  badge?: string;
}) {
  const gradId = `spark_${dataKey}_${title.replace(/[^a-z0-9]/gi, '')}`;
  return (
    <section className="rounded-[4px] border border-[#303e52] bg-[#212a38] flex flex-col justify-between overflow-hidden min-w-0">
      <div className="px-3 pt-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#cbd5e1] truncate">{title}</span>
            {badge && (
              <span className="font-mono text-[8px] uppercase px-1 py-[1px] rounded-[2px] border border-[#3b4c64] text-[#94a3b8]">
                {badge}
              </span>
            )}
          </div>
          <div className="font-mono text-[22px] font-bold leading-tight tabular-nums text-[#f8fafc] mt-0.5">
            {value}
          </div>
          <div className="font-mono text-[10px] text-[#7a8ba3] truncate">{sub}</div>
        </div>
        <span className="h-2 w-2 rounded-full mt-1 shrink-0" style={{ backgroundColor: color }} />
      </div>
      <div className="h-[54px] w-full mt-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.38} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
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
  // Default Paused = 0% continuous background server load on mobile/desktop
  const [refreshMs, setRefreshMs] = useState<RefreshMs>(0);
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

  const lockConsole = useCallback((reason?: string, notifyServer = false) => {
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

  // Initial + filter-driven fetch when unlocked
  useEffect(() => {
    if (!gate.unlocked || !devToken) return;
    void loadActiveData();
  }, [gate.unlocked, devToken, activeTab, range, logLevel, logStatus, logQuery, auditQuery, loadActiveData]);

  // Auto-refresh timer (automatically pauses when browser tab is hidden)
  useEffect(() => {
    if (!gate.unlocked || !devToken || refreshMs <= 0) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (activeTab === 'logs' && logsPaused) return;
      void loadActiveData();
    }, refreshMs);
    return () => clearInterval(id);
  }, [gate.unlocked, devToken, refreshMs, activeTab, logsPaused, loadActiveData]);

  const series: any[] = overviewData?.series || [];
  const kpis = overviewData?.kpis || {};
  const watchdog = overviewData?.watchdog || {};
  const mem = watchdog.memory || { totalMb: 0, usedMb: 0, availableMb: 0, usedPct: 0, swapTotalMb: 0, swapUsedMb: 0, swapPct: 0 };
  const services = overviewData?.services || {};
  const endpoints: any[] = overviewData?.endpoints || [];
  const topPages: any[] = overviewData?.topPages || [];
  const devices: any[] = overviewData?.devices || [];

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

  // ── Double-Gate Auth Screens (Dark Slate Schematic Aesthetic) ──
  if (!_hasHydrated || gate.loading) {
    return (
      <div className="min-h-screen bg-[#151c26] text-[#e2e8f0] flex items-center justify-center p-6">
        <div className="font-mono text-[12px] tracking-[0.16em] uppercase text-cyan-300 animate-pulse">
          Verifying Developer Gate...
        </div>
      </div>
    );
  }

  if (!token || !isAuthenticated()) {
    return (
      <div className="min-h-screen bg-[#151c26] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="relative w-full max-w-[440px] rounded-[4px] border border-[#303e52] bg-[#212a38] p-6">
          <span className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-cyan-400" />
          <span className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-cyan-400" />
          <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-pink-400" />
          <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-pink-400" />
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#7a8ba3] border-b border-[#2b374b] pb-3">
            <span>GC_OBS // GATE 01</span>
            <span className="text-pink-400">LOCKED</span>
          </div>
          <h1 className="text-[20px] font-bold tracking-tight mt-4">Developer Command Center</h1>
          <p className="text-[12px] text-[#94a3b8] mt-2 leading-relaxed">
            This observability console is strictly restricted to the verified developer account and requires a secondary passcode unlock.
          </p>
          <div className="mt-5 flex items-center gap-3">
            <Link
              href="/login?next=/dev"
              className="flex-1 text-center rounded-[3px] border border-cyan-400/60 bg-cyan-400/15 hover:bg-cyan-400/25 py-2.5 font-mono text-[12px] font-semibold uppercase tracking-wider text-cyan-200 transition-colors"
            >
              Sign In With Developer Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!gate.configured) {
    return (
      <div className="min-h-screen bg-[#151c26] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="relative w-full max-w-[520px] rounded-[4px] border border-amber-400/40 bg-[#212a38] p-6 space-y-4">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-amber-300 border-b border-[#2b374b] pb-3">
            <span>GC_OBS // SETUP REQUIRED</span>
            <span>FAIL-CLOSED</span>
          </div>
          <h1 className="text-[19px] font-bold">Configure Double-Gate Secrets</h1>
          <p className="text-[12px] text-[#94a3b8] leading-relaxed">
            For security, the developer console stays locked until both required server environment variables are configured on your API server:
          </p>
          <div className="rounded-[3px] border border-[#2d3b50] bg-[#141b25] p-3 font-mono text-[11px] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300">DEVELOPER_EMAIL</span>
              <span className={gate.emailConfigured ? 'text-lime-300' : 'text-pink-400'}>
                {gate.emailConfigured ? 'CONFIGURED' : 'MISSING'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-cyan-300">DEVELOPER_PASSCODE</span>
              <span className={gate.passcodeConfigured ? 'text-lime-300' : 'text-pink-400'}>
                {gate.passcodeConfigured ? 'CONFIGURED' : 'MISSING'}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-[#7a8ba3] font-mono">
            Optional for live Sentry issues: SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT
          </p>
          <Link
            href="/home"
            className="inline-block rounded-[3px] border border-[#3a4b63] bg-[#18202c] hover:bg-[#232f40] px-4 py-2 font-mono text-[11px] text-[#e2e8f0]"
          >
            Back to App
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.isDeveloperEmail) {
    return (
      <div className="min-h-screen bg-[#151c26] text-[#f1f5f9] flex items-center justify-center p-4">
        <div className="relative w-full max-w-[440px] rounded-[4px] border border-pink-500/40 bg-[#212a38] p-6">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-pink-400 border-b border-[#2b374b] pb-3">
            403 // ACCESS DENIED
          </div>
          <h1 className="text-[19px] font-bold mt-4">Developer Only</h1>
          <p className="text-[12px] text-[#94a3b8] mt-2 leading-relaxed">
            Your signed-in account ({user?.email || 'unknown'}) is not authorized to access this observability console.
          </p>
          <Link
            href="/home"
            className="mt-5 inline-block rounded-[3px] border border-[#3a4b63] bg-[#18202c] hover:bg-[#232f40] px-4 py-2 font-mono text-[11px] text-[#e2e8f0]"
          >
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.unlocked || !devToken) {
    return (
      <div className="min-h-screen bg-[#151c26] text-[#f1f5f9] flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="relative w-full max-w-[440px] rounded-[4px] border border-[#303e52] bg-[#212a38] p-6 space-y-4"
        >
          <span className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l-2 border-t-2 border-cyan-400" />
          <span className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r-2 border-t-2 border-cyan-400" />
          <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-lime-400" />
          <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-lime-400" />

          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] border-b border-[#2b374b] pb-3">
            <span className="text-[#94a3b8]">GC_OBS // GATE 02</span>
            <span className="text-lime-300">EMAIL VERIFIED</span>
          </div>

          <div>
            <h1 className="text-[19px] font-bold tracking-tight">Unlock Telemetry Console</h1>
            <p className="font-mono text-[11px] text-[#7a8ba3] mt-1 truncate">
              {user?.email} · Read-only session (2h, memory-only)
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dev-passcode" className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#94a3b8]">
              Developer Passcode
            </label>
            <div className="relative">
              <input
                id="dev-passcode"
                type={showPass ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                autoComplete="off"
                autoFocus
                placeholder="Enter DEVELOPER_PASSCODE"
                className="w-full rounded-[3px] border border-[#3a4b63] bg-[#141b25] px-3 py-2.5 pr-16 font-mono text-[13px] text-[#f8fafc] placeholder:text-[#4e607a] focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] uppercase text-[#7a8ba3] hover:text-cyan-300 cursor-pointer"
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {unlockError && (
            <div className="rounded-[3px] border border-pink-500/40 bg-pink-500/10 px-3 py-2 font-mono text-[11px] text-pink-300">
              {unlockError}
            </div>
          )}

          <button
            type="submit"
            disabled={unlockBusy || !passcode.trim()}
            className="w-full rounded-[3px] border border-cyan-400/70 bg-cyan-400/20 hover:bg-cyan-400/30 disabled:opacity-50 py-2.5 font-mono text-[12px] font-semibold uppercase tracking-[0.1em] text-cyan-100 transition-colors cursor-pointer"
          >
            {unlockBusy ? 'Verifying...' : 'Unlock Read-Only Console'}
          </button>

          <div className="flex items-center justify-between pt-1 font-mono text-[10px] text-[#64748b]">
            <span>5 fails = 15m lockout</span>
            <Link href="/home" className="hover:text-[#cbd5e1]">Exit</Link>
          </div>
        </form>
      </div>
    );
  }

  // ── Authenticated Grafana Dark-Slate Command Center ──
  const expiresMins = devExpiresAt ? Math.max(0, Math.round((devExpiresAt - Date.now()) / 60000)) : 0;
  const maxVisitorScale = Math.max(20, Number(watchdog.peakClients || 0) * 2, Number(kpis.connectedClients || 0) + 10);
  const streamHealthPct =
    kpis.totalMatches > 0 ? Math.min(100, Math.round((Math.max(1, kpis.liveMatches + kpis.upcomingMatches) / kpis.totalMatches) * 100)) : 100;

  return (
    <div className="min-h-screen bg-[#151c26] text-[#f1f5f9] flex flex-col">
      {/* Sticky Grafana-Style Global Telemetry Toolbar */}
      <header className="sticky top-0 z-40 border-b border-[#2c3a4f] bg-[#19212e]/95 backdrop-blur-md">
        <div className="px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-[3px] border border-cyan-400/50 bg-[#121923] flex items-center justify-center shrink-0">
              <span className="h-2.5 w-2.5 rounded-[1px] bg-gradient-to-br from-cyan-400 via-lime-400 to-pink-500" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-[12px] font-bold tracking-[0.08em] uppercase text-[#f8fafc] truncate">
                  Gullycast Ops
                </span>
                <span className="hidden sm:inline-flex items-center px-1.5 py-[1px] rounded-[2px] border border-cyan-400/40 bg-cyan-400/10 font-mono text-[9px] uppercase tracking-[0.1em] text-cyan-300">
                  DEV CONSOLE
                </span>
                <span className="inline-flex items-center px-1.5 py-[1px] rounded-[2px] border border-lime-400/40 bg-lime-400/10 font-mono text-[9px] uppercase tracking-[0.1em] text-lime-300">
                  READ-ONLY
                </span>
              </div>
              <div className="font-mono text-[9px] text-[#64748b] truncate">
                {lastSyncedAt ? `Synced ${formatTimeShort(lastSyncedAt)}` : 'Initializing...'} · Lock in {expiresMins}m
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Time range selector (shown only on time-series views) */}
            {(activeTab === 'overview' || activeTab === 'traffic' || activeTab === 'errors') && (
              <div className="inline-flex items-center rounded-[2px] border border-[#303e52] bg-[#131a24] p-[2px]">
                {TIME_RANGES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2 py-1 font-mono text-[10px] rounded-[2px] cursor-pointer transition-colors ${
                      range === r
                        ? 'bg-[#2a3950] text-cyan-300 font-semibold'
                        : 'text-[#7a8ba3] hover:text-[#e2e8f0]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {/* Auto-refresh selector (default Paused for 0% continuous server load) */}
            {activeTab !== 'payment' && (
              <select
                value={String(refreshMs)}
                onChange={(e) => setRefreshMs(Number(e.target.value) as RefreshMs)}
                aria-label="Auto refresh interval"
                className="rounded-[2px] border border-[#303e52] bg-[#131a24] px-2 py-1 font-mono text-[10px] text-[#cbd5e1] focus:outline-none focus:border-cyan-400"
              >
                <option value="0">Manual (0% load)</option>
                <option value="30000">Auto: 30s</option>
                <option value="60000">Auto: 60s</option>
              </select>
            )}

            {activeTab !== 'payment' && (
              <button
                type="button"
                onClick={() => void loadActiveData()}
                disabled={syncing}
                className="px-2.5 py-1 rounded-[2px] border border-[#303e52] bg-[#131a24] hover:bg-[#222f42] font-mono text-[10px] text-cyan-300 cursor-pointer disabled:opacity-50"
              >
                {syncing ? '...' : 'Refresh'}
              </button>
            )}

            <button
              type="button"
              onClick={() => lockConsole(undefined, true)}
              className="px-2.5 py-1 rounded-[2px] border border-pink-500/40 bg-pink-500/10 hover:bg-pink-500/20 font-mono text-[10px] text-pink-300 cursor-pointer"
            >
              Lock
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <nav className="px-3 sm:px-4 flex items-center gap-1 overflow-x-auto border-t border-[#243042]">
          {TABS.map((t) => {
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`relative px-3 py-2 font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                  active ? 'text-cyan-300 font-semibold' : 'text-[#7a8ba3] hover:text-[#e2e8f0]'
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-gradient-to-r from-cyan-400 to-lime-400" />
                )}
              </button>
            );
          })}
          <div className="ml-auto hidden lg:flex items-center gap-2 font-mono text-[9px] text-[#64748b] pl-4 shrink-0">
            <span className="inline-flex items-center gap-1">
              <i className={`h-1.5 w-1.5 rounded-full ${services.redisConnected ? 'bg-lime-400' : 'bg-amber-400'}`} />
              {services.redisConnected ? 'REDIS LIVE' : 'MEM FALLBACK'}
            </span>
            <span className="inline-flex items-center gap-1">
              <i className={`h-1.5 w-1.5 rounded-full ${services.dbConfigured ? 'bg-cyan-400' : 'bg-pink-400'}`} />
              DB {services.dbConfigured ? 'OK' : 'OFF'}
            </span>
            <span className="inline-flex items-center gap-1">
              <i className={`h-1.5 w-1.5 rounded-full ${services.sentryApiConfigured ? 'bg-purple-400' : 'bg-slate-500'}`} />
              SENTRY {services.sentryApiConfigured ? 'SYNC' : 'LOGS ONLY'}
            </span>
          </div>
        </nav>
      </header>

      <main className="p-3 sm:p-4 flex-1 space-y-3 max-w-[1920px] w-full mx-auto">
        {fetchError && (
          <div className="rounded-[3px] border border-pink-500/40 bg-pink-500/10 px-3 py-2 font-mono text-[11px] text-pink-300 flex items-center justify-between gap-2">
            <span>Telemetry error: {fetchError}</span>
            <button type="button" onClick={() => void loadActiveData()} className="underline cursor-pointer">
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
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-[130px] rounded-[4px] border border-[#2c3a4f] bg-[#1e2735] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {/* ── ROW 1: Sparkline KPIs + Health Donut + Mini Histogram (matches primary reference top row) ── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="API Requests"
                      value={formatCompact(kpis.requests ?? 0)}
                      sub={`${range} window`}
                      data={series}
                      dataKey="requests"
                      color={DEV_COLORS.violet}
                      badge="HTTP"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Pageviews"
                      value={formatCompact(kpis.windowPageviews ?? 0)}
                      sub={`${formatCompact(kpis.totalPageviews ?? 0)} total`}
                      data={series}
                      dataKey="pageviews"
                      color={DEV_COLORS.lime}
                      badge="LIVE"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Avg Latency"
                      value={`${kpis.avgLatencyMs ?? 0}ms`}
                      sub={`p95: ${kpis.p95LatencyMs ?? 0}ms`}
                      data={series}
                      dataKey="avgLatencyMs"
                      color={DEV_COLORS.cyan}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <MiniSparkCard
                      title="Error Rate"
                      value={`${kpis.errorRatePct ?? 0}%`}
                      sub={`${(kpis.s4xx || 0) + (kpis.s5xx || 0)} errors`}
                      data={series}
                      dataKey="errorRate"
                      color={DEV_COLORS.pink}
                    />
                  </div>

                  {/* Health Ring Donut Card */}
                  <DevPanel title="API Success" subtitle={`${kpis.requests ?? 0} req`} className="lg:col-span-2" bodyClassName="flex items-center justify-center py-2">
                    <RadialRingGauge
                      pct={kpis.successRatePct ?? 100}
                      centerValue={`${kpis.successRatePct ?? 100}%`}
                      centerLabel="2xx/3xx"
                      color={DEV_COLORS.cyan}
                      secondaryColor={DEV_COLORS.lime}
                      size={98}
                      strokeWidth={9}
                    />
                  </DevPanel>

                  {/* Mini Dual Histogram Card */}
                  <DevPanel title="Traffic Mix" subtitle="Req vs Errors" className="lg:col-span-2" bodyClassName="p-2">
                    <div className="h-[92px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={series.slice(-16)} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                          <Tooltip content={<GrafanaTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                          <Bar dataKey="s2xx" name="2xx OK" fill={DEV_COLORS.amber} radius={[1, 1, 0, 0]} />
                          <Bar dataKey="s4xx" name="4xx" fill={DEV_COLORS.violet} radius={[1, 1, 0, 0]} />
                          <Bar dataKey="s5xx" name="5xx" fill={DEV_COLORS.pink} radius={[1, 1, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>
                </div>

                {/* ── ROW 2: Viewers Area Curve + Arc Gauge + EC2 RAM Area + Speedometer Gauge (reference mid row) ── */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <DevPanel
                    title="Connected Viewers & Concurrency"
                    subtitle={`Peak since boot: ${watchdog.peakClients ?? 0} · Live match rooms: ${watchdog.activeMatchViewers ?? 0}`}
                    badge="LIVE"
                    badgeTone="lime"
                    accent
                    className="lg:col-span-4"
                  >
                    <div className="h-[195px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={series} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="gcViewersLime" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={DEV_COLORS.lime} stopOpacity={0.42} />
                              <stop offset="100%" stopColor={DEV_COLORS.lime} stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                          <YAxis tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip content={<GrafanaTooltip suffix=" sockets" />} />
                          <Area
                            type="monotone"
                            dataKey="viewers"
                            name="Connected Sockets"
                            stroke={DEV_COLORS.lime}
                            strokeWidth={2.2}
                            fill="url(#gcViewersLime)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Current Active Viewers"
                    subtitle={`Scale cap ${maxVisitorScale}`}
                    accent
                    className="lg:col-span-2"
                  >
                    <ArcVisitorGauge
                      value={Number(kpis.connectedClients || 0)}
                      max={maxVisitorScale}
                      label="Socket Clients"
                      sublabel={`Peak ${watchdog.peakClients ?? 0}`}
                    />
                  </DevPanel>

                  <DevPanel
                    title="EC2 Server Memory"
                    subtitle={`${mem.usedMb} MiB / ${mem.totalMb} MiB · Swap ${mem.swapUsedMb}/${mem.swapTotalMb} MiB`}
                    badge={mem.usedPct >= 85 ? 'HIGH' : 'HEALTHY'}
                    badgeTone={mem.usedPct >= 85 ? 'pink' : 'cyan'}
                    className="lg:col-span-4"
                  >
                    <div className="h-[195px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={ramChartSeries} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="gcRamCyan" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={DEV_COLORS.cyan} stopOpacity={0.38} />
                              <stop offset="100%" stopColor={DEV_COLORS.emerald} stopOpacity={0.04} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                          <YAxis domain={[0, 100]} tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} unit="%" />
                          <Tooltip content={<GrafanaTooltip suffix="%" />} />
                          <Area
                            type="monotone"
                            dataKey="ramPct"
                            name="RAM Used"
                            stroke={DEV_COLORS.emerald}
                            strokeWidth={2}
                            fill="url(#gcRamCyan)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Memory Pressure"
                    subtitle="Live /proc/meminfo"
                    accent
                    className="lg:col-span-2"
                  >
                    <SpeedometerGauge
                      pct={Number(mem.usedPct || 0)}
                      label="RAM Load"
                      detail={`${mem.availableMb} MiB free`}
                    />
                  </DevPanel>
                </div>

                {/* ── 4-Tile Status Strip (reference horizontal metric bar) ── */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7a8ba3]">Process Uptime</div>
                    <div className="font-mono text-[19px] font-bold tabular-nums text-lime-300 mt-0.5">
                      {formatUptime(watchdog.uptimeSec || 0)}
                    </div>
                    <div className="h-[3px] w-full bg-[#161e2a] mt-2 rounded-[1px] overflow-hidden">
                      <div className="h-full bg-lime-400 w-full" />
                    </div>
                  </div>
                  <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7a8ba3]">New Users (24h / 7d)</div>
                    <div className="font-mono text-[19px] font-bold tabular-nums text-cyan-300 mt-0.5">
                      +{kpis.newUsers24h ?? 0} <span className="text-[12px] text-[#7a8ba3]">/ +{kpis.newUsers7d ?? 0}</span>
                    </div>
                    <div className="h-[3px] w-full bg-[#161e2a] mt-2 rounded-[1px] overflow-hidden">
                      <div className="h-full bg-cyan-400" style={{ width: `${Math.min(100, Math.max(8, (kpis.newUsers7d || 0) * 5))}%` }} />
                    </div>
                  </div>
                  <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7a8ba3]">Recent 5xx (5m)</div>
                    <div className={`font-mono text-[19px] font-bold tabular-nums mt-0.5 ${(watchdog.recent5xxCount || 0) > 0 ? 'text-pink-400' : 'text-emerald-300'}`}>
                      {watchdog.recent5xxCount ?? 0}
                    </div>
                    <div className="h-[3px] w-full bg-[#161e2a] mt-2 rounded-[1px] overflow-hidden">
                      <div
                        className={`h-full ${(watchdog.recent5xxCount || 0) > 0 ? 'bg-pink-400' : 'bg-emerald-400'}`}
                        style={{ width: (watchdog.recent5xxCount || 0) > 0 ? `${Math.min(100, watchdog.recent5xxCount * 20)}%` : '100%' }}
                      />
                    </div>
                  </div>
                  <div className="rounded-[4px] border border-[#303e52] bg-[#212a38] px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#7a8ba3]">Total Registered Users</div>
                    <div className="font-mono text-[19px] font-bold tabular-nums text-purple-300 mt-0.5">
                      {formatCompact(kpis.totalUsers ?? 0)}
                    </div>
                    <div className="h-[3px] w-full bg-[#161e2a] mt-2 rounded-[1px] overflow-hidden">
                      <div className="h-full bg-purple-400" style={{ width: '78%' }} />
                    </div>
                  </div>
                </div>

                {/* ── ROW 3: Combo Bar+Line Chart + Top Pages Bars + Status & Device Donuts ── */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                  <DevPanel
                    title="Requests, Pageviews & p95 Latency"
                    subtitle="Grouped cyan/lime bars with amber latency overlay"
                    badge={range.toUpperCase()}
                    badgeTone="cyan"
                    className="xl:col-span-7"
                  >
                    <div className="h-[270px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={series} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={20} />
                          <YAxis yAxisId="left" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <YAxis yAxisId="right" orientation="right" tick={{ fill: DEV_COLORS.amber, fontSize: 10 }} axisLine={false} tickLine={false} unit="ms" />
                          <Tooltip content={<GrafanaTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                          <Bar yAxisId="left" dataKey="requests" name="API Requests" fill={DEV_COLORS.cyan} radius={[2, 2, 0, 0]} maxBarSize={14} />
                          <Bar yAxisId="left" dataKey="pageviews" name="Pageviews" fill={DEV_COLORS.lime} radius={[2, 2, 0, 0]} maxBarSize={14} />
                          <Line yAxisId="right" type="monotone" dataKey="p95LatencyMs" name="p95 Latency (ms)" stroke={DEV_COLORS.amber} strokeWidth={2.2} dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Most-Used Pages"
                    subtitle="Top routes by anonymous views"
                    className="xl:col-span-3"
                  >
                    {topPages.length === 0 ? (
                      <EmptyTelemetry label="No pageviews yet" hint="Visits across Gullycast populate this live." />
                    ) : (
                      <div className="space-y-2.5">
                        {topPages.slice(0, 6).map((p, idx) => {
                          const color = PAGE_BAR_COLORS[idx % PAGE_BAR_COLORS.length];
                          return (
                            <div key={p.path} className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-mono text-[#e2e8f0] truncate">{p.path}</span>
                                <span className="font-mono tabular-nums text-[#94a3b8] shrink-0">
                                  {p.count} <span className="text-[#64748b]">{p.sharePct}%</span>
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-[2px] bg-[#161e2a] overflow-hidden">
                                <div className="h-full rounded-[2px]" style={{ width: `${Math.max(3, p.sharePct)}%`, backgroundColor: color }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </DevPanel>

                  <DevPanel title="HTTP Status Ring" subtitle={`${kpis.requests ?? 0} total`} className="xl:col-span-2">
                    {statusDonutData.length === 0 ? (
                      <EmptyTelemetry label="Idle" />
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full">
                        <div className="relative h-[136px] w-[136px]">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie data={statusDonutData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={60} paddingAngle={2} stroke="#151c26" strokeWidth={2}>
                                {statusDonutData.map((d) => (
                                  <Cell key={d.name} fill={d.color} />
                                ))}
                              </Pie>
                              <Tooltip content={<GrafanaTooltip />} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                            <span className="font-mono text-[15px] font-bold text-[#f8fafc]">{formatCompact(kpis.requests ?? 0)}</span>
                            <span className="font-mono text-[8px] uppercase text-[#7a8ba3]">REQ</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 font-mono text-[10px]">
                          {statusDonutData.map((d) => (
                            <span key={d.name} className="inline-flex items-center gap-1 text-[#cbd5e1]">
                              <i className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: d.color }} />
                              {d.name.split(' ')[0]}: {d.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </DevPanel>
                </div>

                {/* ── ROW 4: Endpoint Scatter + Multi-Line Trend + Twin Radial Rings + Dot Matrix ── */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                  <DevPanel
                    title="Endpoint Latency Scatter"
                    subtitle="Avg vs p95 latency across routes (bubble = hits)"
                    badge="LATENCY"
                    badgeTone="pink"
                    className="xl:col-span-4"
                  >
                    {scatterData.length === 0 ? (
                      <EmptyTelemetry label="No endpoint samples" />
                    ) : (
                      <div className="h-[205px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                            <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" />
                            <XAxis type="number" dataKey="avgMs" name="Avg" unit="ms" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <YAxis type="number" dataKey="p95Ms" name="p95" unit="ms" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} />
                            <ZAxis type="number" dataKey="count" range={[40, 260]} name="Hits" />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3', stroke: '#4c5f78' }}
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const pt = payload[0]?.payload;
                                return (
                                  <div className="rounded-[3px] border border-[#3e506b] bg-[#141b25]/95 px-2.5 py-2 text-[10px] font-mono shadow-xl">
                                    <div className="text-cyan-300 font-semibold max-w-[220px] truncate">{pt.route}</div>
                                    <div className="text-[#e2e8f0] mt-1">Hits: {pt.count} · Errors: {pt.errors}</div>
                                    <div className="text-amber-300">Avg: {pt.avgMs}ms · p95: {pt.p95Ms}ms</div>
                                  </div>
                                );
                              }}
                            />
                            <Scatter name="Endpoints" data={scatterData} fill={DEV_COLORS.pink} fillOpacity={0.85} />
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </DevPanel>

                  <DevPanel
                    title="Request & Error Multi-Line Trend"
                    subtitle="Live traffic resilience comparison"
                    className="xl:col-span-4"
                  >
                    <div className="h-[205px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                          <CartesianGrid stroke={DEV_COLORS.grid} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={22} />
                          <YAxis tick={{ fill: '#7a8ba3', fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip content={<GrafanaTooltip />} />
                          <Line type="monotone" dataKey="s2xx" name="2xx Success" stroke={DEV_COLORS.cyan} strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="s4xx" name="4xx Client" stroke={DEV_COLORS.amber} strokeWidth={2} dot={false} />
                          <Line type="monotone" dataKey="s5xx" name="5xx Server" stroke={DEV_COLORS.pink} strokeWidth={2} dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </DevPanel>

                  <DevPanel
                    title="Core Reliability Rings"
                    subtitle="API & match readiness"
                    accent
                    className="xl:col-span-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-around gap-3 pt-1">
                        <RadialRingGauge
                          pct={kpis.successRatePct ?? 100}
                          centerValue={`${kpis.successRatePct ?? 100}%`}
                          centerLabel="API OK"
                          color={DEV_COLORS.cyan}
                          secondaryColor={DEV_COLORS.sky}
                          size={108}
                          strokeWidth={10}
                          caption={`${kpis.s2xx ?? 0} healthy`}
                        />
                        <RadialRingGauge
                          pct={streamHealthPct}
                          centerValue={`${kpis.liveMatches ?? 0}/${kpis.totalMatches ?? 0}`}
                          centerLabel="Live Matches"
                          color={DEV_COLORS.violet}
                          secondaryColor={DEV_COLORS.pink}
                          size={108}
                          strokeWidth={10}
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
