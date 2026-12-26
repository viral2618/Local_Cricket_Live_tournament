import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

export type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';
export type LogLevel = 'info' | 'warn' | 'error';
export type IssuePriority = 'High' | 'Medium' | 'Low';

export interface TelemetryLabels {
  app: string;
  env: 'production' | 'test';
  version: string;
}

export interface StructuredLogEntry {
  id: string;
  ts: string;
  epochMs: number;
  level: LogLevel;
  source: 'http' | 'system' | 'error';
  method?: string;
  route: string;
  status?: number;
  durationMs?: number;
  message: string;
  requestId?: string;
  labels: TelemetryLabels;
}

export interface ChangeEvent {
  id: string;
  ts: string;
  epochMs: number;
  kind: 'deploy' | 'config' | 'restart' | 'rule';
  title: string;
  detail: string;
  labels: TelemetryLabels;
}

export interface IssueTimelineStep {
  ts: string;
  stage: 'change' | 'event' | 'impact';
  title: string;
  detail: string;
}

export interface TelemetryIssue {
  id: string;
  kind: 'rule' | 'error_group';
  priority: IssuePriority;
  title: string;
  route: string;
  status?: number;
  count: number;
  affectedUsersApprox: number;
  sinceTs: string;
  sinceEpochMs: number;
  lastSeenTs: string;
  lastSeenEpochMs: number;
  probableCause: string; // Always phrased with "Probable cause:"
  nextStep: string;
  labels: TelemetryLabels;
  timeline: IssueTimelineStep[];
}

interface RouteAgg {
  count: number;
  errors: number;
  latencySum: number;
  maxLatency: number;
  samples: number[];
}

interface BucketData {
  ts: number;
  requests: number;
  s2xx: number;
  s3xx: number;
  s4xx: number;
  s5xx: number;
  latencySumMs: number;
  latencyCount: number;
  latencySamples: number[];
  pageviews: number;
  viewersPeak: number;
  ramPctMax: number;
  routes: Record<string, RouteAgg>;
}

interface ErrorGroup {
  signature: string;
  route: string;
  method: string;
  status: number;
  count: number;
  firstSeen: number;
  lastSeen: number;
  sampleMessage: string;
  affectedHashes: Set<string>;
}

// ── Consistent labels attached to every event, log, change, and issue ──
const RAW_ENV = String(process.env.APP_ENV || process.env.NODE_ENV || 'test').toLowerCase();
const CURRENT_ENV: 'production' | 'test' = RAW_ENV === 'production' ? 'production' : 'test';
const BOOT_VERSION = String(
  process.env.APP_VERSION ||
    process.env.GIT_SHA ||
    process.env.GITHUB_SHA ||
    process.env.RENDER_GIT_COMMIT ||
    '',
)
  .trim()
  .slice(0, 24);
const BOOT_EPOCH_MS = Date.now();
const SHORT_BOOT_TAG = BOOT_VERSION || `build-${new Date(BOOT_EPOCH_MS).toISOString().slice(5, 16).replace(/[-T:]/g, '')}`;

export const APP_LABELS: TelemetryLabels = {
  app: 'gullycast-api',
  env: CURRENT_ENV,
  version: SHORT_BOOT_TAG,
};

// Lightweight memory limits for near-0% RAM & CPU overhead 24/7
const MAX_LOG_ENTRIES = 350;
const MAX_MIN_BUCKETS = 360; // 6 hours
const MAX_HOUR_BUCKETS = 168; // 7 days
const MAX_LATENCY_SAMPLES = 32;
const MAX_ROUTE_SAMPLES = 16;
const MAX_ROUTES_PER_BUCKET = 40;
const MAX_ERROR_GROUPS = 80;
const MAX_AFFECTED_HASHES = 200;
const MAX_CHANGE_EVENTS = 30;
const HEALTH_SALT = crypto.randomBytes(12).toString('hex');

const RULE_THRESHOLDS = {
  errorRate5mPct: 5,
  errorRate5mMinReq: 8,
  healthFailStreak: 3,
  scoreStaleSec: 30,
  p95Latency5mMs: 1500,
  ramWarnPct: 85,
  ramHighPct: 92,
  swapWarnPct: 60,
} as const;

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_NUM_RE = /\/(\d{2,})(?=\/|$)/g;
const LONG_TOKEN_RE = /\/([A-Za-z0-9_-]{24,})(?=\/|$)/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_RE = /Bearer\s+[A-Za-z0-9._-]+/gi;
const SECRET_KV_RE = /(token|secret|password|passcode|authorization|cookie|key|signature|utr)=([^&\s]+)/gi;
const UTR_RE = /\b\d{12,22}\b/g;

const ALLOWED_PAGE_PREFIXES = [
  '/',
  '/home',
  '/matches',
  '/match',
  '/turfs',
  '/nearby',
  '/leaderboard',
  '/chat',
  '/alerts',
  '/assignments',
  '/profile',
  '/login',
  '/admin',
  '/simulator',
  '/privacy',
  '/terms',
  '/verify-email',
  '/reset-password',
];

const logBuffer: StructuredLogEntry[] = [];
const minuteBuckets = new Map<number, BucketData>();
const hourBuckets = new Map<number, BucketData>();
const errorGroups = new Map<string, ErrorGroup>();
const changeEvents: ChangeEvent[] = [];
const liveMatchLastScoreAt = new Map<string, number>();

let consecutiveHealthFails = 0;
let lastHealthFailAt = 0;
let lastHealthFailDetail = '';
let normal2xxCounter = 0;
let samplerTimer: ReturnType<typeof setInterval> | null = null;
let fullLogCapture = false;
let logListener: ((entry: StructuredLogEntry) => void) | null = null;
let pageviewListener: (() => void) | null = null;

