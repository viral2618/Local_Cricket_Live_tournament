import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../services/supabase';
import { getJwtSecret } from '../services/jwtSecret';
import { emitStreamsChanged, emitToMatch } from '../services/socketHub';
import { invalidateStreamsCache } from './stream';
import { invalidateMatchesCache } from './matches';
import {
  DEFAULT_YT_SYNC_DELAY_SEC,
  LATENCY_DEFAULT_DELAY_SEC,
  getMatchClockState,
  getStreamEpoch,
  getStreamOffsetSec,
  isManualStreamEpoch,
  isStreamEpochCalibratedAsync,
  markMatchClockRunning,
  pickCanonicalStream,
  resumeMatchStreamClock,
  setStreamEpoch,
  setStreamLatencyProfile,
  setStreamOffsetSec,
  setStreamSyncDelay,
} from '../services/streamEpoch';
import {
  YT_CALLBACK_PATH,
  YT_COOKIE_SCOPE_PATH,
  YT_SESSION_COOKIE_NAME,
  YT_STATE_COOKIE_NAME,
  buildReturnToRedirectUrl,
  consumeOAuthStateWithPkceAsync,
  createOAuthStateWithPkce,
  createSessionId,
  deleteYouTubeSession,
  getGoogleOAuthCredentials,
  getYouTubeRedirectUri,
  getYouTubeSessionAsync,
  isAllowedRequestOrigin,
  parseCookieHeader,
  peekOAuthStateMeta,
  renderOAuthCallbackHtml,
  saveYouTubeSession,
  type YouTubeSession,
} from '../services/youtubeOAuth';
import multer from 'multer';
import { isFfmpegAvailable, registerRelayTarget } from '../services/ytRtmpRelay';
import { authMiddleware } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { logAdminAction } from '../services/auditLog';
import { markStreamLive, terminateMatchStreams } from '../services/streamLifecycle';
import {
  clearCustomTemplate,
  enqueueYouTubeThumbnailJob,
  getCustomTemplateBuffer,
  getThumbnailJobStatus,
  hasCustomTemplate,
  saveCustomTemplateImage,
} from '../services/ytThumbnail';

const router = Router();
const templateUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (ok) cb(null, true);
    else cb(new Error('Only PNG, JPG, or WebP template images are allowed.'));
  },
});

function adminOnly(req: Request, res: Response, next: () => void) {
  if ((req as any).user?.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden — admin access required.' });
  }
  next();
}

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';

const LATENCY_SYNC_DELAY_SEC = LATENCY_DEFAULT_DELAY_SEC;

function isHttpsReq(req: Request): boolean {
  const fwdProto = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(fwdProto) ? fwdProto[0] : fwdProto;
  if (typeof proto === 'string' && proto.trim()) {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, sessionId: string) {
  const isHttps = isHttpsReq(req);
  res.cookie(YT_SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = isHttpsReq(req);
  res.clearCookie(YT_SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

function setStateCookie(req: Request, res: Response, nonce: string) {
  const isHttps = isHttpsReq(req);
  res.cookie(YT_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: YT_COOKIE_SCOPE_PATH,
    maxAge: 10 * 60 * 1000,
  });
}

function clearStateCookie(req: Request, res: Response) {
  const isHttps = isHttpsReq(req);
  const baseOpts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
  };
  res.clearCookie(YT_STATE_COOKIE_NAME, { ...baseOpts, path: YT_COOKIE_SCOPE_PATH });
  res.clearCookie(YT_STATE_COOKIE_NAME, { ...baseOpts, path: YT_CALLBACK_PATH });
}

async function getSessionFromReqAsync(req: Request): Promise<{ sessionId: string; session: YouTubeSession } | null> {
  const cookies = parseCookieHeader(req.headers.cookie);
  const sessionId = cookies[YT_SESSION_COOKIE_NAME];
  if (!sessionId) return null;
  const session = await getYouTubeSessionAsync(sessionId);
  if (!session) return null;
  return { sessionId, session };
}

function requireSameOriginMutation(req: Request, res: Response): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (!isAllowedRequestOrigin(origin)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return false;
  }
  return true;
}

function readOptionalAdminUser(req: Request): { id: string; role: string } | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token.trim(), getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    }) as { id?: string; role?: string };
    if (payload?.id && payload?.role) return { id: payload.id, role: payload.role };
    return null;
  } catch {
    return null;
  }
}

async function ensureFreshAccessToken(
  sessionId: string,
  session: YouTubeSession
): Promise<string | null> {
  if (session.expiresAt > Date.now() + 60_000) return session.accessToken;
  if (!session.refreshToken) return null;

  const creds = getGoogleOAuthCredentials();
  if (!creds) return null;

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) return null;

  const data = (await resp.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
  } | null;
  if (!data?.access_token) return null;

  const updated: YouTubeSession = {
    ...session,
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  saveYouTubeSession(sessionId, updated);
  return updated.accessToken;
}

