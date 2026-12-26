import crypto from 'node:crypto';
import { getRedis } from '../notifications/redis';
import { getJwtSecret } from './jwtSecret';

const STATE_TTL_MS = 10 * 60 * 1000;
const STATE_TTL_SEC = Math.ceil(STATE_TTL_MS / 1000);
const MAX_PENDING_STATES = 1000;
const MAX_USED_JTIS = 2000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TTL_SEC = Math.ceil(SESSION_TTL_MS / 1000);
const MAX_SESSIONS = 5000;
const REDIS_USED_JTI_PREFIX = 'yt:oauth:used:';
const REDIS_SESSION_PREFIX = 'yt:oauth:session:';

export const YT_STATE_COOKIE_NAME = 'yt_oauth_state_nonce';
export const YT_SESSION_COOKIE_NAME = 'yt_oauth_session';
export const YT_CALLBACK_PATH = '/api/youtube/callback';
export const YT_COOKIE_SCOPE_PATH = '/api/youtube';

export type OAuthFlowMode = 'popup' | 'redirect';

interface PendingStateEntry {
  jti: string;
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
  mode: OAuthFlowMode;
  returnTo: string;
}

export function sanitizeReturnTo(raw: unknown): string {
  if (typeof raw !== 'string') return '/admin/live';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/admin/live';
  }
  if (trimmed.startsWith('/api/') || /[\r\n]/.test(trimmed)) {
    return '/admin/live';
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') return '/admin/live';
    parsed.searchParams.delete('yt_oauth');
    parsed.searchParams.delete('yt_error');
    const clean = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return clean.startsWith('/') && !clean.startsWith('//') ? clean : '/admin/live';
  } catch {
    return '/admin/live';
  }
}

