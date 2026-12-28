'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuthStore } from '@/store/authStore';
import { appSocket } from '@/lib/appSocket';
import {
  BracketReadout,
  DEV_COLORS,
  DevPanel,
  EmptyTelemetry,
  PixelSignalMatrix,
  TimeRangeKey,
  downloadCsv,
  formatCompact,
  formatTimeShort,
  formatUptime,
} from './DevPanel';
import {
  ArcVisitorGauge,
  SegmentedClusterBar,
  SpeedometerGauge,
  WatchDialCluster,
} from './DevGauges';
import {
  BentoKpiRow,
  BubbleDistribution,
  CapsuleStackedChart,
  DitherSparkCard,
  MultiSeriesConfig,
  MultiSeriesStackedArea,
  StreamRibbonChart,
  ThermalStackedHistogram,
} from './DevTelemetryVisuals';
import {
  AuditView,
  ErrorsSentryView,
  LiveLogsView,
  OperationsView,
  TrafficView,
} from './DevViews';
import { DevIssuesView } from './DevIssuesView';
import { DevPaymentSettings } from './DevPaymentSettings';
import { DevPlayerClaimsPanel } from './DevPlayerClaimsPanel';

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const IS_PLACEHOLDER_API = /your-api\.up\.railway\.app|yourdomain\.com/i.test(RAW_API_URL);
const API_BASE = !IS_PLACEHOLDER_API && RAW_API_URL ? RAW_API_URL.replace(/\/+$/, '') : '';

type TabKey = 'issues' | 'overview' | 'traffic' | 'errors' | 'logs' | 'operations' | 'payment' | 'claims' | 'audit';
type StreamMode = 'live' | 'manual';
type SocketStatus = 'connecting' | 'live' | 'offline';
type HeroChartMode = 'area' | 'thermal' | 'capsule';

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
const TABS: Array<{ key: TabKey; label: string; short: string }> = [
  { key: 'issues', label: 'Issues', short: 'Issues' },
  { key: 'overview', label: 'Analytics', short: 'Charts' },
  { key: 'traffic', label: 'Traffic', short: 'Traffic' },
  { key: 'errors', label: 'Errors & Sentry', short: 'Errors' },
  { key: 'logs', label: 'Logs', short: 'Logs' },
  { key: 'operations', label: 'Matches & Ads', short: 'Ops' },
  { key: 'payment', label: 'Payments', short: 'Pay' },
  { key: 'claims', label: 'Claims', short: 'Claims' },
  { key: 'audit', label: 'Audit', short: 'Audit' },
];

const HERO_SERIES_CONFIG: MultiSeriesConfig[] = [
  { key: 's2xx', label: '2xx OK', color: '#ea580c' },
  { key: 'pageviews', label: 'Pageviews', color: '#06b6d4' },
  { key: 'viewers', label: 'Sockets', color: '#6366f1' },
  { key: 's4xx', label: '4xx Warn', color: '#dc2626' },
  { key: 's5xx', label: '5xx Fault', color: '#ec4899' },
];

const THERMAL_SERIES_CONFIG: MultiSeriesConfig[] = [
  { key: 's5xx', label: '5xx Fault', color: '#eab308' },
  { key: 's4xx', label: '4xx Client', color: '#f59e0b' },
  { key: 'pageviews', label: 'Pageviews', color: '#ea580c' },
  { key: 's2xx', label: '2xx OK', color: '#dc2626' },
];

const CAPSULE_SERIES_CONFIG: MultiSeriesConfig[] = [
  { key: 's2xx', label: '2xx OK', color: '#34d399' },
  { key: 'pageviews', label: 'Pageviews', color: '#27272a' },
  { key: 's4xx', label: '4xx/5xx', color: '#8b5cf6' },
];

function TabSvgIcon({ tab, active }: { tab: TabKey; active: boolean }) {
  const cls = `h-4 w-4 shrink-0 ${active ? 'text-amber-300' : 'text-zinc-500'}`;
  switch (tab) {
    case 'issues':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      );
    case 'overview':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 16V9m5 7V5m5 11v-4" />
        </svg>
      );
    case 'traffic':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 12h4l3-7 4 14 3-7h4" />
        </svg>
      );
    case 'errors':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 2l8 4v6c0 5.25-3.5 9.74-8 11-4.5-1.26-8-5.75-8-11V6l8-4z" />
        </svg>
      );
    case 'logs':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3m5 0h3M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
        </svg>
      );
    case 'operations':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
          <rect x="3" y="5" width="18" height="14" rx="2" />
        </svg>
      );
    case 'payment':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2z" />
        </svg>
      );
    case 'claims':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      );
    case 'audit':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={cls}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
  }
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