async function ytFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${YOUTUBE_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

function extractYtError(data: any, fallback: string): { message: string; reason?: string } {
  const err = data?.error;
  if (typeof err === 'string') return { message: err };
  const reason = err?.errors?.[0]?.reason as string | undefined;
  const message = (err?.message as string | undefined) || fallback;
  return { message, reason };
}

function isEmbedSettingError(info: { message: string; reason?: string }): boolean {
  const reason = String(info.reason || '').toLowerCase();
  return (
    reason === 'invalidembedsetting' ||
    reason === 'embedsettinginvalid' ||
    reason === 'embeddingdisabled' ||
    /embed\s*setting|embedding\s*(?:is\s*)?(?:not\s*(?:allowed|enabled)|disabled)|invalid.*embed/i.test(info.message)
  );
}

function classifyYtError(info: { message: string; reason?: string }): {
  errorCode: 'api_disabled' | 'live_not_enabled' | 'embed_not_allowed' | 'unknown';
  setupError: string;
  enableApiUrl?: string;
} {
  const urlMatch = info.message.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/apis\/api\/youtube\.googleapis\.com\/[^\s"']+/i);
  const isApiDisabled =
    info.reason === 'accessNotConfigured' ||
    info.reason === 'serviceDisabled' ||
    /youtube data api v3 has not been used|is disabled\. enable it/i.test(info.message);

  if (isApiDisabled) {
    return {
      errorCode: 'api_disabled',
      setupError:
        'YouTube Data API v3 is disabled in your Google Cloud project. Enable it in Google Cloud Console, wait 1–2 minutes, then click Recheck.',
      enableApiUrl:
        urlMatch?.[0] ||
        'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
    };
  }

  if (info.reason === 'liveStreamingNotEnabled') {
    return {
      errorCode: 'live_not_enabled',
      setupError:
        'Live streaming is not enabled on this YouTube channel yet. Enable it in YouTube Studio (takes up to 24 hours the first time).',
    };
  }

  if (isEmbedSettingError(info)) {
    return {
      errorCode: 'embed_not_allowed',
      setupError:
        'This YouTube channel does not allow live stream embedding yet. Open YouTube Studio → Settings → Channel → Feature eligibility → enable Advanced features.',
    };
  }

  return { errorCode: 'unknown', setupError: info.message };
}

// GET /api/youtube/config-status
router.get('/config-status', (_req, res) => {
  res.json({
    configured: Boolean(getGoogleOAuthCredentials()),
    redirectUri: getYouTubeRedirectUri(),
  });
});

// GET /api/youtube/auth/url — returns Google OAuth URL for popup or PWA same-tab redirect (admin only)
router.get('/auth/url', authMiddleware, adminOnly, (req, res) => {
  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    return res.status(400).json({
      error: 'Google OAuth credentials are not configured yet.',
      configured: false,
      redirectUri: getYouTubeRedirectUri(),
    });
  }

  const mode = req.query.mode === 'redirect' ? 'redirect' : 'popup';
  const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : '/admin/live';
  const { state, nonce, codeChallenge } = createOAuthStateWithPkce({ mode, returnTo });
  setStateCookie(req, res, nonce);

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: getYouTubeRedirectUri(),
    response_type: 'code',
    scope: YOUTUBE_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  res.json({ url: `${GOOGLE_AUTH_URL}?${params.toString()}`, mode });
});

// GET /api/youtube/callback (handles both /callback and /callback/)
async function handleCallback(req: Request, res: Response) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const stateMeta = peekOAuthStateMeta(state);

  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    clearStateCookie(req, res);
    return res
      .status(400)
      .send(renderOAuthCallbackHtml(false, 'Google OAuth is not configured on the server.', stateMeta || undefined));
  }

  const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
  if (oauthErr) {
    clearStateCookie(req, res);
    if (stateMeta?.mode === 'redirect') {
      return res.redirect(302, buildReturnToRedirectUrl(stateMeta.returnTo, false, oauthErr));
    }
    return res.status(400).send(renderOAuthCallbackHtml(false, oauthErr, stateMeta || undefined));
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const nonce = cookies[YT_STATE_COOKIE_NAME];
  clearStateCookie(req, res);

  const check = await consumeOAuthStateWithPkceAsync(state, nonce);
  if (!code || !check.valid) {
    if (stateMeta?.mode === 'redirect') {
      return res.redirect(
        302,
        buildReturnToRedirectUrl(stateMeta.returnTo, false, 'Invalid or expired OAuth state. Please try again.')
      );
    }
    return res
      .status(400)
      .send(renderOAuthCallbackHtml(false, 'Invalid or expired OAuth state. Please try again.', stateMeta || undefined));
  }

  const flowOpts = { mode: check.mode, returnTo: check.returnTo };

  try {
    const tokenBody = new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: getYouTubeRedirectUri(),
      grant_type: 'authorization_code',
      code_verifier: check.codeVerifier,
    });

    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
    });

    const tokenJson = (await tokenResp.json().catch(() => null)) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
      error?: string;
    } | null;

    if (!tokenResp.ok || !tokenJson?.access_token) {
      const msg = tokenJson?.error_description || tokenJson?.error || 'Token exchange failed';
      if (check.mode === 'redirect') {
        return res.redirect(302, buildReturnToRedirectUrl(check.returnTo, false, msg));
      }
      return res.status(400).send(renderOAuthCallbackHtml(false, msg, flowOpts));
    }

    let channelId: string | undefined;
    let channelTitle: string | undefined;
    let channelThumbnail: string | undefined;

    try {
      const ch = await ytFetch(tokenJson.access_token, '/channels?part=snippet&mine=true');
      const item = ch.data?.items?.[0];
      if (item) {
        channelId = item.id;
        channelTitle = item.snippet?.title;
        channelThumbnail = item.snippet?.thumbnails?.default?.url;
      }
    } catch {}

    const sessionId = createSessionId();
    saveYouTubeSession(sessionId, {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      expiresAt: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
      channelId,
      channelTitle,
      channelThumbnail,
      createdAt: Date.now(),
    });

    setSessionCookie(req, res, sessionId);
    if (check.mode === 'redirect') {
      return res.redirect(302, buildReturnToRedirectUrl(check.returnTo, true));
    }
    return res.status(200).send(renderOAuthCallbackHtml(true, undefined, flowOpts));
  } catch (err: any) {
    const msg = err?.message || 'Unexpected OAuth callback error';
    if (check.mode === 'redirect') {
      return res.redirect(302, buildReturnToRedirectUrl(check.returnTo, false, msg));
    }
    return res.status(500).send(renderOAuthCallbackHtml(false, msg, flowOpts));
  }
}

router.get('/callback', handleCallback);
router.get('/callback/', handleCallback);