export function setTelemetryEventListeners(listeners: {
  onLog?: (entry: StructuredLogEntry) => void;
  onPageview?: () => void;
}) {
  logListener = listeners.onLog || null;
  pageviewListener = listeners.onPageview || null;
}

export function setFullLogCapture(enabled: boolean) {
  fullLogCapture = Boolean(enabled);
}

// Record boot/deploy event automatically once at process start
function seedBootEvent() {
  if (changeEvents.length > 0) return;
  changeEvents.push({
    id: `boot-${BOOT_EPOCH_MS.toString(36)}`,
    ts: new Date(BOOT_EPOCH_MS).toISOString(),
    epochMs: BOOT_EPOCH_MS,
    kind: BOOT_VERSION ? 'deploy' : 'restart',
    title: BOOT_VERSION ? `Deploy live (${SHORT_BOOT_TAG})` : `Server start (${SHORT_BOOT_TAG})`,
    detail: `${APP_LABELS.app} started in ${APP_LABELS.env} mode`,
    labels: APP_LABELS,
  });
}
seedBootEvent();

interface PageviewStore {
  byPath: Map<string, number>;
  byDevice: Map<string, number>;
  byTheme: Map<string, number>;
  byReferrer: Map<string, number>;
  hourlyByDay: Map<string, number>;
  total: number;
}

const pageviews: PageviewStore = {
  byPath: new Map(),
  byDevice: new Map(),
  byTheme: new Map(),
  byReferrer: new Map(),
  hourlyByDay: new Map(),
  total: 0,
};

function createEmptyBucket(ts: number): BucketData {
  return {
    ts,
    requests: 0,
    s2xx: 0,
    s3xx: 0,
    s4xx: 0,
    s5xx: 0,
    latencySumMs: 0,
    latencyCount: 0,
    latencySamples: [],
    pageviews: 0,
    viewersPeak: 0,
    ramPctMax: 0,
    routes: {},
  };
}

export function parseTimeRange(raw: unknown, fallback: TimeRangeKey = '1h'): TimeRangeKey {
  const s = String(raw || '').trim().toLowerCase();
  if (s === '15m' || s === '1h' || s === '6h' || s === '24h' || s === '7d') return s;
  return fallback;
}

export function redactSensitive(input: unknown, maxLen = 240): string {
  const raw = String(input ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(BEARER_RE, 'Bearer [redacted]')
    .replace(SECRET_KV_RE, '$1=[redacted]')
    .replace(EMAIL_RE, '[email]')
    .replace(UTR_RE, '[ref]')
    .trim();
  return raw.length > maxLen ? `${raw.slice(0, maxLen)}...` : raw;
}

export function normalizeRoute(rawPath: string): string {
  const noQuery = String(rawPath || '/').split('?')[0].split('#')[0] || '/';
  const collapsed = noQuery
    .replace(/\/{2,}/g, '/')
    .replace(UUID_RE, ':id')
    .replace(LONG_NUM_RE, '/:id')
    .replace(LONG_TOKEN_RE, '/:token');
  const trimmed = collapsed.length > 1 && collapsed.endsWith('/') ? collapsed.slice(0, -1) : collapsed;
  return trimmed.slice(0, 96) || '/';
}

export function normalizePagePath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  const norm = normalizeRoute(rawPath.trim());
  if (!norm.startsWith('/')) return null;
  if (norm.startsWith('/dev') || norm.startsWith('/api') || norm.startsWith('/_next') || norm.startsWith('/auth/')) {
    return null;
  }
  const allowed = ALLOWED_PAGE_PREFIXES.some((prefix) =>
    prefix === '/' ? norm === '/' : norm === prefix || norm.startsWith(`${prefix}/`),
  );
  if (!allowed) return null;
  if (/^\/match\/[^/]+\/watch$/.test(norm)) return '/match/:id/watch';
  if (/^\/match\/[^/]+\/score$/.test(norm)) return '/match/:id/score';
  if (/^\/match\/[^/]+\/summary$/.test(norm)) return '/match/:id/summary';
  if (/^\/match\/[^/]+$/.test(norm)) return '/match/:id';
  if (/^\/turfs\/[^/]+$/.test(norm)) return '/turfs/:id';
  return norm;
}

function getMinuteKey(nowMs: number): number {
  return Math.floor(nowMs / 60_000) * 60_000;
}

function getHourKey(nowMs: number): number {
  return Math.floor(nowMs / 3_600_000) * 3_600_000;
}

function pruneBuckets(map: Map<number, BucketData>, maxEntries: number) {
  if (map.size <= maxEntries) return;
  const oldest = map.keys().next().value;
  if (oldest !== undefined) map.delete(oldest);
}

function ensureBucket(map: Map<number, BucketData>, key: number, maxEntries: number): BucketData {
  let b = map.get(key);
  if (!b) {
    b = createEmptyBucket(key);
    map.set(key, b);
    pruneBuckets(map, maxEntries);
  }
  return b;
}

const sampleWriteIdx = new WeakMap<number[], number>();
function recordSample(arr: number[], value: number, maxLen: number) {
  if (arr.length < maxLen) {
    arr.push(value);
    return;
  }
  const idx = sampleWriteIdx.get(arr) ?? 0;
  arr[idx] = value;
  sampleWriteIdx.set(arr, (idx + 1) % maxLen);
}

function hashVisitor(req: Request): string {
  const raw = `${req.ip || ''}|${String(req.headers['user-agent'] || '').slice(0, 64)}|${HEALTH_SALT}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8);
}

function computePercentile(samples: number[], p: number): number {
  if (!samples || samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

export function recordChangeEvent(input: {
  kind: ChangeEvent['kind'];
  title: string;
  detail: string;
}) {
  const now = Date.now();
  changeEvents.unshift({
    id: `chg-${now.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    ts: new Date(now).toISOString(),
    epochMs: now,
    kind: input.kind,
    title: redactSensitive(input.title, 100),
    detail: redactSensitive(input.detail, 200),
    labels: APP_LABELS,
  });
  if (changeEvents.length > MAX_CHANGE_EVENTS) changeEvents.length = MAX_CHANGE_EVENTS;
}