function computeHalfDelta(
  values: number[],
  mode: 'sum' | 'avg' = 'sum',
): { text: string; up: boolean } | null {
  if (values.length < 4) return null;
  const mid = Math.floor(values.length / 2);
  const first = values.slice(0, mid);
  const second = values.slice(mid);
  const calc = (arr: number[]) =>
    mode === 'avg'
      ? arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length)
      : arr.reduce((a, b) => a + b, 0);
  const prev = calc(first);
  const curr = calc(second);
  if (prev === 0 && curr === 0) return null;
  const diff = Math.round((curr - prev) * 10) / 10;
  return { text: formatCompact(Math.abs(diff)), up: diff >= 0 };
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
  const [heroMode, setHeroMode] = useState<HeroChartMode>('area');
  const [seriesVisible, setSeriesVisible] = useState<Record<string, boolean>>({
    s2xx: true,
    pageviews: true,
    viewers: true,
    s4xx: true,
    s5xx: true,
  });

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

  const handlePaymentAuthExpired = useCallback(
    (msg?: string) => lockConsole(msg),
    [lockConsole],
  );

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
    if (activeTab === 'payment' || activeTab === 'claims') return;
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

    socket.on('dev:health', (snapshot: any) => {
      if (!snapshot) return;
      setIssuesData(snapshot);
      setLastSyncedAt(new Date().toISOString());
    });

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
  const referrers: any[] = overviewData?.referrers || [];
  const liveIssueCount = Number(issuesData?.summary?.total ?? 0);

  const statusBubbleData = useMemo(() => {
    return [
      { name: '2xx OK', count: Number(kpis.s2xx || 0) },
      { name: '3xx Redir', count: Number(kpis.s3xx || 0) },
      { name: '4xx Client', count: Number(kpis.s4xx || 0) },
      { name: '5xx Fault', count: Number(kpis.s5xx || 0) },
    ].filter((x) => x.count > 0);
  }, [kpis.s2xx, kpis.s3xx, kpis.s4xx, kpis.s5xx]);

  const handleExportCsv = useCallback(() => {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    if (activeTab === 'overview' && series.length > 0) {
      downloadCsv(`gullycast-telemetry-${range}-${stamp}.csv`, series);
    } else if (activeTab === 'traffic' && (trafficData?.endpoints || []).length > 0) {
      downloadCsv(`gullycast-traffic-${range}-${stamp}.csv`, trafficData.endpoints);
    } else if (activeTab === 'errors' && (errorsData?.groups || []).length > 0) {
      downloadCsv(`gullycast-errors-${range}-${stamp}.csv`, errorsData.groups);
    } else if (activeTab === 'logs' && (logsData?.entries || []).length > 0) {
      downloadCsv(`gullycast-logs-${stamp}.csv`, logsData.entries);
    } else if (activeTab === 'operations' && (opsData?.matches || []).length > 0) {
      downloadCsv(`gullycast-operations-${stamp}.csv`, opsData.matches);
    } else if (activeTab === 'audit' && (auditData?.entries || []).length > 0) {
      downloadCsv(`gullycast-audit-${stamp}.csv`, auditData.entries);
    } else if (issuesData?.issues?.length > 0) {
      downloadCsv(`gullycast-issues-${stamp}.csv`, issuesData.issues);
    }
  }, [activeTab, range, series, trafficData, errorsData, logsData, opsData, auditData, issuesData]);

  // ── Double-Gate Auth Screens (Obsidian Console Style) ──
  if (!_hasHydrated || gate.loading) {
    return (
      <div className="min-h-screen bg-[#050507] text-zinc-300 flex items-center justify-center p-6">
        <div className="font-mono text-[12px] text-zinc-400">Verifying developer session...</div>
      </div>
    );
  }

  if (!token || !isAuthenticated()) {
    return (
      <div className="min-h-screen bg-[#050507] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[420px] rounded-xl border border-white/[0.1] bg-[#0b0c10] p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <PixelSignalMatrix activeCount={6} />
            <BracketReadout label="STATE" value="LOCKED" tone="rose" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-mono text-[20px] uppercase tracking-[0.08em] font-semibold text-zinc-50">
              Developer Console
            </h1>
            <p className="text-[13px] text-zinc-400 leading-relaxed">
              Restricted to the verified developer account and protected by a secondary passcode.
            </p>
          </div>
          <Link
            href="/login?next=/dev"
            className="block w-full text-center rounded-lg border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 py-2.5 text-[13px] font-semibold text-amber-200 transition-colors"
          >
            Sign in with developer account
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.configured) {
    return (
      <div className="min-h-screen bg-[#050507] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[500px] rounded-xl border border-white/[0.1] bg-[#0b0c10] p-6 space-y-4">
          <div className="flex items-center justify-between text-[12px] border-b border-white/[0.08] pb-3">
            <span className="font-mono font-medium text-zinc-200">SETUP REQUIRED</span>
            <BracketReadout label="GATE" value="FAIL-CLOSED" tone="amber" />
          </div>
          <h1 className="text-[19px] font-semibold text-zinc-50">Configure server secrets</h1>
          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Set both environment variables on your API server to unlock the console:
          </p>
          <div className="rounded-lg border border-white/[0.08] bg-[#06070a] p-3.5 font-mono text-[12px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-zinc-200">DEVELOPER_EMAIL</span>
              <span className={gate.emailConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                {gate.emailConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-200">DEVELOPER_PASSCODE</span>
              <span className={gate.passcodeConfigured ? 'text-emerald-400' : 'text-rose-400'}>
                {gate.passcodeConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
          </div>
          <p className="text-[12px] text-zinc-500">
            Optional Sentry variables: <span className="font-mono text-zinc-400">SENTRY_DSN, NEXT_PUBLIC_SENTRY_DSN, SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT</span>
          </p>
          <Link
            href="/home"
            className="inline-block rounded-lg border border-white/[0.12] bg-[#111218] hover:bg-[#191b22] px-4 py-2 text-[12px] font-medium text-zinc-200 transition-colors"
          >
            Back to app
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.isDeveloperEmail) {
    return (
      <div className="min-h-screen bg-[#050507] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-[420px] rounded-xl border border-white/[0.1] bg-[#0b0c10] p-6 space-y-4">
          <div className="font-mono text-[12px] text-rose-400 border-b border-white/[0.08] pb-3">403 · ACCESS DENIED</div>
          <h1 className="text-[19px] font-semibold text-zinc-50">Developer only</h1>
          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Your signed-in account ({user?.email || 'unknown'}) is not authorized to open this console.
          </p>
          <Link
            href="/home"
            className="inline-block rounded-lg border border-white/[0.12] bg-[#111218] hover:bg-[#191b22] px-4 py-2 text-[12px] font-medium text-zinc-200 transition-colors"
          >
            Return home
          </Link>
        </div>
      </div>
    );
  }

  if (!gate.unlocked || !devToken) {
    return (
      <div className="min-h-screen bg-[#050507] text-zinc-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-[440px] rounded-xl border border-white/[0.1] bg-[#0b0c10] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <PixelSignalMatrix activeCount={14} />
            <BracketReadout label="ID" value="VERIFIED" tone="emerald" />
          </div>

          <div className="space-y-1">
            <h1 className="font-mono text-[20px] uppercase tracking-[0.08em] font-semibold text-zinc-50">
              Gullycast Ops Unlock
            </h1>
            <p className="font-mono text-[11px] text-zinc-400 truncate">
              {user?.email} · Memory-only 2h single session
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dev-passcode" className="block font-mono text-[11px] uppercase tracking-wider text-zinc-400">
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
                placeholder="Enter passcode"
                className="w-full rounded-lg border border-white/[0.14] bg-[#06070a] px-3.5 py-2.5 pr-16 font-mono text-[13px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/70"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {unlockError && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
              {unlockError}
            </div>
          )}

          <button
            type="submit"
            disabled={unlockBusy || !passcode.trim()}
            className="w-full rounded-lg border border-amber-400/50 bg-amber-400/20 hover:bg-amber-400/30 disabled:opacity-40 py-2.5 text-[13px] font-semibold text-amber-100 transition-colors cursor-pointer"
          >
            {unlockBusy ? 'Verifying...' : 'Unlock Telemetry Console'}
          </button>

          <div className="flex items-center justify-between pt-1 font-mono text-[10px] text-zinc-500">
            <span>5 failed attempts lock for 15 minutes</span>
            <Link href="/home" className="hover:text-zinc-300">Exit</Link>
          </div>
        </form>
      </div>
    );
  }

  // ── Authenticated Real-Time Command Center (Img 5 + Img 1 Master Obsidian Shell) ──
  const expiresMins = devExpiresAt ? Math.max(0, Math.round((devExpiresAt - Date.now()) / 60000)) : 0;
  const maxVisitorScale = Math.max(
    20,
    Number(watchdog.peakClients || 0) * 2,
    Number(issuesData?.topHealth?.connectedClients ?? kpis.connectedClients ?? 0) + 10,
  );
  const streamHealthPct =
    kpis.totalMatches > 0 ? Math.min(100, Math.round(((Number(kpis.liveMatches || 0) + Number(kpis.upcomingMatches || 0)) / kpis.totalMatches) * 100)) : 0;
  const liveConnectedClients = Number(issuesData?.topHealth?.connectedClients ?? kpis.connectedClients ?? 0);
  const liveRamPct = Number(issuesData?.topHealth?.ramPct ?? mem.usedPct ?? 0);
  const liveRamUsedMb = Number(issuesData?.topHealth?.ramUsedMb ?? mem.usedMb ?? 0);
  const liveRamFreeMb = Number(issuesData?.topHealth?.ramAvailableMb ?? mem.availableMb ?? 0);

  const reqVals = series.map((p) => Number(p.requests || 0));
  const pvVals = series.map((p) => Number(p.pageviews || 0));
  const activePoints = series.filter((p) => Number(p.requests || 0) > 0);
  const latVals = series.map((p) => Number(p.avgLatencyMs || 0));
  const errRateSeries = series.map((p) => Number(p.errorRate || 0));

  const reqDelta = computeHalfDelta(reqVals, 'sum');
  const pvDelta = computeHalfDelta(pvVals, 'sum');
  const latDelta = computeHalfDelta(activePoints.map((p) => Number(p.avgLatencyMs || 0)), 'avg');
  const errDelta = computeHalfDelta(activePoints.map((p) => Number(p.errorRate || 0)), 'avg');

  const okRequestsTotal = Number(kpis.s2xx || 0) + Number(kpis.s3xx || 0);
  const errRequestsTotal = Number(kpis.s4xx || 0) + Number(kpis.s5xx || 0);

  return (
    <div className="min-h-screen bg-[#050507] text-zinc-100 flex">
      {/* Ultra-slim Left Icon Rail (matching Reference Img 5) */}
      <aside className="hidden lg:flex w-14 shrink-0 flex-col items-center justify-between py-3.5 border-r border-white/[0.07] bg-[#070709] sticky top-0 h-screen">
        <div className="flex flex-col items-center gap-3 w-full">
          <Link
            href="/home"
            title="Return to Gullycast"
            className="h-9 w-9 rounded-lg border border-amber-400/35 bg-amber-400/10 flex items-center justify-center text-amber-300 font-mono text-[12px] font-bold hover:bg-amber-400/20 transition-colors"
          >
            GC
          </Link>

          <div className="w-6 h-px bg-white/[0.08] my-1" />

          <nav className="flex flex-col items-center gap-1.5 w-full px-2">
            {TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  title={t.label}
                  className={`relative h-9 w-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'border border-amber-400/40 bg-amber-400/[0.12] text-amber-300'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]'
                  }`}
                >
                  <TabSvgIcon tab={t.key} active={active} />
                  {t.key === 'issues' && liveIssueCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-3.5 min-w-[14px] px-1 rounded-full bg-rose-500 text-[9px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                      {liveIssueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => lockConsole(undefined, true)}
          title="Lock console"
          className="h-9 w-9 rounded-lg border border-white/[0.08] bg-[#0b0c10] hover:border-rose-500/40 hover:text-rose-300 text-zinc-400 flex items-center justify-center cursor-pointer transition-colors"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </button>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar matching Img 5 — cleanly fits mobile 360px through 1540px+ without collisions */}
        <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070709]/92 backdrop-blur-md">
          <div className="max-w-[1540px] mx-auto px-3 sm:px-4 lg:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
            {/* Workspace Name + Live Status */}
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="flex items-center gap-2 shrink-0">
                <span className="h-6 w-6 rounded-md border border-amber-400/40 bg-amber-400/15 flex items-center justify-center font-mono text-[10px] font-bold text-amber-300">
                  GC
                </span>
                <span className="text-[13px] sm:text-[14px] font-semibold tracking-tight text-zinc-100 whitespace-nowrap">
                  Gullycast Ops
                </span>
              </div>
              <span className="hidden sm:inline text-zinc-700">|</span>
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono whitespace-nowrap">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    streamMode === 'live' && socketStatus === 'live'
                      ? 'bg-emerald-400'
                      : streamMode === 'live' && socketStatus === 'connecting'
                        ? 'bg-amber-400'
                        : 'bg-zinc-500'
                  }`}
                />
                <span className={streamMode === 'live' && socketStatus === 'live' ? 'text-emerald-400' : 'text-zinc-400'}>
                  {streamMode === 'live'
                    ? socketStatus === 'live'
                      ? 'LIVE'
                      : socketStatus === 'connecting'
                        ? 'SYNC'
                        : 'OFFLINE'
                    : 'MANUAL'}
                </span>
                <span className="hidden 2xl:inline text-zinc-700">·</span>
                <span className="hidden 2xl:inline text-zinc-500 tabular-nums">{lastSyncedAt ? formatTimeShort(lastSyncedAt) : 'INIT'}</span>
                <span className="hidden 2xl:inline text-zinc-700">·</span>
                <span className="hidden 2xl:inline text-zinc-500 tabular-nums">{expiresMins}m</span>
              </div>
            </div>

            {/* Centered Compact Pill Navigation Tabs (fit cleanly at 1280px+ without squeezing left/right controls) */}
            <nav className="hidden xl:flex items-center gap-0.5 min-w-0">
              {TABS.map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 2xl:px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'border border-amber-400/40 bg-amber-400/[0.12] text-amber-200'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="hidden 2xl:inline-flex">
                      <TabSvgIcon tab={t.key} active={active} />
                    </span>
                    <span>{t.short}</span>
                    {t.key === 'issues' && liveIssueCount > 0 && (
                      <span className="font-mono text-[10px] text-rose-400 tabular-nums">
                        {liveIssueCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Right Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden 2xl:flex items-center gap-2 mr-1 font-mono text-[10px] text-zinc-500">
                <span>Redis:{services.redisConnected ? <b className="text-emerald-400 font-normal">OK</b> : <b className="text-amber-400 font-normal">FB</b>}</span>
                <span>DB:{services.dbConfigured ? <b className="text-emerald-400 font-normal">OK</b> : <b className="text-rose-400 font-normal">OFF</b>}</span>
              </div>

              <button
                type="button"
                onClick={() => setStreamMode((m) => (m === 'live' ? 'manual' : 'live'))}
                className={`px-2 sm:px-2.5 py-1.5 rounded-lg border font-mono text-[10px] sm:text-[11px] cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  streamMode === 'live'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/[0.1] bg-[#0d0e13] text-zinc-300 hover:text-white'
                }`}
              >
                {streamMode === 'live' ? 'Live' : 'Manual'}
              </button>

              {activeTab !== 'payment' && activeTab !== 'claims' && (
                <button
                  type="button"
                  onClick={() => void loadActiveData()}
                  disabled={syncing}
                  className="px-2 sm:px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#0d0e13] hover:bg-white/[0.06] text-[11px] sm:text-[12px] font-medium text-zinc-200 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {syncing ? 'Sync...' : 'Refresh'}
                </button>
              )}

              <button
                type="button"
                onClick={() => lockConsole(undefined, true)}
                className="px-2 sm:px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] sm:text-[12px] font-medium text-rose-300 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                Lock
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Secondary Pill Bar */}
          <div className="xl:hidden border-t border-white/[0.06] px-3 sm:px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
            {TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'border border-amber-400/40 bg-amber-400/[0.12] text-amber-200'
                      : 'border border-white/[0.06] bg-[#0b0c10] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.key === 'issues' && liveIssueCount > 0 && (
                    <span className="font-mono text-[10px] text-rose-400 tabular-nums">{liveIssueCount}</span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="p-4 lg:p-6 flex-1 space-y-5 max-w-[1540px] w-full mx-auto">
          {fetchError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-[12px] text-rose-300 flex items-center justify-between gap-2">
              <span>Telemetry error: {fetchError}</span>
              <button type="button" onClick={() => void loadActiveData()} className="underline font-medium cursor-pointer">
                Retry
              </button>
            </div>
          )}

          {/* Contextual Subheader Bar (Img 5 + Img 1 Style) */}
          {(activeTab === 'overview' || activeTab === 'traffic' || activeTab === 'errors') && (
            <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
              <div>
                <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-zinc-50 leading-tight">
                  {activeTab === 'overview' ? 'Analytics & Telemetry' : activeTab === 'traffic' ? 'Traffic Analytics' : 'Errors & Sentry'}
                </h1>
                <div className="font-mono text-[11px] text-zinc-500 mt-1 flex items-center gap-2">
                  <span>Window: {range}</span>
                  <span aria-hidden="true">·</span>
                  <span>{overviewData?.labels?.app || issuesData?.labels?.app || 'gullycast-api'}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg border border-white/[0.09] bg-[#0b0c10]">
                  {TIME_RANGES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`px-2.5 py-1.5 font-mono text-[11px] rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                        range === r
                          ? 'bg-amber-400/15 text-amber-200 border border-amber-400/30 font-medium'
                          : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#0d0e13] hover:bg-white/[0.06] text-[12px] font-medium text-zinc-200 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-3.5 w-3.5 text-zinc-400">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                  </svg>
                  Export CSV
                </button>
              </div>
            </div>
          )}

          {activeTab === 'issues' && (
            <DevIssuesView data={issuesData} onOpenLogs={() => setActiveTab('logs')} />
          )}

          {activeTab === 'overview' && (
            <>
              {!overviewData ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    {[1, 2, 3, 4].map((n) => (
                      <div key={n} className="h-[124px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
                    ))}
                  </div>
                  <div className="h-[320px] rounded-xl border border-white/[0.08] bg-[#0b0c10] animate-pulse" />
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Img 1 Resource Overview Banner Strip */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#050507] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                      <PixelSignalMatrix activeCount={Math.min(18, Math.max(4, Math.round(liveRamPct / 5)))} />
                      <div className="font-mono text-[22px] sm:text-[26px] font-bold uppercase tracking-[0.16em] text-zinc-50 leading-none">
                        RESOURCE OVERVIEW
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-x-4 gap-y-1">
                      <BracketReadout label="Sockets" value={liveConnectedClients} tone="emerald" />
                      <BracketReadout label="Matches" value={`${kpis.liveMatches ?? 0}/${kpis.totalMatches ?? 0}`} tone="cyan" />
                      <BracketReadout label="Users" value={formatCompact(kpis.totalUsers ?? 0)} />
                      <BracketReadout label="Uptime" value={formatUptime(issuesData?.topHealth?.uptimeSec ?? watchdog.uptimeSec ?? 0)} tone="amber" />
                    </div>
                  </div>

                  {/* Img 5 Top 4-Card Bento KPI Row */}
                  <BentoKpiRow
                    totalRequests={Number(kpis.requests ?? 0)}
                    okCount={okRequestsTotal}
                    errCount={errRequestsTotal}
                    successPct={Number(kpis.successRatePct ?? 0)}
                    liveViewers={liveConnectedClients}
                    peakViewers={Number(watchdog.peakClients ?? 0)}
                    viewerBars={series.map((p) => Number(p.viewers || 0))}
                    avgLatencyMs={Number(kpis.avgLatencyMs ?? 0)}
                    p95LatencyMs={Number(kpis.p95LatencyMs ?? 0)}
                    ramPct={liveRamPct}
                    ramUsedMb={liveRamUsedMb}
                    ramFreeMb={liveRamFreeMb}
                  />

                  {/* Img 4 Halftone Bayer-Dithered Sparkline Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
                    <DitherSparkCard
                      title="API Requests"
                      value={formatCompact(kpis.requests ?? 0)}
                      delta={reqDelta?.text}
                      deltaUp={reqDelta ? reqDelta.up : true}
                      sub={`${range} interval`}
                      values={reqVals}
                      tone="cobalt"
                    />
                    <DitherSparkCard
                      title="Pageviews"
                      value={formatCompact(kpis.windowPageviews ?? 0)}
                      delta={pvDelta?.text}
                      deltaUp={pvDelta ? pvDelta.up : true}
                      sub={`${formatCompact(kpis.totalPageviews ?? 0)} total`}
                      values={pvVals}
                      tone="emerald"
                    />
                    <DitherSparkCard
                      title="Avg Latency"
                      value={`${kpis.avgLatencyMs ?? 0}ms`}
                      delta={latDelta ? `${latDelta.text}ms` : undefined}
                      deltaUp={latDelta ? !latDelta.up : true}
                      sub={`p95 tail: ${kpis.p95LatencyMs ?? 0}ms`}
                      values={latVals}
                      tone="violet"
                    />
                    <DitherSparkCard
                      title="Error Rate"
                      value={`${kpis.errorRatePct ?? 0}%`}
                      delta={errDelta ? `${errDelta.text}%` : undefined}
                      deltaUp={errDelta ? !errDelta.up : true}
                      sub={`${errRequestsTotal} failed of ${Number(kpis.requests ?? 0)} req`}
                      values={errRateSeries}
                      tone="crimson"
                    />
                  </div>

                  {/* Hero Centerpiece Panel (Switchable between Img 5 Stacked Area / Img 1 Thermal Bars / Img 7 Capsule Stack) */}
                  <DevPanel
                    kicker={`LIVE TELEMETRY · ${range.toUpperCase()} WINDOW`}
                    title="Traffic, Status & Viewer Breakdown"
                    rightSlot={
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Chart Mode Switcher */}
                        <div className="inline-flex items-center p-0.5 rounded-lg border border-white/[0.1] bg-[#07080b]">
                          {([
                            { id: 'area', label: 'Stacked Area' },
                            { id: 'thermal', label: 'Thermal Bars' },
                            { id: 'capsule', label: 'Capsule Stack' },
                          ] as Array<{ id: HeroChartMode; label: string }>).map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setHeroMode(m.id)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                                heroMode === m.id
                                  ? 'bg-amber-400/[0.18] text-amber-200 border border-amber-400/35'
                                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    }
                  >
                    {/* Checkmark / Bracket Legend Toggles matching Img 5 & Img 1 */}
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      {heroMode === 'area' &&
                        HERO_SERIES_CONFIG.map((s) => {
                          const on = seriesVisible[s.key] !== false;
                          return (
                            <button
                              key={s.key}
                              type="button"
                              onClick={() =>
                                setSeriesVisible((prev) => ({ ...prev, [s.key]: !on }))
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-all whitespace-nowrap ${
                                on
                                  ? 'text-zinc-100'
                                  : 'border-white/[0.06] bg-[#07080b] text-zinc-500 opacity-55'
                              }`}
                              style={
                                on
                                  ? {
                                      borderColor: `${s.color}66`,
                                      backgroundColor: `${s.color}1a`,
                                    }
                                  : undefined
                              }
                            >
                              <span
                                className="h-3 w-3 rounded-[3px] flex items-center justify-center text-[9px] font-bold text-black"
                                style={{ backgroundColor: on ? s.color : '#3f3f46' }}
                              >
                                {on ? '✓' : ''}
                              </span>
                              {s.label}
                            </button>
                          );
                        })}

                      {heroMode === 'thermal' &&
                        THERMAL_SERIES_CONFIG.map((s) => (
                          <BracketReadout
                            key={s.key}
                            label={s.label}
                            swatch={s.color}
                            active={seriesVisible[s.key] !== false}
                            onClick={() =>
                              setSeriesVisible((prev) => ({
                                ...prev,
                                [s.key]: prev[s.key] === false,
                              }))
                            }
                          />
                        ))}

                      {heroMode === 'capsule' &&
                        CAPSULE_SERIES_CONFIG.map((s) => (
                          <span
                            key={s.key}
                            className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-300 px-2 py-1"
                          >
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                            {s.label}
                          </span>
                        ))}
                    </div>

                    {heroMode === 'area' && (
                      <MultiSeriesStackedArea
                        data={series}
                        series={HERO_SERIES_CONFIG}
                        visibleKeys={seriesVisible}
                        height={256}
                      />
                    )}
                    {heroMode === 'thermal' && (
                      <ThermalStackedHistogram
                        data={series}
                        series={THERMAL_SERIES_CONFIG}
                        visibleKeys={seriesVisible}
                        height={256}
                      />
                    )}
                    {heroMode === 'capsule' && (
                      <CapsuleStackedChart
                        data={series.slice(-42)}
                        series={CAPSULE_SERIES_CONFIG}
                        height={256}
                      />
                    )}
                  </DevPanel>

                  {/* Middle Row: Balanced 6+6 Split (Img 6 Stream Ribbon + Route Table | Img 2 Watch Dials + Img 3 Gauges) */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                    <DevPanel
                      title="Traffic Flow & Route Breakdown"
                      subtitle="Smooth throughput stream & top endpoints"
                      className="xl:col-span-6"
                    >
                      <div className="space-y-4">
                        <StreamRibbonChart
                          points={series}
                          primaryKey="requests"
                          secondaryKey="pageviews"
                          height={196}
                        />
                        <div className="border-t border-white/[0.07] pt-3">
                          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500 pb-2">
                            <span>Top active routes</span>
                            <span>Hits · Errors · Avg</span>
                          </div>
                          {endpoints.length === 0 ? (
                            <div className="py-3 text-center font-mono text-[11px] text-zinc-500">
                              No endpoint hits in this window
                            </div>
                          ) : (
                            <div className="divide-y divide-white/[0.06]">
                              {endpoints.slice(0, 4).map((ep) => (
                                <div key={ep.route} className="py-2 flex items-center justify-between gap-3 text-[12px]">
                                  <span className="font-mono text-zinc-200 truncate">{ep.route}</span>
                                  <span className="font-mono text-[11px] tabular-nums shrink-0 text-zinc-300">
                                    <span className="text-emerald-400">{ep.count.toLocaleString('en-IN')}</span>
                                    <span className="text-zinc-600 mx-1.5">·</span>
                                    <span className={ep.errors > 0 ? 'text-rose-400' : 'text-zinc-500'}>{ep.errors} err</span>
                                    <span className="text-zinc-600 mx-1.5">·</span>
                                    <span className="text-zinc-400">{ep.avgMs}ms</span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </DevPanel>

                    <DevPanel
                      title="System & Cluster Meters"
                      subtitle="Watch telemetry rings & radial load gauges"
                      className="xl:col-span-6"
                    >
                      <div className="space-y-4">
                        <WatchDialCluster
                          apiOkPct={Number(kpis.requests || 0) > 0 ? Number(kpis.successRatePct ?? 100) : 100}
                          apiReqCount={Number(kpis.requests ?? 0)}
                          ramPct={liveRamPct}
                          ramDetail={`${liveRamUsedMb}/${mem.totalMb || 0} MiB`}
                          matchPct={streamHealthPct}
                          matchValue={`${kpis.liveMatches ?? 0}/${kpis.totalMatches ?? 0}`}
                          matchCaption={`${devices.reduce((a, b) => a + (b.count || 0), 0)} device pings`}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div className="rounded-xl border border-white/[0.06] bg-[#06070a] p-3">
                            <ArcVisitorGauge
                              value={liveConnectedClients}
                              max={maxVisitorScale}
                              label="Live sockets"
                              sublabel={`Peak ${watchdog.peakClients ?? 0}`}
                            />
                          </div>
                          <div className="rounded-xl border border-white/[0.06] bg-[#06070a] p-3">
                            <SpeedometerGauge
                              pct={liveRamPct}
                              label="RAM pressure"
                              detail={`${liveRamFreeMb} MiB free`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <SegmentedClusterBar
                            label="Socket Load"
                            valueText={`${liveConnectedClients} / ${maxVisitorScale}`}
                            badgeNumber={kpis.liveMatches ?? 0}
                            pct={(liveConnectedClients / maxVisitorScale) * 100}
                            tone="emerald"
                            modeTag={streamMode === 'live' ? 'LIVE' : 'MAN'}
                          />
                          <SegmentedClusterBar
                            label="Tail Latency"
                            valueText={`${mem.swapPct ?? 0}% swap · ${kpis.p95LatencyMs ?? 0}ms`}
                            badgeNumber={Math.round(kpis.p95LatencyMs ?? 0)}
                            pct={Math.min(100, ((kpis.p95LatencyMs ?? 0) / 1500) * 100)}
                            tone={(kpis.p95LatencyMs ?? 0) >= 800 ? 'rose' : 'cobalt'}
                            modeTag={range.toUpperCase()}
                          />
                        </div>
                      </div>
                    </DevPanel>
                  </div>

                  {/* Bottom Row: Img 5 Top Performers + Img 7 Proportional Reaction Bubbles */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <DevPanel
                      title="Top Performers & Active Routes"
                      subtitle={`Most-hit routes & pages · ${range}`}
                      className="xl:col-span-7"
                    >
                      {endpoints.length === 0 && topPages.length === 0 ? (
                        <EmptyTelemetry label="No route samples yet" hint="Incoming API traffic & pageviews appear here." />
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {(endpoints.length > 0
                            ? endpoints.slice(0, 6).map((ep) => ({
                                title: ep.route,
                                metric: `${ep.count.toLocaleString('en-IN')} hits`,
                                sub: `${ep.avgMs}ms avg · ${ep.p95Ms}ms p95`,
                              }))
                            : topPages.slice(0, 6).map((pg) => ({
                                title: pg.path,
                                metric: `${pg.count.toLocaleString('en-IN')} views`,
                                sub: `${pg.sharePct}% share`,
                              }))
                          ).map((item, idx) => (
                            <div
                              key={`${item.title}-${idx}`}
                              className="rounded-lg border border-white/[0.08] bg-[#07080b] p-3 flex items-start gap-2.5 hover:border-white/[0.18] transition-colors"
                            >
                              <span className="h-5 w-5 rounded-[4px] bg-amber-400/[0.18] border border-amber-400/40 text-amber-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="font-mono text-[11px] font-medium text-zinc-100 truncate">
                                  {item.title}
                                </div>
                                <div className="font-mono text-[11px] text-emerald-400 mt-1 tabular-nums">
                                  {item.metric}
                                </div>
                                <div className="font-mono text-[10px] text-zinc-500 truncate tabular-nums">
                                  {item.sub}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </DevPanel>

                    <DevPanel
                      title="Distribution & Traffic Mix"
                      subtitle="Proportional share bubbles"
                      className="xl:col-span-5"
                    >
                      <BubbleDistribution
                        items={
                          statusBubbleData.length > 0
                            ? statusBubbleData
                            : devices.length > 0
                              ? devices
                              : referrers
                        }
                        emptyLabel="Waiting for HTTP or pageview samples"
                      />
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
              onAuthExpired={handlePaymentAuthExpired}
            />
          )}
          {activeTab === 'claims' && (
            <DevPlayerClaimsPanel authToken={token || undefined} devToken={devToken} />
          )}
          {activeTab === 'audit' && (
            <AuditView data={auditData} query={auditQuery} onQueryChange={setAuditQuery} />
          )}
        </main>
      </div>
    </div>
  );
}