// GET /api/youtube/status — connection & live-streaming readiness check (admin only)
router.get('/status', authMiddleware, adminOnly, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const configured = Boolean(getGoogleOAuthCredentials());
  const redirectUri = getYouTubeRedirectUri();

  const found = await getSessionFromReqAsync(req);
  if (!found) {
    return res.json({ connected: false, configured, redirectUri });
  }

  try {
    const token = await ensureFreshAccessToken(found.sessionId, found.session);
    if (!token) {
      deleteYouTubeSession(found.sessionId);
      clearSessionCookie(req, res);
      return res.json({ connected: false, configured, redirectUri, reason: 'expired' });
    }

    const ch = await ytFetch(token, '/channels?part=snippet&mine=true');
    if (ch.status === 401) {
      deleteYouTubeSession(found.sessionId);
      clearSessionCookie(req, res);
      return res.json({ connected: false, configured, redirectUri, reason: 'revoked' });
    }

    const item = ch.data?.items?.[0];
    const channelId = item?.id || found.session.channelId;
    const channelTitle = item?.snippet?.title || found.session.channelTitle;
    const channelThumbnail = item?.snippet?.thumbnails?.default?.url || found.session.channelThumbnail;

    if (channelId || channelTitle) {
      saveYouTubeSession(found.sessionId, {
        ...found.session,
        channelId,
        channelTitle,
        channelThumbnail,
      });
    }

    // Check if YouTube Live is enabled on this channel without creating a broadcast
    const liveCheck = await ytFetch(
      token,
      '/liveBroadcasts?part=id,snippet,status,contentDetails&mine=true&maxResults=5'
    );

    let liveEnabled = liveCheck.ok;
    let setupError: string | undefined;
    let errorCode: 'api_disabled' | 'live_not_enabled' | 'embed_not_allowed' | 'unknown' | undefined;
    let enableApiUrl: string | undefined;

    if (!ch.ok && ch.status === 403) {
      const chInfo = extractYtError(ch.data, 'Unable to read YouTube channel.');
      const classified = classifyYtError(chInfo);
      if (classified.errorCode === 'api_disabled') {
        liveEnabled = false;
        errorCode = classified.errorCode;
        setupError = classified.setupError;
        enableApiUrl = classified.enableApiUrl;
      }
    }

    if (!liveCheck.ok && !errorCode) {
      const info = extractYtError(liveCheck.data, 'Unable to check live streaming status.');
      const classified = classifyYtError(info);
      liveEnabled = false;
      errorCode = classified.errorCode;
      setupError = classified.setupError;
      enableApiUrl = classified.enableApiUrl;
    }

    const broadcasts = (liveCheck.data?.items || []).map((b: any) => ({
      id: b.id,
      title: b.snippet?.title,
      lifeCycleStatus: b.status?.lifeCycleStatus,
      privacyStatus: b.status?.privacyStatus,
      watchUrl: `https://www.youtube.com/watch?v=${b.id}`,
      boundStreamId: b.contentDetails?.boundStreamId || null,
    }));

    const relayAvailable = await isFfmpegAvailable();

    return res.json({
      connected: true,
      configured,
      redirectUri,
      channelId,
      channelTitle,
      channelThumbnail,
      hasChannel: Boolean(item || channelId),
      liveEnabled,
      errorCode,
      enableApiUrl,
      setupError,
      broadcasts,
      relayAvailable,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to check YouTube status' });
  }
});

// POST /api/youtube/go-live — create stream + broadcast + bind + attach to match (admin only)
router.post('/go-live', csrfProtection, authMiddleware, adminOnly, async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = await getSessionFromReqAsync(req);
  if (!found) return res.status(401).json({ error: 'Connect your YouTube account first.' });

  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) {
    deleteYouTubeSession(found.sessionId);
    clearSessionCookie(req, res);
    return res.status(401).json({ error: 'YouTube session expired. Please reconnect.' });
  }

  const {
    matchId,
    title,
    description = 'Live cricket match powered by GullyCast',
    privacyStatus = 'unlisted',
    latencyPreference = 'ultraLow',
    cameraName = 'Main Camera',
    autoThumbnail = true,
  } = req.body || {};

  const cleanTitle = String(title || '').trim().slice(0, 95);
  if (!cleanTitle) return res.status(400).json({ error: 'Broadcast title is required.' });

  const safePrivacy = privacyStatus === 'public' ? 'public' : 'unlisted';
  const safeLatency: 'ultraLow' | 'low' | 'normal' =
    latencyPreference === 'low' || latencyPreference === 'normal' ? latencyPreference : 'ultraLow';
  const safeCamera = String(cameraName || 'Main Camera').trim().slice(0, 60) || 'Main Camera';
  const shouldAutoThumb = autoThumbnail !== false;

  try {
    // 1. Create reusable RTMP stream
    const streamRes = await ytFetch(token, '/liveStreams?part=snippet,cdn,status', {
      method: 'POST',
      body: JSON.stringify({
        snippet: {
          title: `${cleanTitle} (${safeCamera})`.slice(0, 120),
        },
        cdn: {
          frameRate: '30fps',
          ingestionType: 'rtmp',
          resolution: '720p',
        },
      }),
    });
    if (!streamRes.ok) {
      const info = extractYtError(streamRes.data, 'Failed to create YouTube live stream.');
      const classified = classifyYtError(info);
      return res.status(streamRes.status >= 400 && streamRes.status < 500 ? 400 : 500).json({
        error: classified.setupError || info.message,
        reason: info.reason,
        errorCode: classified.errorCode,
        enableApiUrl: classified.enableApiUrl,
      });
    }

    const ytStream = streamRes.data;
    const streamId = ytStream.id as string;
    const ingestion = ytStream.cdn?.ingestionInfo || {};
    const rtmpServerUrl = String(ingestion.ingestionAddress || '');
    const streamKey = String(ingestion.streamName || '');
    const rtmpFullUrl = rtmpServerUrl && streamKey ? `${rtmpServerUrl}/${streamKey}` : '';

    // 2. Create broadcast with embed + ultra-low latency + auto-start enabled.
    // If the channel hasn't unlocked YouTube's Advanced Features ("Embed live streams"),
    // YouTube rejects `enableEmbed: true` with invalidEmbedSetting — retry without the flag
    // so Go Live still succeeds smoothly and return a clear warning for the organiser.
    const startIso = new Date(Date.now() + 5000).toISOString();
    const createBroadcast = (includeEmbed: boolean) => {
      const contentDetails: Record<string, unknown> = {
        enableAutoStart: true,
        enableAutoStop: false,
        enableDvr: true,
        latencyPreference: safeLatency,
      };
      if (includeEmbed) contentDetails.enableEmbed = true;
      return ytFetch(
        token,
        '/liveBroadcasts?part=snippet,status,contentDetails',
        {
          method: 'POST',
          body: JSON.stringify({
            snippet: {
              title: cleanTitle,
              description: String(description).slice(0, 4000),
              scheduledStartTime: startIso,
            },
            status: {
              privacyStatus: safePrivacy,
              selfDeclaredMadeForKids: false,
            },
            contentDetails,
          }),
        }
      );
    };

    let broadcastRes = await createBroadcast(true);
    let retriedWithoutEmbed = false;
    if (!broadcastRes.ok) {
      const firstInfo = extractYtError(broadcastRes.data, 'Failed to create YouTube broadcast.');
      if (isEmbedSettingError(firstInfo)) {
        retriedWithoutEmbed = true;
        console.warn('[YouTube] invalidEmbedSetting on broadcast insert — retrying without enableEmbed flag.');
        broadcastRes = await createBroadcast(false);
      } else {
        const classified = classifyYtError(firstInfo);
        return res.status(broadcastRes.status >= 400 && broadcastRes.status < 500 ? 400 : 500).json({
          error: classified.setupError || firstInfo.message,
          reason: firstInfo.reason,
          errorCode: classified.errorCode,
          enableApiUrl: classified.enableApiUrl,
        });
      }
    }
    if (!broadcastRes.ok) {
      const info = extractYtError(broadcastRes.data, 'Failed to create YouTube broadcast.');
      const classified = classifyYtError(info);
      return res.status(broadcastRes.status >= 400 && broadcastRes.status < 500 ? 400 : 500).json({
        error: classified.setupError || info.message,
        reason: info.reason,
        errorCode: classified.errorCode,
        enableApiUrl: classified.enableApiUrl,
      });
    }

    const broadcastId = broadcastRes.data.id as string;
    const ytEmbedFlag = broadcastRes.data?.contentDetails?.enableEmbed;
    const embedEnabled = retriedWithoutEmbed
      ? ytEmbedFlag === true
      : ytEmbedFlag !== false;
    const embedWarning = embedEnabled
      ? undefined
      : 'Broadcast ready hai! Lekin is YouTube channel par "Embed live streams" abhi OFF hai, isliye GullyCast Watch / Reels player me video block ho sakta hai. Permanent fix: YouTube Studio → Settings → Channel → Feature eligibility → Advanced features enable karein.';

    // 3. Bind broadcast to RTMP stream
    const bindParams = new URLSearchParams({
      id: broadcastId,
      part: 'id,contentDetails',
      streamId,
    });
    const bindRes = await ytFetch(token, `/liveBroadcasts/bind?${bindParams.toString()}`, {
      method: 'POST',
    });
    if (!bindRes.ok) {
      const info = extractYtError(bindRes.data, 'Failed to bind YouTube broadcast to stream.');
      return res.status(400).json({ error: info.message, reason: info.reason });
    }

    const watchUrl = `https://www.youtube.com/watch?v=${broadcastId}`;
    const embedUrl = `https://www.youtube.com/embed/${broadcastId}`;

    // 4. Configure realistic camera-to-player delay, lock to canonical/paused match clock, and record offsetSec
    await setStreamLatencyProfile(watchUrl, safeLatency);
    const syncDelaySec = await setStreamSyncDelay(watchUrl, LATENCY_SYNC_DELAY_SEC[safeLatency], { manual: false });
    let sharedEpochMs: number | null = null;
    let clockPausedResumed: { epochMs: number; offsetSec: number; delaySec: number; resumedFromSec: number } | null = null;
    if (matchId) {
      const clock = await getMatchClockState(String(matchId));
      if (clock) {
        clockPausedResumed = await resumeMatchStreamClock(String(matchId), watchUrl);
        sharedEpochMs = clockPausedResumed.epochMs;
      } else {
        const { data: existingStreams } = await supabase
          .from('streams')
          .select('id, camera_name, rtmp_key, hls_url, is_active, health_state')
          .eq('match_id', String(matchId))
          .eq('is_active', true);
        const { stream: canonical } = pickCanonicalStream(existingStreams || []);
        if (canonical?.hls_url) {
          const ep = await getStreamEpoch(String(canonical.hls_url));
          if (ep) sharedEpochMs = ep;
        }
        if (!sharedEpochMs) {
          for (const s of existingStreams || []) {
            const ep = await getStreamEpoch(String((s as any).hls_url || ''));
            if (ep) { sharedEpochMs = ep; break; }
          }
        }
      }
    }
    const nowEpoch = Date.now();
    const effectiveEpoch = sharedEpochMs ?? nowEpoch;
    await setStreamEpoch(watchUrl, effectiveEpoch, { manual: false });
    // Secondary cameras / resumed segments store their start offset relative to the unified match clock
    const offsetSec = clockPausedResumed
      ? clockPausedResumed.offsetSec
      : sharedEpochMs
        ? Math.max(0, Math.round((nowEpoch - sharedEpochMs) / 1000))
        : 0;
    await setStreamOffsetSec(watchUrl, offsetSec);

    // 5. Optionally attach directly to the GullyCast match if admin owns it
    let savedToMatch = false;
    let matchStreamId: string | null = null;
    const admin = readOptionalAdminUser(req);
    if (matchId && admin?.role === 'admin') {
      const { data: matchRow } = await supabase
        .from('matches')
        .select('id, created_by, streaming_enabled')
        .eq('id', String(matchId))
        .single();
      if (matchRow && (matchRow as any).created_by === admin.id) {
        const key = safeCamera.toLowerCase().replace(/\s+/g, '_');
        const { data: createdStream } = await supabase
          .from('streams')
          .insert({
            match_id: String(matchId),
            camera_name: safeCamera,
            rtmp_key: key,
            hls_url: watchUrl,
            stream_key: `yt_${broadcastId}`,
            is_active: true,
          })
          .select('id')
          .single();
        if (createdStream) {
          savedToMatch = true;
          matchStreamId = (createdStream as any).id;
          if ((matchRow as any).streaming_enabled === false) {
            await supabase.from('matches').update({ streaming_enabled: true }).eq('id', String(matchId));
            invalidateMatchesCache();
            emitToMatch(String(matchId), 'match:update', { matchId: String(matchId), streaming_enabled: true });
          }
          invalidateStreamsCache(String(matchId));
          emitStreamsChanged(String(matchId), 'created');
          await markStreamLive(String(matchId), {
            streamId: matchStreamId,
            streamUrl: watchUrl,
            ytVideoId: broadcastId,
          });
          const resumed = clockPausedResumed ?? await resumeMatchStreamClock(String(matchId), watchUrl);
          const nowMs = Date.now();
          emitToMatch(String(matchId), 'stream:epoch', {
            epochMs: resumed.epochMs,
            serverNowMs: nowMs,
            url: watchUrl,
            delaySec: syncDelaySec,
            paused: false,
            frozenSec: resumed.resumedFromSec,
            epochSeconds: Math.floor(resumed.resumedFromSec),
          });
          emitToMatch(String(matchId), 'sync:state', {
            matchId: String(matchId),
            mode: 'yt',
            serverNowMs: nowMs,
            epochMs: resumed.epochMs,
            delaySec: syncDelaySec,
            targetVideoSec: resumed.resumedFromSec,
            paused: false,
            frozenSec: resumed.resumedFromSec,
          });
          emitToMatch(String(matchId), 'stream:feed:online', { matchId: String(matchId), url: watchUrl, resumedFromSec: resumed.resumedFromSec });
        }
      }
    }

    const [relayAvailable] = await Promise.all([isFfmpegAvailable()]);
    const ownerUserId = String((req as any).user?.id || '');
    const relayId = registerRelayTarget({
      rtmpServerUrl,
      streamKey,
      broadcastId,
      streamId,
      matchId: matchId ? String(matchId) : undefined,
      matchStreamId,
      watchUrl,
      ownerUserId,
    });
    logAdminAction({
      actor: String((req as any).user?.email || ownerUserId || 'admin'),
      action: 'youtube.go_live',
      target: matchId ? `match:${String(matchId)}` : `broadcast:${broadcastId}`,
      detail: `${safeCamera} (${safePrivacy}, ${safeLatency})`,
    });

    // 6. Optional custom YouTube thumbnail upload (non-blocking background task, no bundled templates/auto-poster)
    let thumbnailStatus: 'queued' | 'applied' | 'skipped' | 'failed' = 'skipped';
    let thumbnailMessage = '';
    const customThumbReady = shouldAutoThumb ? await hasCustomTemplate() : false;
    if (shouldAutoThumb && customThumbReady) {
      const queued = enqueueYouTubeThumbnailJob({
        accessToken: token,
        broadcastId,
        matchId: matchId ? String(matchId) : undefined,
      });
      thumbnailStatus = queued.status;
      thumbnailMessage = queued.message;
    }

    return res.status(201).json({
      broadcastId,
      streamId,
      watchUrl,
      embedUrl,
      rtmpServerUrl,
      streamKey,
      rtmpFullUrl,
      privacyStatus: safePrivacy,
      latencyPreference: safeLatency,
      syncDelaySec,
      offsetSec,
      savedToMatch,
      matchStreamId,
      relayId,
      relayAvailable,
      thumbnailStatus,
      thumbnailMessage,
      usedCustomTemplate: customThumbReady,
      embedEnabled,
      embedWarning,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unexpected error creating YouTube live broadcast' });
  }
});

// GET /api/youtube/thumbnail-status/:broadcastId — poll non-blocking background thumbnail upload status (admin only)
router.get('/thumbnail-status/:broadcastId', authMiddleware, adminOnly, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const broadcastId = String(req.params.broadcastId || '').trim();
  if (!broadcastId) {
    return res.status(400).json({ error: 'broadcastId is required' });
  }
  const job = getThumbnailJobStatus(broadcastId);
  if (!job) {
    return res.json({ status: 'unknown' });
  }
  return res.json(job);
});