export function recordLiveScoreActivity(matchId: string) {
  if (!matchId) return;
  liveMatchLastScoreAt.set(matchId, Date.now());
  if (liveMatchLastScoreAt.size > 100) {
    const cutoff = Date.now() - 6 * 3_600_000;
    for (const [k, v] of liveMatchLastScoreAt) {
      if (v < cutoff) liveMatchLastScoreAt.delete(k);
    }
  }
}

export function recordHealthCheckResult(ok: boolean, detail?: string) {
  if (ok) {
    consecutiveHealthFails = 0;
    lastHealthFailDetail = '';
    return;
  }
  consecutiveHealthFails += 1;
  lastHealthFailAt = Date.now();
  lastHealthFailDetail = redactSensitive(detail || 'Health check failed', 140);
}

function trackErrorGroup(
  route: string,
  method: string,
  status: number,
  message: string,
  epochMs: number,
  visitorHash?: string,
) {
  const sig = `${method}:${route}:${status}`;
  const existing = errorGroups.get(sig);
  if (existing) {
    existing.count += 1;
    existing.lastSeen = epochMs;
    if (message) existing.sampleMessage = message;
    if (visitorHash && existing.affectedHashes.size < MAX_AFFECTED_HASHES) {
      existing.affectedHashes.add(visitorHash);
    }
    return;
  }

  const hashes = new Set<string>();
  if (visitorHash) hashes.add(visitorHash);
  errorGroups.set(sig, {
    signature: sig,
    route,
    method,
    status,
    count: 1,
    firstSeen: epochMs,
    lastSeen: epochMs,
    sampleMessage: message,
    affectedHashes: hashes,
  });

  if (errorGroups.size > MAX_ERROR_GROUPS) {
    let oldestKey = '';
    let oldestTs = Infinity;
    for (const [k, v] of errorGroups) {
      if (v.lastSeen < oldestTs) {
        oldestTs = v.lastSeen;
        oldestKey = k;
      }
    }
    if (oldestKey) errorGroups.delete(oldestKey);
  }
}

