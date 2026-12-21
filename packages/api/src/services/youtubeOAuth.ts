import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

export const YT_STATE_COOKIE_NAME = 'yt_oauth_state_nonce';
export const YT_SESSION_COOKIE_NAME = 'yt_oauth_session';
export const YT_CALLBACK_PATH = '/api/youtube/callback';

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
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
  __gcYtSessions?: Map<string, YouTubeSession>;
};

const pendingStates = (globalStore.__gcYtPendingStates ??= new Map());
const sessions = (globalStore.__gcYtSessions ??= new Map());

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

export function createOAuthStateWithPkce(): {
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

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeOAuthStateWithPkce(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: true; codeVerifier: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { valid: false };
  }
  return { valid: true, codeVerifier: entry.codeVerifier };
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

export function deleteYouTubeSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'YouTube authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'YouTube connected! This window will close automatically.'
    : 'YouTube connection failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GullyCast YouTube Connect</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#141210;color:#f4efe6;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
            return;
          }
        } catch (e) {}
        setTimeout(function () { window.location.href = '/admin'; }, 800);
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