// GET /api/youtube/thumbnail-template — check if a custom thumbnail image is uploaded (admin only)
router.get('/thumbnail-template', authMiddleware, adminOnly, async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const custom = await hasCustomTemplate();
  return res.json({ hasCustomTemplate: custom });
});

// GET /api/youtube/thumbnail-template/image — preview current custom thumbnail (admin only)
router.get('/thumbnail-template/image', authMiddleware, adminOnly, async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const buf = await getCustomTemplateBuffer();
  if (!buf) return res.status(404).end();
  res.setHeader('Content-Type', 'image/jpeg');
  return res.send(buf);
});

// POST /api/youtube/thumbnail-template — upload a custom thumbnail image (normalized to 1280x720 JPEG <2MB in RAM)
router.post(
  '/thumbnail-template',
  csrfProtection,
  authMiddleware,
  adminOnly,
  (req, res, next) => {
    templateUpload.single('template')(req, res, (err: any) => {
      if (err) return res.status(400).json({ error: err?.message || 'Invalid thumbnail image' });
      next();
    });
  },
  async (req, res) => {
    if (!requireSameOriginMutation(req, res)) return;
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Select a PNG, JPG, or WebP thumbnail image.' });
    }
    try {
      const saved = await saveCustomTemplateImage(req.file.buffer, req.file.mimetype);
      return res.json({ success: true, hasCustomTemplate: true, bytes: saved.bytes });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Could not process thumbnail image.' });
    }
  }
);