export function pushLog(
  entry: Omit<StructuredLogEntry, 'id' | 'ts' | 'epochMs' | 'labels'> & {
    epochMs?: number;
    visitorHash?: string;
  },
): void {
  const epochMs = entry.epochMs ?? Date.now();
  const route = normalizeRoute(entry.route || '/system');
  const method = entry.method ? entry.method.toUpperCase().slice(0, 12) : undefined;
  const message = redactSensitive(entry.message, 240);

  const item: StructuredLogEntry = {
    id: `${epochMs.toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    ts: new Date(epochMs).toISOString(),
    epochMs,
    level: entry.level,
    source: entry.source,
    ...(method ? { method } : {}),
    route,
    ...(typeof entry.status === 'number' ? { status: entry.status } : {}),
    ...(typeof entry.durationMs === 'number' ? { durationMs: Math.round(entry.durationMs * 10) / 10 } : {}),
    message,
    ...(entry.requestId ? { requestId: String(entry.requestId).slice(0, 24) } : {}),
    labels: APP_LABELS,
  };

  logBuffer.push(item);
  if (logBuffer.length > MAX_LOG_ENTRIES) {
    logBuffer.splice(0, logBuffer.length - MAX_LOG_ENTRIES);
  }

  if (item.level === 'error' || (item.status && item.status >= 400)) {
    trackErrorGroup(route, method || 'SYS', item.status ?? 500, message, epochMs, entry.visitorHash);
  }
  if (logListener) {
    try {
      logListener(item);
    } catch {
      // live listener must never affect request flow
    }
  }
}

// Pure O(1) in-memory request hook — zero async I/O, zero Redis calls on hot path
export function telemetryMiddleware(req: Request, res: Response, next: NextFunction) {
  const path = String(req.originalUrl || req.url || '/');
  if (
    path.startsWith('/api/dev') ||
    path.startsWith('/api/telemetry') ||
    path.startsWith('/_next') ||
    path === '/favicon.ico'
  ) {
    return next();
  }

  const startMs = Date.now();
  const requestId = crypto.randomBytes(3).toString('hex');
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    try {
      const nowMs = Date.now();
      const durationMs = Math.max(0, nowMs - startMs);
      const status = res.statusCode || 200;
      const route = normalizeRoute(path);
      const method = (req.method || 'GET').toUpperCase();
      const routeKey = `${method} ${route}`;

      const minB = ensureBucket(minuteBuckets, getMinuteKey(nowMs), MAX_MIN_BUCKETS);
      const hrB = ensureBucket(hourBuckets, getHourKey(nowMs), MAX_HOUR_BUCKETS);

      for (const b of [minB, hrB]) {
        b.requests += 1;
        if (status >= 500) b.s5xx += 1;
        else if (status >= 400) b.s4xx += 1;
        else if (status >= 300) b.s3xx += 1;
        else b.s2xx += 1;

        b.latencySumMs += durationMs;
        b.latencyCount += 1;
        recordSample(b.latencySamples, durationMs, MAX_LATENCY_SAMPLES);

        if (b.routes[routeKey] || Object.keys(b.routes).length < MAX_ROUTES_PER_BUCKET) {
          let r = b.routes[routeKey];
          if (!r) {
            r = { count: 0, errors: 0, latencySum: 0, maxLatency: 0, samples: [] };
            b.routes[routeKey] = r;
          }
          r.count += 1;
          if (status >= 400) r.errors += 1;
          r.latencySum += durationMs;
          if (durationMs > r.maxLatency) r.maxLatency = durationMs;
          recordSample(r.samples, durationMs, MAX_ROUTE_SAMPLES);
        }
      }

      // Stream 100% of HTTP requests when a developer console is actively attached;
      // otherwise sample 1-in-10 healthy 2xx to keep idle RAM/CPU near 0% on t3.micro
      const isInteresting = status >= 400 || durationMs >= 800;
      if (!isInteresting && !fullLogCapture) {
        normal2xxCounter = (normal2xxCounter + 1) % 10;
        if (normal2xxCounter !== 0) return;
      }

      const level: LogLevel =
        status >= 500 ? 'error' : status >= 400 || durationMs >= 800 ? 'warn' : 'info';
      const summary =
        status >= 500
          ? `Server error (${status}) in ${durationMs}ms`
          : status >= 400
            ? `Client error (${status}) in ${durationMs}ms`
            : durationMs >= 800
              ? `Slow response (${durationMs}ms)`
              : `OK ${status} (${durationMs}ms)`;

      pushLog({
        epochMs: nowMs,
        level,
        source: 'http',
        method,
        route,
        status,
        durationMs,
        message: summary,
        requestId,
        visitorHash: status >= 400 ? hashVisitor(req) : undefined,
      });
    } catch {
      // telemetry must never interrupt live traffic
    }
  });

  next();
}

function incMap(map: Map<string, number>, key: string, maxKeys = 60) {
  if (!map.has(key) && map.size >= maxKeys) return;
  map.set(key, (map.get(key) || 0) + 1);
}

export function recordPageview(input: {
  path?: unknown;
  device?: unknown;
  theme?: unknown;
  referrer?: unknown;
}): boolean {
  const normPath = normalizePagePath(input.path);
  if (!normPath) return false;

  const deviceRaw = String(input.device || '').toLowerCase();
  const device = deviceRaw === 'mobile' || deviceRaw === 'tablet' || deviceRaw === 'desktop' ? deviceRaw : 'desktop';

  const themeRaw = String(input.theme || '').toLowerCase();
  const theme = themeRaw === 'daylight' || themeRaw === 'light' ? 'daylight' : 'dark';

  const refRaw = String(input.referrer || '').toLowerCase().trim();
  const referrer =
    refRaw === 'internal' || refRaw === 'search' || refRaw === 'social' || refRaw === 'external'
      ? refRaw
      : 'direct';

  const nowMs = Date.now();
  const minB = ensureBucket(minuteBuckets, getMinuteKey(nowMs), MAX_MIN_BUCKETS);
  const hrB = ensureBucket(hourBuckets, getHourKey(nowMs), MAX_HOUR_BUCKETS);
  minB.pageviews += 1;
  hrB.pageviews += 1;

  pageviews.total += 1;
  incMap(pageviews.byPath, normPath, 50);
  incMap(pageviews.byDevice, device, 6);
  incMap(pageviews.byTheme, theme, 4);
  incMap(pageviews.byReferrer, referrer, 6);

  const isoHour = new Date(nowMs).toISOString().slice(0, 13);
  incMap(pageviews.hourlyByDay, isoHour, 48);
  if (pageviewListener) {
    try {
      pageviewListener();
    } catch {}
  }
  return true;
}

// Single ultra-lightweight 30s integer snapshot sampler (0% CPU impact)
export function startTelemetrySampler(getSample: () => { connectedClients: number; ramPct: number }) {
  if (samplerTimer) return;

  const sample = () => {
    try {
      const nowMs = Date.now();
      const { connectedClients, ramPct } = getSample();
      const minB = ensureBucket(minuteBuckets, getMinuteKey(nowMs), MAX_MIN_BUCKETS);
      const hrB = ensureBucket(hourBuckets, getHourKey(nowMs), MAX_HOUR_BUCKETS);
      if (connectedClients > minB.viewersPeak) minB.viewersPeak = connectedClients;
      if (ramPct > minB.ramPctMax) minB.ramPctMax = ramPct;
      if (connectedClients > hrB.viewersPeak) hrB.viewersPeak = connectedClients;
      if (ramPct > hrB.ramPctMax) hrB.ramPctMax = ramPct;
    } catch {}
  };

  sample();
  samplerTimer = setInterval(sample, 30_000);
  if (typeof samplerTimer.unref === 'function') samplerTimer.unref();
}

export function touchViewerSample(connectedClients: number) {
  const safeClients = Math.max(0, Number(connectedClients) || 0);
  const nowMs = Date.now();
  const minB = ensureBucket(minuteBuckets, getMinuteKey(nowMs), MAX_MIN_BUCKETS);
  const hrB = ensureBucket(hourBuckets, getHourKey(nowMs), MAX_HOUR_BUCKETS);
  if (safeClients > minB.viewersPeak) minB.viewersPeak = safeClients;
  if (safeClients > hrB.viewersPeak) hrB.viewersPeak = safeClients;
}

function formatClock(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return new Date(epochMs).toISOString().slice(11, 16);
  }
}

function findNearestPriorChange(sinceEpochMs: number): ChangeEvent | null {
  // Look for a deploy/config/restart change up to 30 min BEFORE the issue started (or latest boot)
  const windowStart = sinceEpochMs - 30 * 60_000;
  for (const ch of changeEvents) {
    if (ch.epochMs <= sinceEpochMs && ch.epochMs >= windowStart) {
      return ch;
    }
  }
  return changeEvents[0] || null;
}

function buildProbableCause(sinceEpochMs: number, fallbackCause: string): { text: string; change: ChangeEvent | null } {
  const ch = findNearestPriorChange(sinceEpochMs);
  if (ch && sinceEpochMs - ch.epochMs <= 30 * 60_000) {
    const kindLabel = ch.kind === 'config' ? 'configuration change' : ch.kind === 'deploy' ? 'deployment' : 'server restart';
    return {
      text: `Probable cause: ${kindLabel} at ${formatClock(ch.epochMs)} (${ch.title})`,
      change: ch,
    };
  }
  return {
    text: `Probable cause: ${fallbackCause}`,
    change: ch,
  };
}

function buildTimeline(
  change: ChangeEvent | null,
  sinceEpochMs: number,
  eventTitle: string,
  eventDetail: string,
  affectedUsers: number,
  count: number,
): IssueTimelineStep[] {
  const steps: IssueTimelineStep[] = [];
  if (change) {
    steps.push({
      ts: change.ts,
      stage: 'change',
      title: `Prior system change: ${change.title}`,
      detail: change.detail,
    });
  }
  steps.push({
    ts: new Date(sinceEpochMs).toISOString(),
    stage: 'event',
    title: eventTitle,
    detail: eventDetail,
  });
  steps.push({
    ts: new Date().toISOString(),
    stage: 'impact',
    title: `Estimated impact: ~${affectedUsers.toLocaleString('en-IN')} user(s)`,
    detail: `${count.toLocaleString('en-IN')} occurrence(s) grouped (${APP_LABELS.env} · ${APP_LABELS.version})`,
  });
  return steps;
}

function getLast5MinStats() {
  const now = Date.now();
  const curMin = getMinuteKey(now);
  let requests = 0;
  let s4xx = 0;
  let s5xx = 0;
  let earliestActive = now;
  const samples: number[] = [];

  for (let i = 0; i < 5; i++) {
    const b = minuteBuckets.get(curMin - i * 60_000);
    if (!b) continue;
    if (b.requests > 0 && b.ts < earliestActive) earliestActive = b.ts;
    requests += b.requests;
    s4xx += b.s4xx;
    s5xx += b.s5xx;
    for (const s of b.latencySamples) samples.push(s);
  }
  const errorCount = s4xx + s5xx;
  const errorRatePct = requests > 0 ? Math.round((errorCount / requests) * 1000) / 10 : 0;
  const p95Ms = computePercentile(samples, 95);
  return { requests, s4xx, s5xx, errorCount, errorRatePct, p95Ms, earliestActive };
}

export function getIssuesSnapshot(context: {
  ramPct: number;
  swapPct: number;
  connectedClients: number;
  liveMatchIdsWithViewers: Array<{ matchId: string; title?: string; viewers: number }>;
}) {
  const now = Date.now();
  const stats5m = getLast5MinStats();
  const issues: TelemetryIssue[] = [];

  // Rule 1: 5-minute error rate > 5%
  if (stats5m.requests >= RULE_THRESHOLDS.errorRate5mMinReq && stats5m.errorRatePct > RULE_THRESHOLDS.errorRate5mPct) {
    const isHigh = stats5m.errorRatePct >= 15 || stats5m.s5xx >= 3;
    const priority: IssuePriority = isHigh ? 'High' : 'Medium';
    const cause = buildProbableCause(
      stats5m.earliestActive,
      'traffic spike, upstream API timeout, or repeated failing endpoint requests',
    );
    const affected = Math.max(1, Math.min(context.connectedClients || stats5m.errorCount, Math.round(stats5m.errorCount * 0.8 + context.connectedClients * 0.3)));
    issues.push({
      id: 'rule:error-rate-5m',
      kind: 'rule',
      priority,
      title: `High API error rate (${stats5m.errorRatePct}% in 5m)`,
      route: 'api/all',
      count: stats5m.errorCount,
      affectedUsersApprox: affected,
      sinceTs: new Date(stats5m.earliestActive).toISOString(),
      sinceEpochMs: stats5m.earliestActive,
      lastSeenTs: new Date(now).toISOString(),
      lastSeenEpochMs: now,
      probableCause: cause.text,
      nextStep: isHigh ? 'Inspect Live Logs for failing endpoints or roll back the latest deployment' : 'Check top failing endpoints in the Errors & Sentry tab',
      labels: APP_LABELS,
      timeline: buildTimeline(
        cause.change,
        stats5m.earliestActive,
        `5m error rate reached ${stats5m.errorRatePct}%`,
        `${stats5m.s5xx} server (5xx) and ${stats5m.s4xx} client (4xx) errors out of ${stats5m.requests} requests`,
        affected,
        stats5m.errorCount,
      ),
    });
  }

  // Rule 2: Health check failed 3 times consecutively
  if (consecutiveHealthFails >= RULE_THRESHOLDS.healthFailStreak) {
    const since = lastHealthFailAt || now;
    const cause = buildProbableCause(since, 'database, Redis, or memory pressure caused /health to fail');
    const affected = Math.max(1, context.connectedClients);
    issues.push({
      id: 'rule:health-check-fail',
      kind: 'rule',
      priority: 'High',
      title: `Health check failed ${consecutiveHealthFails} consecutive times`,
      route: '/health',
      status: 503,
      count: consecutiveHealthFails,
      affectedUsersApprox: affected,
      sinceTs: new Date(since).toISOString(),
      sinceEpochMs: since,
      lastSeenTs: new Date(now).toISOString(),
      lastSeenEpochMs: now,
      probableCause: cause.text,
      nextStep: 'Verify database and Redis connectivity and inspect server logs immediately',
      labels: APP_LABELS,
      timeline: buildTimeline(
        cause.change,
        since,
        `Health probe failure streak: ${consecutiveHealthFails}`,
        lastHealthFailDetail || 'Consecutive probe failures reached threshold',
        affected,
        consecutiveHealthFails,
      ),
    });
  }

  // Rule 3: Live match score stale > 30s while viewers are watching
  for (const m of context.liveMatchIdsWithViewers) {
    if (m.viewers <= 0) continue;
    const lastUpd = liveMatchLastScoreAt.get(m.matchId);
    if (!lastUpd) continue; // Only trigger once live scoring has begun on this boot
    const staleSec = Math.round((now - lastUpd) / 1000);
    if (staleSec > RULE_THRESHOLDS.scoreStaleSec) {
      const cause = buildProbableCause(
        lastUpd,
        'scorer network drop or innings break during a live match',
      );
      issues.push({
        id: `rule:score-stale:${m.matchId}`,
        kind: 'rule',
        priority: 'High',
        title: `Live score stalled for ${staleSec}s`,
        route: `/match/${m.matchId.slice(0, 8)}/watch`,
        count: 1,
        affectedUsersApprox: m.viewers,
        sinceTs: new Date(lastUpd).toISOString(),
        sinceEpochMs: lastUpd,
        lastSeenTs: new Date(now).toISOString(),
        lastSeenEpochMs: now,
        probableCause: cause.text,
        nextStep: 'Check scorer device connectivity or inspect live socket logs',
        labels: APP_LABELS,
        timeline: buildTimeline(
          cause.change,
          lastUpd,
          'Score updates paused',
          `${m.title ? `${m.title} — ` : ''}last ball recorded ${staleSec}s ago`,
          m.viewers,
          1,
        ),
      });
    }
  }

  // Rule 4: Slow API p95 latency > 1500ms
  if (stats5m.requests >= 5 && stats5m.p95Ms >= RULE_THRESHOLDS.p95Latency5mMs) {
    const cause = buildProbableCause(stats5m.earliestActive, 'slow database query or heavy upstream proxy request');
    issues.push({
      id: 'rule:slow-latency',
      kind: 'rule',
      priority: 'Medium',
      title: `Elevated API latency (p95: ${stats5m.p95Ms}ms)`,
      route: 'api/latency',
      count: stats5m.requests,
      affectedUsersApprox: Math.max(1, context.connectedClients),
      sinceTs: new Date(stats5m.earliestActive).toISOString(),
      sinceEpochMs: stats5m.earliestActive,
      lastSeenTs: new Date(now).toISOString(),
      lastSeenEpochMs: now,
      probableCause: cause.text,
      nextStep: 'Inspect the slowest endpoints in the Traffic or Analytics tab',
      labels: APP_LABELS,
      timeline: buildTimeline(
        cause.change,
        stats5m.earliestActive,
        `p95 latency reached ${stats5m.p95Ms}ms`,
        `${stats5m.requests} requests observed in the last 5 minutes`,
        Math.max(1, context.connectedClients),
        stats5m.requests,
      ),
    });
  }

  // Rule 5: EC2 Memory / Swap pressure
  if (context.ramPct >= RULE_THRESHOLDS.ramWarnPct || context.swapPct >= RULE_THRESHOLDS.swapWarnPct) {
    const isHigh = context.ramPct >= RULE_THRESHOLDS.ramHighPct;
    const cause = buildProbableCause(now, 'elevated concurrent socket connections or high heap memory allocation');
    issues.push({
      id: 'rule:memory-pressure',
      kind: 'rule',
      priority: isHigh ? 'High' : 'Medium',
      title: `High server memory pressure (${context.ramPct}% RAM · ${context.swapPct}% Swap)`,
      route: 'system/memory',
      count: 1,
      affectedUsersApprox: Math.max(0, context.connectedClients),
      sinceTs: new Date(now).toISOString(),
      sinceEpochMs: now,
      lastSeenTs: new Date(now).toISOString(),
      lastSeenEpochMs: now,
      probableCause: cause.text,
      nextStep: isHigh ? 'Prepare instance scale-up or graceful restart and inspect memory usage' : 'Continue monitoring RAM and swap trends',
      labels: APP_LABELS,
      timeline: buildTimeline(
        cause.change,
        now,
        `Memory threshold crossed (${context.ramPct}%)`,
        `Swap usage: ${context.swapPct}% · Connected sockets: ${context.connectedClients}`,
        Math.max(0, context.connectedClients),
        1,
      ),
    });
  }

  // Grouped Errors (same route+status+method => 1 single Issue with count!)
  const recentCutoff = now - 24 * 3_600_000;
  for (const g of errorGroups.values()) {
    if (g.lastSeen < recentCutoff) continue;
    const priority: IssuePriority =
      g.status >= 500
        ? g.count >= 3
          ? 'High'
          : 'Medium'
        : g.count >= 20
          ? 'Medium'
          : 'Low';
    const cause = buildProbableCause(
      g.firstSeen,
      g.status >= 500
        ? 'unhandled backend exception or upstream dependency failure'
        : g.status === 401 || g.status === 403
          ? 'expired auth token, invalid state, or unauthorized request'
          : 'invalid request input or missing resource',
    );
    const affected = Math.max(g.affectedHashes.size, g.status >= 500 ? Math.min(context.connectedClients || 1, g.count) : 1);
    issues.push({
      id: `err:${g.signature}`,
      kind: 'error_group',
      priority,
      title:
        g.status >= 500
          ? `Server error (${g.status}) on ${g.route}`
          : `HTTP ${g.status} error on ${g.route}`,
      route: g.route,
      status: g.status,
      count: g.count,
      affectedUsersApprox: affected,
      sinceTs: new Date(g.firstSeen).toISOString(),
      sinceEpochMs: g.firstSeen,
      lastSeenTs: new Date(g.lastSeen).toISOString(),
      lastSeenEpochMs: g.lastSeen,
      probableCause: cause.text,
      nextStep:
        g.status >= 500
          ? 'Inspect error details in the Logs tab or verify the latest deployment'
          : 'Review client request parameters or authentication state',
      labels: APP_LABELS,
      timeline: buildTimeline(
        cause.change,
        g.firstSeen,
        `${g.method} ${g.route} returned HTTP ${g.status}`,
        g.sampleMessage || `Repeated ${g.count} times`,
        affected,
        g.count,
      ),
    });
  }

  const priorityRank: Record<IssuePriority, number> = { High: 0, Medium: 1, Low: 2 };
  issues.sort((a, b) => {
    const pDiff = priorityRank[a.priority] - priorityRank[b.priority];
    if (pDiff !== 0) return pDiff;
    return b.lastSeenEpochMs - a.lastSeenEpochMs;
  });

  return {
    labels: APP_LABELS,
    generatedAt: new Date(now).toISOString(),
    health5m: {
      requests: stats5m.requests,
      s4xx: stats5m.s4xx,
      s5xx: stats5m.s5xx,
      errorCount: stats5m.errorCount,
      errorRatePct: stats5m.errorRatePct,
      p95Ms: stats5m.p95Ms,
      consecutiveHealthFails,
    },
    rules: [
      { id: 'err_rate', label: 'Error rate > 5% (5 min)', active: stats5m.requests >= RULE_THRESHOLDS.errorRate5mMinReq && stats5m.errorRatePct > RULE_THRESHOLDS.errorRate5mPct, priority: 'High/Medium' },
      { id: 'health_fail', label: 'Health check failed 3 consecutive times', active: consecutiveHealthFails >= RULE_THRESHOLDS.healthFailStreak, priority: 'High' },
      { id: 'score_stale', label: 'Live match score stale > 30s', active: issues.some((i) => i.id.startsWith('rule:score-stale:')), priority: 'High' },
      { id: 'slow_p95', label: 'p95 latency >= 1500ms (5 min)', active: stats5m.requests >= 5 && stats5m.p95Ms >= RULE_THRESHOLDS.p95Latency5mMs, priority: 'Medium' },
      { id: 'ram_swap', label: 'RAM >= 85% or Swap >= 60%', active: context.ramPct >= RULE_THRESHOLDS.ramWarnPct || context.swapPct >= RULE_THRESHOLDS.swapWarnPct, priority: 'High/Medium' },
    ],
    recentChanges: changeEvents.slice(0, 8),
    summary: {
      total: issues.length,
      high: issues.filter((i) => i.priority === 'High').length,
      medium: issues.filter((i) => i.priority === 'Medium').length,
      low: issues.filter((i) => i.priority === 'Low').length,
    },
    issues: issues.slice(0, 40),
  };
}

function getRangeSpec(range: TimeRangeKey) {
  switch (range) {
    case '15m':
      return { useHourly: false, count: 15, stepMs: 60_000 };
    case '1h':
      return { useHourly: false, count: 60, stepMs: 60_000 };
    case '6h':
      return { useHourly: false, count: 360, stepMs: 60_000, groupBy: 10 };
    case '24h':
      return { useHourly: true, count: 24, stepMs: 3_600_000 };
    case '7d':
      return { useHourly: true, count: 168, stepMs: 3_600_000, groupBy: 6 };
  }
}

function formatAxisLabel(ts: number, range: TimeRangeKey): string {
  const d = new Date(ts);
  if (range === '7d') {
    return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} ${String(d.getHours()).padStart(2, '0')}h`;
  }
  if (range === '24h') return `${String(d.getHours()).padStart(2, '0')}:00`;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export interface TimeSeriesPoint {
  ts: number;
  label: string;
  requests: number;
  s2xx: number;
  s3xx: number;
  s4xx: number;
  s5xx: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  errorRate: number;
  pageviews: number;
  viewers: number;
  ramPct: number;
}

export function getTelemetrySeries(range: TimeRangeKey) {
  const spec = getRangeSpec(range);
  const now = Date.now();
  const alignedEnd = spec.useHourly ? getHourKey(now) : getMinuteKey(now);
  const map = spec.useHourly ? hourBuckets : minuteBuckets;
  const groupBy = spec.groupBy || 1;

  const points: TimeSeriesPoint[] = [];
  const allSamples: number[] = [];
  let totalRequests = 0;
  let total2xx = 0;
  let total3xx = 0;
  let total4xx = 0;
  let total5xx = 0;
  let totalLatencySum = 0;
  let totalLatencyCount = 0;
  let totalPageviews = 0;
  const routeMap = new Map<string, RouteAgg>();

  for (let i = spec.count - 1; i >= 0; i -= groupBy) {
    let ts = alignedEnd - i * spec.stepMs;
    let requests = 0;
    let s2xx = 0;
    let s3xx = 0;
    let s4xx = 0;
    let s5xx = 0;
    let latencySumMs = 0;
    let latencyCount = 0;
    let pvs = 0;
    let viewersPeak = 0;
    let ramPctMax = 0;
    const localSamples: number[] = [];

    for (let g = 0; g < groupBy && i - g >= 0; g++) {
      const k = alignedEnd - (i - g) * spec.stepMs;
      if (g === 0) ts = k;
      const b = map.get(k);
      if (!b) continue;
      requests += b.requests;
      s2xx += b.s2xx;
      s3xx += b.s3xx;
      s4xx += b.s4xx;
      s5xx += b.s5xx;
      latencySumMs += b.latencySumMs;
      latencyCount += b.latencyCount;
      pvs += b.pageviews;
      if (b.viewersPeak > viewersPeak) viewersPeak = b.viewersPeak;
      if (b.ramPctMax > ramPctMax) ramPctMax = b.ramPctMax;
      for (const sm of b.latencySamples) {
        localSamples.push(sm);
        if (allSamples.length < 800) allSamples.push(sm);
      }
      for (const [rk, rv] of Object.entries(b.routes)) {
        const cur = routeMap.get(rk) || { count: 0, errors: 0, latencySum: 0, maxLatency: 0, samples: [] };
        cur.count += rv.count;
        cur.errors += rv.errors;
        cur.latencySum += rv.latencySum;
        if (rv.maxLatency > cur.maxLatency) cur.maxLatency = rv.maxLatency;
        for (const s of rv.samples) {
          if (cur.samples.length < 64) cur.samples.push(s);
        }
        routeMap.set(rk, cur);
      }
    }

    totalRequests += requests;
    total2xx += s2xx;
    total3xx += s3xx;
    total4xx += s4xx;
    total5xx += s5xx;
    totalLatencySum += latencySumMs;
    totalLatencyCount += latencyCount;
    totalPageviews += pvs;

    points.push({
      ts,
      label: formatAxisLabel(ts, range),
      requests,
      s2xx,
      s3xx,
      s4xx,
      s5xx,
      avgLatencyMs: latencyCount > 0 ? Math.round((latencySumMs / latencyCount) * 10) / 10 : 0,
      p95LatencyMs: computePercentile(localSamples, 95),
      errorRate: requests > 0 ? Math.round(((s4xx + s5xx) / requests) * 1000) / 10 : 0,
      pageviews: pvs,
      viewers: viewersPeak,
      ramPct: ramPctMax,
    });
  }

  const endpoints = Array.from(routeMap.entries())
    .map(([route, agg]) => ({
      route,
      count: agg.count,
      errors: agg.errors,
      errorRate: agg.count > 0 ? Math.round((agg.errors / agg.count) * 1000) / 10 : 0,
      avgMs: agg.count > 0 ? Math.round((agg.latencySum / agg.count) * 10) / 10 : 0,
      p95Ms: computePercentile(agg.samples, 95),
      maxMs: Math.round(agg.maxLatency * 10) / 10,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 25);

  return {
    range,
    points,
    totals: {
      requests: totalRequests,
      s2xx: total2xx,
      s3xx: total3xx,
      s4xx: total4xx,
      s5xx: total5xx,
      avgLatencyMs: totalLatencyCount > 0 ? Math.round((totalLatencySum / totalLatencyCount) * 10) / 10 : 0,
      p95LatencyMs: computePercentile(allSamples, 95),
      errorRatePct: totalRequests > 0 ? Math.round(((total4xx + total5xx) / totalRequests) * 1000) / 10 : 0,
      successRatePct: totalRequests > 0 ? Math.round(((total2xx + total3xx) / totalRequests) * 1000) / 10 : 100,
      pageviews: totalPageviews,
    },
    endpoints,
  };
}

export function getTrafficAnalytics(range: TimeRangeKey) {
  const series = getTelemetrySeries(range);
  const topPages = Array.from(pageviews.byPath.entries())
    .map(([path, count]) => ({
      path,
      count,
      sharePct: pageviews.total > 0 ? Math.round((count / pageviews.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const devices = Array.from(pageviews.byDevice.entries()).map(([name, count]) => ({ name, count }));
  const themes = Array.from(pageviews.byTheme.entries()).map(([name, count]) => ({ name, count }));
  const referrers = Array.from(pageviews.byReferrer.entries()).map(([name, count]) => ({ name, count }));

  const now = new Date();
  const hourly: Array<{ label: string; count: number }> = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 3_600_000);
    const key = d.toISOString().slice(0, 13);
    hourly.push({
      label: `${String(d.getHours()).padStart(2, '0')}:00`,
      count: pageviews.hourlyByDay.get(key) || 0,
    });
  }

  return {
    range,
    totalPageviews: pageviews.total,
    windowPageviews: series.totals.pageviews,
    topPages,
    devices,
    themes,
    referrers,
    hourly,
    endpoints: series.endpoints,
  };
}

export function getErrorGroups(range: TimeRangeKey) {
  const rangeMs =
    range === '15m'
      ? 15 * 60_000
      : range === '1h'
        ? 3_600_000
        : range === '6h'
          ? 6 * 3_600_000
          : range === '24h'
            ? 24 * 3_600_000
            : 7 * 86_400_000;
  const cutoff = Date.now() - rangeMs;
  return Array.from(errorGroups.values())
    .filter((g) => g.lastSeen >= cutoff)
    .sort((a, b) => b.lastSeen - a.lastSeen)
    .slice(0, 50)
    .map((g) => ({
      signature: g.signature,
      route: g.route,
      method: g.method,
      status: g.status,
      count: g.count,
      affectedUsersApprox: Math.max(1, g.affectedHashes.size),
      sampleMessage: g.sampleMessage,
      firstSeenIso: new Date(g.firstSeen).toISOString(),
      lastSeenIso: new Date(g.lastSeen).toISOString(),
    }));
}

export function getStructuredLogs(filters: {
  level?: string;
  statusFamily?: string;
  q?: string;
  limit?: number;
}) {
  const level = String(filters.level || '').toLowerCase();
  const statusFamily = String(filters.statusFamily || '').toLowerCase();
  const q = String(filters.q || '').trim().toLowerCase();
  const limit = Math.max(10, Math.min(350, Number(filters.limit) || 150));

  const out: StructuredLogEntry[] = [];
  for (let i = logBuffer.length - 1; i >= 0 && out.length < limit; i--) {
    const e = logBuffer[i];
    if (level && level !== 'all' && e.level !== level) continue;
    if (statusFamily && statusFamily !== 'all') {
      const s = e.status ?? 0;
      if (statusFamily === '2xx' && (s < 200 || s >= 300)) continue;
      if (statusFamily === '3xx' && (s < 300 || s >= 400)) continue;
      if (statusFamily === '4xx' && (s < 400 || s >= 500)) continue;
      if (statusFamily === '5xx' && s < 500) continue;
    }
    if (q) {
      const hay = `${e.method || ''} ${e.route} ${e.status || ''} ${e.message} ${e.requestId || ''} ${e.labels.version}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    out.push(e);
  }
  return { totalBuffered: logBuffer.length, labels: APP_LABELS, entries: out };
}