export function buildReturnToRedirectUrl(
  returnTo: string,
  success: boolean,
  errorMessage?: string
): string {
  const safeBase = sanitizeReturnTo(returnTo);
  const parsed = new URL(safeBase, 'http://localhost');
  parsed.searchParams.set('yt_oauth', success ? 'success' : 'error');
  if (!success && errorMessage) {
    parsed.searchParams.set('yt_error', errorMessage.slice(0, 180));
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export interface YouTubeSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  channelId?: string;
  channelTitle?: string;
  channelThumbnail?: string;
  createdAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __gcYtPendingStates?: Map<string, PendingStateEntry>;
  __gcYtUsedJtis?: Set<string>;
  __gcYtSessions?: Map<string, YouTubeSession>;
  __gcYtEphemeralSecret?: string;
};

const pendingStates = (globalStore.__gcYtPendingStates ??= new Map());
const usedJtis = (globalStore.__gcYtUsedJtis ??= new Set());
const sessions = (globalStore.__gcYtSessions ??= new Map());

function getStateCipherKey(): Buffer {
  let seed = '';
  try {
    seed = getJwtSecret();
  } catch {
    seed =
      (process.env['GOOGLE_CLIENT_SECRET'] || '').trim() ||
      (process.env['SUPABASE_SERVICE_KEY'] || '').trim() ||
      (globalStore.__gcYtEphemeralSecret ??= crypto.randomBytes(32).toString('hex'));
  }
  return crypto.createHash('sha256').update(`${seed}:yt_oauth_state_v1`, 'utf8').digest();
}

function sealStateEntry(entry: PendingStateEntry): string {
  const key = getStateCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(entry), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${base64Url(iv)}.${base64Url(tag)}.${base64Url(encrypted)}`;
}

function unsealStateToken(token: string): PendingStateEntry | null {
  if (!token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || data.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getStateCipherKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<PendingStateEntry>;
    if (
      typeof parsed?.jti !== 'string' ||
      typeof parsed?.nonceHash !== 'string' ||
      typeof parsed?.codeVerifier !== 'string' ||
      typeof parsed?.expiresAt !== 'number'
    ) {
      return null;
    }
    return {
      jti: parsed.jti,
      nonceHash: parsed.nonceHash,
      codeVerifier: parsed.codeVerifier,
      expiresAt: parsed.expiresAt,
      mode: parsed.mode === 'redirect' ? 'redirect' : 'popup',
      returnTo: sanitizeReturnTo(parsed.returnTo),
    };
  } catch {
    return null;
  }
}

function markJtiUsedInMemory(jti: string): boolean {
  if (usedJtis.has(jti)) return false;
  while (usedJtis.size >= MAX_USED_JTIS) {
    const oldest = usedJtis.values().next().value;
    if (!oldest) break;
    usedJtis.delete(oldest);
  }
  usedJtis.add(jti);
  return true;
}

export function getAppUrl(): string {
  const candidates = [
    process.env['APP_URL'],
    process.env['WEB_URL'],
    process.env['NEXT_PUBLIC_WEB_URL'],
  ];
  for (const raw of candidates) {
    const clean = (raw || '').trim().replace(/\/+$/, '');
    if (clean && !/MY_APP_URL|yourdomain\.com|your-api\.up\.railway\.app/i.test(clean)) {
      return clean;
    }
  }
  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getYouTubeRedirectUri(): string {
  return `${getAppUrl()}${YT_CALLBACK_PATH}`;
}

export function getGoogleOAuthCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env['GOOGLE_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GOOGLE_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createOAuthStateWithPkce(options?: {
  mode?: OAuthFlowMode;
  returnTo?: unknown;
}): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const jti = base64Url(crypto.randomBytes(16));
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  const entry: PendingStateEntry = {
    jti,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
    mode: options?.mode === 'redirect' ? 'redirect' : 'popup',
    returnTo: sanitizeReturnTo(options?.returnTo),
  };

  // Self-contained AES-256-GCM encrypted token survives server restarts seamlessly
  const state = sealStateEntry(entry);
  pendingStates.set(state, entry);

  return { state, nonce, codeChallenge };
}

function verifyNonceHash(entry: PendingStateEntry, cookieNonce: string): boolean {
  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function consumeOAuthStateWithPkce(
  incomingState: string | undefined,
  cookieNonce: string | undefined
):
  | { valid: true; codeVerifier: string; mode: OAuthFlowMode; returnTo: string }
  | { valid: false; mode?: OAuthFlowMode; returnTo?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState) ?? unsealStateToken(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };
  if (!markJtiUsedInMemory(entry.jti)) return { valid: false };
  if (!verifyNonceHash(entry, cookieNonce)) return { valid: false };

  return {
    valid: true,
    codeVerifier: entry.codeVerifier,
    mode: entry.mode,
    returnTo: entry.returnTo,
  };
}

export async function consumeOAuthStateWithPkceAsync(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): Promise<
  | { valid: true; codeVerifier: string; mode: OAuthFlowMode; returnTo: string }
  | { valid: false; mode?: OAuthFlowMode; returnTo?: string }
> {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState) ?? unsealStateToken(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };
  if (!verifyNonceHash(entry, cookieNonce)) return { valid: false };
  if (!markJtiUsedInMemory(entry.jti)) return { valid: false };

  try {
    const claimed = await getRedis().set(`${REDIS_USED_JTI_PREFIX}${entry.jti}`, '1', 'EX', STATE_TTL_SEC, 'NX');
    if (claimed === null) return { valid: false };
  } catch {
    // in-memory JTI check already enforced single-use
  }

  return {
    valid: true,
    codeVerifier: entry.codeVerifier,
    mode: entry.mode,
    returnTo: entry.returnTo,
  };
}

export function peekOAuthStateMeta(
  incomingState: string | undefined
): { mode: OAuthFlowMode; returnTo: string } | null {
  if (!incomingState) return null;
  const entry = pendingStates.get(incomingState) ?? unsealStateToken(incomingState);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return { mode: entry.mode, returnTo: entry.returnTo };
}

export function createSessionId(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function saveYouTubeSession(sessionId: string, data: YouTubeSession): void {
  const now = Date.now();
  for (const [k, entry] of sessions.entries()) {
    if (now - entry.createdAt > SESSION_TTL_MS) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  sessions.set(sessionId, data);
  void getRedis()
    .set(`${REDIS_SESSION_PREFIX}${sessionId}`, JSON.stringify(data), 'EX', SESSION_TTL_SEC)
    .catch(() => {});
}

export function getYouTubeSession(sessionId: string | undefined): YouTubeSession | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > SESSION_TTL_MS) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export async function getYouTubeSessionAsync(sessionId: string | undefined): Promise<YouTubeSession | null> {
  const mem = getYouTubeSession(sessionId);
  if (mem) return mem;
  if (!sessionId) return null;
  try {
    const raw = await getRedis().get(`${REDIS_SESSION_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as YouTubeSession;
    if (!parsed || typeof parsed.accessToken !== 'string' || Date.now() - (parsed.createdAt || 0) > SESSION_TTL_MS) {
      void getRedis().del(`${REDIS_SESSION_PREFIX}${sessionId}`).catch(() => {});
      return null;
    }
    sessions.set(sessionId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function deleteYouTubeSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  sessions.delete(sessionId);
  void getRedis().del(`${REDIS_SESSION_PREFIX}${sessionId}`).catch(() => {});
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  options?: { mode?: OAuthFlowMode; returnTo?: string }
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'YouTube authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const redirectTarget = buildReturnToRedirectUrl(
    options?.returnTo || '/admin/live',
    success,
    errorMessage
  );
  const safeRedirect = JSON.stringify(redirectTarget).replace(/</g, '\\u003c');
  const preferRedirect = options?.mode === 'redirect';
  const statusText = success
    ? 'YouTube connected! Returning to Studio…'
    : 'YouTube connection failed. Returning to Studio…';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GullyCast YouTube Connect</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#0a0b0e;color:#f4efe6;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        var nextUrl = ${safeRedirect};
        var preferRedirect = ${preferRedirect ? 'true' : 'false'};
        if (!preferRedirect) {
          try {
            if (window.opener && !window.opener.closed) {
              window.opener.postMessage(msg, window.location.origin);
              window.close();
              return;
            }
          } catch (e) {}
        }
        window.location.replace(nextUrl);
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