// DELETE /api/youtube/thumbnail-template — clear the uploaded custom thumbnail
router.delete('/thumbnail-template', csrfProtection, authMiddleware, adminOnly, async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  await clearCustomTemplate();
  return res.json({ success: true, hasCustomTemplate: false });
});

// GET /api/youtube/stream-status/:streamId — poll camera ingestion health (admin only)
router.get('/stream-status/:streamId', authMiddleware, adminOnly, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const found = await getSessionFromReqAsync(req);
  if (!found) return res.status(401).json({ error: 'Not connected to YouTube.' });
  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) return res.status(401).json({ error: 'YouTube session expired.' });

  const streamId = String(req.params.streamId || '').trim();
  const broadcastId = typeof req.query.broadcastId === 'string' ? req.query.broadcastId.trim() : '';

  const [streamRes, broadcastRes] = await Promise.all([
    ytFetch(token, `/liveStreams?part=status&id=${encodeURIComponent(streamId)}`),
    broadcastId
      ? ytFetch(token, `/liveBroadcasts?part=status&id=${encodeURIComponent(broadcastId)}`)
      : Promise.resolve({ ok: true, status: 200, data: null }),
  ]);

  const sStatus = streamRes.data?.items?.[0]?.status || {};
  const bStatus = broadcastRes.data?.items?.[0]?.status || {};

  return res.json({
    streamStatus: sStatus.streamStatus || 'unknown',
    healthStatus: sStatus.healthStatus?.status || 'unknown',
    lifeCycleStatus: bStatus.lifeCycleStatus || 'unknown',
  });
});

