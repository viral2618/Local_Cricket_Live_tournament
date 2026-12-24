export interface SentryIssueSummary {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  level: string;
  status: string;
  count: number;
  userCount: number;
  firstSeen: string;
  lastSeen: string;
  permalink: string;
}

export interface SentrySyncResult {
  configured: boolean;
  dsnConfigured: boolean;
  status: 'ok' | 'unconfigured' | 'error';
  org: string;
  project: string;
  syncedAt: string;
  issues: SentryIssueSummary[];
  error?: string;
}

const CACHE_TTL_MS = 30_000;
let cachedResult: { data: SentrySyncResult; ts: number } | null = null;

function getSentryConfig() {
  const token = (process.env.SENTRY_AUTH_TOKEN || '').trim();
  const org = (process.env.SENTRY_ORG || '').trim();
  const project = (process.env.SENTRY_PROJECT || '').trim();
  const baseUrl = (process.env.SENTRY_BASE_URL || 'https://sentry.io').trim().replace(/\/+$/, '');
  const dsnConfigured = Boolean((process.env.SENTRY_DSN || '').trim());
  const configured = Boolean(token && org && project);
  return { token, org, project, baseUrl, dsnConfigured, configured };
}

export function isSentryApiConfigured(): boolean {
  return getSentryConfig().configured;
}

export async function fetchSentryIssues(): Promise<SentrySyncResult> {
  const cfg = getSentryConfig();
  const nowIso = new Date().toISOString();

  if (!cfg.configured) {
    return {
      configured: false,
      dsnConfigured: cfg.dsnConfigured,
      status: 'unconfigured',
      org: cfg.org,
      project: cfg.project,
      syncedAt: nowIso,
      issues: [],
    };
  }

  if (cachedResult && Date.now() - cachedResult.ts < CACHE_TTL_MS) {
    return cachedResult.data;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `${cfg.baseUrl}/api/0/projects/${encodeURIComponent(cfg.org)}/${encodeURIComponent(cfg.project)}/issues/?query=is%3Aunresolved&limit=25`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      const result: SentrySyncResult = {
        configured: true,
        dsnConfigured: cfg.dsnConfigured,
        status: 'error',
        org: cfg.org,
        project: cfg.project,
        syncedAt: nowIso,
        issues: [],
        error: `Sentry API returned HTTP ${res.status}`,
      };
      cachedResult = { data: result, ts: Date.now() };
      return result;
    }

    const raw = (await res.json()) as any[];
    const issues: SentryIssueSummary[] = Array.isArray(raw)
      ? raw.slice(0, 25).map((item) => ({
          id: String(item?.id || ''),
          shortId: String(item?.shortId || ''),
          title: String(item?.title || 'Untitled issue').slice(0, 200),
          culprit: String(item?.culprit || '').slice(0, 140),
          level: String(item?.level || 'error'),
          status: String(item?.status || 'unresolved'),
          count: Number(item?.count || 0) || 0,
          userCount: Number(item?.userCount || 0) || 0,
          firstSeen: String(item?.firstSeen || nowIso),
          lastSeen: String(item?.lastSeen || nowIso),
          permalink: typeof item?.permalink === 'string' && /^https?:\/\//i.test(item.permalink) ? item.permalink : '',
        }))
      : [];

    const result: SentrySyncResult = {
      configured: true,
      dsnConfigured: cfg.dsnConfigured,
      status: 'ok',
      org: cfg.org,
      project: cfg.project,
      syncedAt: nowIso,
      issues,
    };
    cachedResult = { data: result, ts: Date.now() };
    return result;
  } catch (err: any) {
    const result: SentrySyncResult = {
      configured: true,
      dsnConfigured: cfg.dsnConfigured,
      status: 'error',
      org: cfg.org,
      project: cfg.project,
      syncedAt: nowIso,
      issues: [],
      error: err?.name === 'AbortError' ? 'Sentry API timed out' : 'Unable to reach Sentry API',
    };
    cachedResult = { data: result, ts: Date.now() };
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