// POST /api/youtube/transition — state-aware transition (testing | live | complete) (admin only)
router.post('/transition', csrfProtection, authMiddleware, adminOnly, async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = await getSessionFromReqAsync(req);
  if (!found) return res.status(401).json({ error: 'Not connected to YouTube.' });
  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) return res.status(401).json({ error: 'YouTube session expired.' });

  const {
    broadcastId,
    broadcastStatus,
    latencyPreference = 'ultraLow',
    matchId,
    cameraName = 'Main Camera',
  } = req.body || {};
  if (!broadcastId || !['testing', 'live', 'complete'].includes(broadcastStatus)) {
    return res.status(400).json({ error: 'Valid broadcastId and broadcastStatus are required.' });
  }

  const safeBroadcastId = String(broadcastId).trim();
  const safeLatency: 'ultraLow' | 'low' | 'normal' =
    latencyPreference === 'low' || latencyPreference === 'normal' ? latencyPreference : 'ultraLow';
  const safeCamera = String(cameraName || 'Main Camera').trim().slice(0, 60) || 'Main Camera';
  const watchUrl = `https://www.youtube.com/watch?v=${safeBroadcastId}`;

  async function ensureStreamAttachedAndSynced(
    resolvedLatency: 'ultraLow' | 'low' | 'normal' = safeLatency,
    transitionOpts?: { freshStart?: boolean }
  ) {
    const targetDelaySec = LATENCY_SYNC_DELAY_SEC[resolvedLatency];
    await setStreamLatencyProfile(watchUrl, resolvedLatency);
    await setStreamSyncDelay(watchUrl, targetDelaySec);
    let sharedEpochMs: number | null = null;
    let attached = false;

    if (matchId) {
      const mid = String(matchId);
      const { data: existingStreams } = await supabase
        .from('streams')
        .select('id, hls_url, is_active')
        .eq('match_id', mid);

      for (const s of existingStreams || []) {
        const url = String((s as any).hls_url || '');
        if (!url || url === watchUrl) continue;
        if (!(s as any).is_active) continue;
        const ep = await getStreamEpoch(url);
        if (ep) {
          sharedEpochMs = ep;
          break;
        }
      }

      const existingSelf = (existingStreams || []).find(
        (s: any) => String(s.hls_url || '').includes(safeBroadcastId)
      ) as any;

      const admin = readOptionalAdminUser(req);
      if (admin?.role === 'admin') {
        const { data: matchRow } = await supabase
          .from('matches')
          .select('id, created_by, streaming_enabled')
          .eq('id', mid)
          .single();
        if (matchRow && (matchRow as any).created_by === admin.id) {
          if ((matchRow as any).streaming_enabled === false) {
            await supabase.from('matches').update({ streaming_enabled: true }).eq('id', mid);
            invalidateMatchesCache();
            emitToMatch(mid, 'match:update', { matchId: mid, streaming_enabled: true });
          }
          if (existingSelf) {
            await supabase
              .from('streams')
              .update({ is_active: true, health_state: 'ok', health_fails: 0 })
              .eq('id', existingSelf.id);
            invalidateStreamsCache(mid);
            emitStreamsChanged(mid, 'updated');
            attached = true;
          } else {
            const key = safeCamera.toLowerCase().replace(/\s+/g, '_');
            const { data: created } = await supabase
              .from('streams')
              .insert({
                match_id: mid,
                camera_name: safeCamera,
                rtmp_key: key,
                hls_url: watchUrl,
                stream_key: `yt_${safeBroadcastId}`,
                is_active: true,
              })
              .select('id')
              .single();
            if (created) {
              attached = true;
              invalidateStreamsCache(mid);
              emitStreamsChanged(mid, 'created');
            }
          }
          if (attached) {
            await markStreamLive(mid, { streamUrl: watchUrl, ytVideoId: safeBroadcastId });
            const clock = await getMatchClockState(mid);
            const [isManualEp, isCalEp, curOffset] = await Promise.all([
              isManualStreamEpoch(watchUrl),
              isStreamEpochCalibratedAsync(watchUrl),
              getStreamOffsetSec(watchUrl),
            ]);
            const shouldFreshAnchor = Boolean(
              transitionOpts?.freshStart &&
              !clock?.paused &&
              !isManualEp &&
              !isCalEp &&
              curOffset === 0
            );
            const resumed = shouldFreshAnchor
              ? await (async () => {
                  const ep = Date.now();
                  await setStreamEpoch(watchUrl, ep, { manual: false, calibrated: false });
                  await markMatchClockRunning(mid, watchUrl, 0);
                  return { epochMs: ep, offsetSec: 0, delaySec: targetDelaySec, resumedFromSec: 0 };
                })()
              : clock
                ? await resumeMatchStreamClock(mid, watchUrl)
                : await (async () => {
                    const ep = sharedEpochMs ?? Date.now();
                    await setStreamEpoch(watchUrl, ep, { manual: false });
                    return await resumeMatchStreamClock(mid, watchUrl);
                  })();
            sharedEpochMs = resumed.epochMs;
            const nowMs = Date.now();
            emitToMatch(mid, 'stream:epoch', {
              epochMs: resumed.epochMs,
              serverNowMs: nowMs,
              url: watchUrl,
              delaySec: targetDelaySec,
              paused: false,
              frozenSec: resumed.resumedFromSec,
              epochSeconds: Math.floor(resumed.resumedFromSec),
            });
            emitToMatch(mid, 'sync:state', {
              matchId: mid,
              mode: 'yt',
              serverNowMs: nowMs,
              epochMs: resumed.epochMs,
              delaySec: targetDelaySec,
              targetVideoSec: resumed.resumedFromSec,
              paused: false,
              frozenSec: resumed.resumedFromSec,
            });
            emitToMatch(mid, 'stream:feed:online', { matchId: mid, url: watchUrl, resumedFromSec: resumed.resumedFromSec });
            emitToMatch(mid, 'stream:reload', { matchId: mid });
          }
        }
      }
    }

    await setStreamLatencyProfile(watchUrl, resolvedLatency);
    await setStreamSyncDelay(watchUrl, targetDelaySec, { manual: false });
    if (!(await getStreamEpoch(watchUrl))) {
      await setStreamEpoch(watchUrl, sharedEpochMs ?? Date.now(), { manual: false });
    }
    return attached;
  }

  async function sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // 1. Inspect current broadcast lifecycle & bound stream status first
  const bCheck = await ytFetch(
    token,
    `/liveBroadcasts?part=status,contentDetails&id=${encodeURIComponent(safeBroadcastId)}`
  );
  const bItem = bCheck.data?.items?.[0];
  let currentLife: string = bItem?.status?.lifeCycleStatus || 'unknown';
  const boundStreamId: string = bItem?.contentDetails?.boundStreamId || '';
  const autoStartEnabled = Boolean(bItem?.contentDetails?.enableAutoStart);
  const ytActualLatency = bItem?.contentDetails?.latencyPreference;
  const effectiveLatency: 'ultraLow' | 'low' | 'normal' =
    ytActualLatency === 'ultraLow' || ytActualLatency === 'low' || ytActualLatency === 'normal'
      ? ytActualLatency
      : safeLatency;

  if (!bItem && bCheck.ok) {
    return res.status(404).json({ error: 'Broadcast not found on your YouTube channel.' });
  }

  let latestStreamStatus = 'unknown';
  if (broadcastStatus === 'live' && boundStreamId) {
    const sCheck = await ytFetch(
      token,
      `/liveStreams?part=status&id=${encodeURIComponent(boundStreamId)}`
    );
    latestStreamStatus = sCheck.data?.items?.[0]?.status?.streamStatus || 'unknown';
  }

  // Handle already-in-target or terminal states gracefully
  if (broadcastStatus === 'live') {
    if (currentLife === 'live' || currentLife === 'liveStarting') {
      const attached = await ensureStreamAttachedAndSynced(effectiveLatency);
      return res.json({
        broadcastId: safeBroadcastId,
        lifeCycleStatus: currentLife,
        streamStatus: latestStreamStatus,
        alreadyLive: true,
        attached,
        message:
          currentLife === 'live'
            ? 'Broadcast is LIVE and synced with the match!'
            : 'YouTube is starting your broadcast now — checking live status…',
        retryRecommended: currentLife === 'liveStarting',
      });
    }
    if (currentLife === 'complete' || currentLife === 'revoked') {
      return res.status(400).json({
        error: 'This broadcast has already ended. Create a fresh broadcast to go live again.',
        lifeCycleStatus: currentLife,
        streamStatus: latestStreamStatus,
      });
    }
    if (currentLife === 'testStarting') {
      return res.status(202).json({
        broadcastId: safeBroadcastId,
        lifeCycleStatus: 'testStarting',
        streamStatus: latestStreamStatus,
        retryRecommended: true,
        message: 'Preparing video feed on YouTube — finishing Go Live automatically…',
      });
    }

    if (boundStreamId && latestStreamStatus !== 'active') {
      return res.status(400).json({
        error: `No live video reaching YouTube yet (status: ${latestStreamStatus}). Start streaming in PRISM / Phone Camera first, wait 5–10 seconds, then press Go Live & Sync.`,
        reason: 'streamNotActive',
        streamStatus: latestStreamStatus,
        lifeCycleStatus: currentLife,
      });
    }
  }

  async function finalizeBroadcastTermination(): Promise<boolean> {
    const admin = readOptionalAdminUser(req);
    const affected = new Map<string, string[]>(); // matchId -> streamIds
    if (matchId && admin?.role === 'admin') {
      const { data: mRow } = await supabase
        .from('matches')
        .select('id, created_by')
        .eq('id', String(matchId))
        .maybeSingle();
      if (mRow && (mRow as any).created_by === admin.id) {
        affected.set(String(matchId), []);
      }
    }
    if (admin?.role === 'admin') {
      const { data: matchedStreams } = await supabase
        .from('streams')
        .select('id, match_id, hls_url, stream_key')
        .or(`hls_url.ilike.%${safeBroadcastId}%,stream_key.eq.yt_${safeBroadcastId}`);
      const candidateMatchIds = Array.from(
        new Set((matchedStreams || []).map((s: any) => String(s.match_id || '')).filter(Boolean))
      );
      if (candidateMatchIds.length > 0) {
        const { data: ownedMatches } = await supabase
          .from('matches')
          .select('id')
          .in('id', candidateMatchIds)
          .eq('created_by', admin.id);
        const ownedSet = new Set((ownedMatches || []).map((m: any) => String(m.id)));
        for (const s of matchedStreams || []) {
          const mid = String((s as any).match_id || '');
          if (!ownedSet.has(mid)) continue;
          const list = affected.get(mid) || [];
          list.push(String((s as any).id));
          affected.set(mid, list);
        }
      }
    }
    let endedAny = false;
    for (const [mid, streamIds] of affected.entries()) {
      if (streamIds.length > 0) {
        await supabase
          .from('streams')
          .update({ is_active: false, health_state: 'offline' })
          .in('id', streamIds)
          .eq('match_id', mid);
      }
      await terminateMatchStreams(mid, {
        reason: 'youtube_complete',
        streamId: streamIds[0],
        streamUrl: watchUrl,
        ytVideoId: safeBroadcastId,
        deactivateDbStreams: true,
        checkRemainingStreams: true,
      });
      endedAny = true;
    }
    return endedAny;
  }

  if (broadcastStatus === 'complete') {
    if (currentLife === 'complete') {
      const ended = await finalizeBroadcastTermination();
      return res.json({ broadcastId: safeBroadcastId, lifeCycleStatus: 'complete', streamEnded: ended });
    }
    if (currentLife === 'created' || currentLife === 'ready') {
      return res.status(400).json({
        error: 'This broadcast has not gone live yet, so YouTube cannot mark it complete.',
        lifeCycleStatus: currentLife,
      });
    }
  }

  const accessToken: string = token;

  // Helper: call transition endpoint
  async function tryTransition(target: 'testing' | 'live' | 'complete') {
    const p = new URLSearchParams({
      broadcastStatus: target,
      id: safeBroadcastId,
      part: 'id,status',
    });
    return ytFetch(accessToken, `/liveBroadcasts/transition?${p.toString()}`, { method: 'POST' });
  }

  let tr = await tryTransition(broadcastStatus);

  if (!tr.ok) {
    const info = extractYtError(tr.data, `Failed to transition broadcast to ${broadcastStatus}.`);
    const isInvalidTransition =
      info.reason === 'invalidTransition' ||
      info.reason === 'errorExecutingTransition' ||
      /invalid transition/i.test(info.message);

    // PRISM / OBS fix: if YouTube refuses direct ready/created -> live,
    // automatically step into `testing`, wait briefly, then promote to `live`!
    if (
      broadcastStatus === 'live' &&
      isInvalidTransition &&
      (currentLife === 'ready' || currentLife === 'created')
    ) {
      const testTr = await tryTransition('testing');
      if (testTr.ok) {
        currentLife = testTr.data?.status?.lifeCycleStatus || 'testStarting';
        // Poll up to ~4.5s right here so a single tap often goes all the way to LIVE
        for (let i = 0; i < 3; i++) {
          await sleep(1500);
          const poll = await ytFetch(
            token,
            `/liveBroadcasts?part=status&id=${encodeURIComponent(safeBroadcastId)}`
          );
          const polledLife = poll.data?.items?.[0]?.status?.lifeCycleStatus || currentLife;
          currentLife = polledLife;
          if (polledLife === 'testing') {
            tr = await tryTransition('live');
            if (tr.ok) break;
          }
          if (polledLife === 'live' || polledLife === 'liveStarting') {
            const attached = await ensureStreamAttachedAndSynced(effectiveLatency);
            return res.json({
              broadcastId: safeBroadcastId,
              lifeCycleStatus: polledLife,
              streamStatus: latestStreamStatus,
              attached,
              retryRecommended: polledLife === 'liveStarting',
              message:
                polledLife === 'live'
                  ? 'Broadcast is LIVE and synced with the match!'
                  : 'YouTube is going live now…',
            });
          }
        }

        if (!tr.ok) {
          await ensureStreamAttachedAndSynced(effectiveLatency);
          return res.status(202).json({
            broadcastId: safeBroadcastId,
            lifeCycleStatus: currentLife,
            streamStatus: latestStreamStatus,
            retryRecommended: true,
            message: autoStartEnabled
              ? 'Video feed received — finalizing YouTube LIVE transition…'
              : 'Moved to YouTube testing — completing Go Live in a moment…',
          });
        }
      } else if (autoStartEnabled) {
        await ensureStreamAttachedAndSynced(effectiveLatency);
        return res.status(202).json({
          broadcastId: safeBroadcastId,
          lifeCycleStatus: currentLife,
          streamStatus: latestStreamStatus,
          autoStarting: true,
          retryRecommended: true,
          message:
            'Auto-start is active — YouTube is locking onto your PRISM video feed. Rechecking automatically…',
        });
      }
    }

    if (!tr.ok) {
      return res.status(400).json({
        error: isInvalidTransition
          ? `YouTube is still syncing your video feed (state: ${currentLife}, stream: ${latestStreamStatus}). Keep PRISM/Camera streaming and wait 5 seconds.`
          : info.message,
        reason: info.reason,
        lifeCycleStatus: currentLife,
        streamStatus: latestStreamStatus,
      });
    }
  }

  let attached = false;
  let streamEnded = false;
  if (broadcastStatus === 'live') {
    const wasNotLive = currentLife === 'created' || currentLife === 'ready' || currentLife === 'testing' || currentLife === 'testStarting';
    attached = await ensureStreamAttachedAndSynced(effectiveLatency, { freshStart: wasNotLive });
  } else if (broadcastStatus === 'complete') {
    streamEnded = await finalizeBroadcastTermination();
  }

  const finalLife = tr.data?.status?.lifeCycleStatus || broadcastStatus;
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: `youtube.transition.${broadcastStatus}`,
    target: `broadcast:${safeBroadcastId}`,
    detail: `lifecycle=${finalLife}${matchId ? `, match=${String(matchId)}` : ''}`,
  });
  return res.json({
    broadcastId: safeBroadcastId,
    lifeCycleStatus: finalLife,
    streamStatus: latestStreamStatus,
    attached,
    streamEnded,
    retryRecommended: finalLife === 'liveStarting',
    message:
      broadcastStatus === 'live'
        ? finalLife === 'live'
          ? 'Broadcast is LIVE and synced with the match!'
          : 'YouTube is finalizing your LIVE broadcast…'
        : 'Broadcast ended. Replay is saved automatically on YouTube.',
  });
});

// POST /api/youtube/disconnect (admin only)
router.post('/disconnect', csrfProtection, authMiddleware, adminOnly, async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = await getSessionFromReqAsync(req);
  if (found) {
    const tokenToRevoke = found.session.refreshToken || found.session.accessToken;
    fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(tokenToRevoke)}`, {
      method: 'POST',
    }).catch(() => {});
    deleteYouTubeSession(found.sessionId);
  }
  clearSessionCookie(req, res);
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'youtube.disconnect',
    target: 'youtube_oauth',
  });
  res.json({ disconnected: true });
});

export default router;
