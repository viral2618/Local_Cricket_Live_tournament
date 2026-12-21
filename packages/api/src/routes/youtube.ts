import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../services/supabase';
import { emitStreamsChanged } from '../services/socketHub';
import { invalidateStreamsCache } from './stream';
import {
  DEFAULT_YT_SYNC_DELAY_SEC,
  getStreamEpoch,
  setStreamEpoch,
  setStreamSyncDelay,
} from '../services/streamEpoch';
import {
  YT_CALLBACK_PATH,
  YT_SESSION_COOKIE_NAME,
  YT_STATE_COOKIE_NAME,
  consumeOAuthStateWithPkce,
  createOAuthStateWithPkce,
  createSessionId,
  deleteYouTubeSession,
  getGoogleOAuthCredentials,
  getYouTubeRedirectUri,
  getYouTubeSession,
  isAllowedRequestOrigin,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  saveYouTubeSession,
  type YouTubeSession,
} from '../services/youtubeOAuth';
import { isFfmpegAvailable, registerRelayTarget } from '../services/ytRtmpRelay';

const router = Router();

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';

const LATENCY_SYNC_DELAY_SEC: Record<'ultraLow' | 'low' | 'normal', number> = {
  ultraLow: 6,
  low: 12,
  normal: DEFAULT_YT_SYNC_DELAY_SEC,
};

function setSessionCookie(res: Response, sessionId: string) {
  res.cookie(YT_SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(YT_SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
}

function setStateCookie(res: Response, nonce: string) {
  res.cookie(YT_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: YT_CALLBACK_PATH,
    maxAge: 10 * 60 * 1000,
  });
}

function clearStateCookie(res: Response) {
  res.clearCookie(YT_STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: YT_CALLBACK_PATH,
  });
}

function getSessionFromReq(req: Request): { sessionId: string; session: YouTubeSession } | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const sessionId = cookies[YT_SESSION_COOKIE_NAME];
  if (!sessionId) return null;
  const session = getYouTubeSession(sessionId);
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
    const secret = process.env['JWT_SECRET'];
    if (!secret) return null;
    const payload = jwt.verify(token, secret, {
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

function classifyYtError(info: { message: string; reason?: string }): {
  errorCode: 'api_disabled' | 'live_not_enabled' | 'unknown';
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

  return { errorCode: 'unknown', setupError: info.message };
}

// GET /api/youtube/config-status
router.get('/config-status', (_req, res) => {
  res.json({
    configured: Boolean(getGoogleOAuthCredentials()),
    redirectUri: getYouTubeRedirectUri(),
  });
});

// GET /api/youtube/auth/url — returns Google OAuth URL for popup
router.get('/auth/url', (_req, res) => {
  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    return res.status(400).json({
      error: 'Google OAuth credentials are not configured yet.',
      configured: false,
      redirectUri: getYouTubeRedirectUri(),
    });
  }

  const { state, nonce, codeChallenge } = createOAuthStateWithPkce();
  setStateCookie(res, nonce);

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

  res.json({ url: `${GOOGLE_AUTH_URL}?${params.toString()}` });
});

// GET /api/youtube/callback (handles both /callback and /callback/)
async function handleCallback(req: Request, res: Response) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    clearStateCookie(res);
    return res.status(400).send(renderOAuthCallbackHtml(false, 'Google OAuth is not configured on the server.'));
  }

  const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
  if (oauthErr) {
    clearStateCookie(res);
    return res.status(400).send(renderOAuthCallbackHtml(false, oauthErr));
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const nonce = cookies[YT_STATE_COOKIE_NAME];
  clearStateCookie(res);

  const check = consumeOAuthStateWithPkce(state, nonce);
  if (!code || !check.valid) {
    return res.status(400).send(renderOAuthCallbackHtml(false, 'Invalid or expired OAuth state. Please try again.'));
  }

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
      return res.status(400).send(renderOAuthCallbackHtml(false, msg));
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

    setSessionCookie(res, sessionId);
    return res.status(200).send(renderOAuthCallbackHtml(true));
  } catch (err: any) {
    return res
      .status(500)
      .send(renderOAuthCallbackHtml(false, err?.message || 'Unexpected OAuth callback error'));
  }
}

router.get('/callback', handleCallback);
router.get('/callback/', handleCallback);

// GET /api/youtube/status — connection & live-streaming readiness check
router.get('/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const configured = Boolean(getGoogleOAuthCredentials());
  const redirectUri = getYouTubeRedirectUri();

  const found = getSessionFromReq(req);
  if (!found) {
    return res.json({ connected: false, configured, redirectUri });
  }

  try {
    const token = await ensureFreshAccessToken(found.sessionId, found.session);
    if (!token) {
      deleteYouTubeSession(found.sessionId);
      clearSessionCookie(res);
      return res.json({ connected: false, configured, redirectUri, reason: 'expired' });
    }

    const ch = await ytFetch(token, '/channels?part=snippet&mine=true');
    if (ch.status === 401) {
      deleteYouTubeSession(found.sessionId);
      clearSessionCookie(res);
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
    let errorCode: 'api_disabled' | 'live_not_enabled' | 'unknown' | undefined;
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

// POST /api/youtube/go-live — create stream + broadcast + bind + attach to match
router.post('/go-live', async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = getSessionFromReq(req);
  if (!found) return res.status(401).json({ error: 'Connect your YouTube account first.' });

  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) {
    deleteYouTubeSession(found.sessionId);
    clearSessionCookie(res);
    return res.status(401).json({ error: 'YouTube session expired. Please reconnect.' });
  }

  const {
    matchId,
    title,
    description = 'Live cricket match powered by GullyCast',
    privacyStatus = 'unlisted',
    latencyPreference = 'ultraLow',
    cameraName = 'Main Camera',
  } = req.body || {};

  const cleanTitle = String(title || '').trim().slice(0, 95);
  if (!cleanTitle) return res.status(400).json({ error: 'Broadcast title is required.' });

  const safePrivacy = privacyStatus === 'public' ? 'public' : 'unlisted';
  const safeLatency: 'ultraLow' | 'low' | 'normal' =
    latencyPreference === 'low' || latencyPreference === 'normal' ? latencyPreference : 'ultraLow';
  const safeCamera = String(cameraName || 'Main Camera').trim().slice(0, 60) || 'Main Camera';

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

    // 2. Create broadcast with embed + ultra-low latency + auto-start enabled
    const startIso = new Date(Date.now() + 5000).toISOString();
    const broadcastRes = await ytFetch(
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
          contentDetails: {
            enableEmbed: true,
            enableAutoStart: true,
            enableAutoStop: false,
            enableDvr: true,
            latencyPreference: safeLatency,
          },
        }),
      }
    );
    if (!broadcastRes.ok) {
      const info = extractYtError(broadcastRes.data, 'Failed to create YouTube broadcast.');
      return res.status(broadcastRes.status >= 400 && broadcastRes.status < 500 ? 400 : 500).json({
        error: info.message,
        reason: info.reason,
      });
    }

    const broadcastId = broadcastRes.data.id as string;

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

    // 4. Configure tighter sync delay & lock to existing match epoch (multi-camera sync!)
    const syncDelaySec = await setStreamSyncDelay(watchUrl, LATENCY_SYNC_DELAY_SEC[safeLatency]);
    let sharedEpochMs: number | null = null;
    if (matchId) {
      const { data: existingStreams } = await supabase
        .from('streams')
        .select('hls_url')
        .eq('match_id', String(matchId))
        .eq('is_active', true);
      for (const s of existingStreams || []) {
        const ep = await getStreamEpoch(String((s as any).hls_url || ''));
        if (ep) {
          sharedEpochMs = ep;
          break;
        }
      }
    }
    await setStreamEpoch(watchUrl, sharedEpochMs ?? Date.now() - syncDelaySec * 1000, { manual: false });

    // 5. Optionally attach directly to the GullyCast match if admin owns it
    let savedToMatch = false;
    let matchStreamId: string | null = null;
    const admin = readOptionalAdminUser(req);
    if (matchId && admin?.role === 'admin') {
      const { data: matchRow } = await supabase
        .from('matches')
        .select('id, created_by')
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
          invalidateStreamsCache(String(matchId));
          emitStreamsChanged(String(matchId), 'created');
        }
      }
    }

    const [relayAvailable] = await Promise.all([isFfmpegAvailable()]);
    const relayId = registerRelayTarget({
      rtmpServerUrl,
      streamKey,
      broadcastId,
      streamId,
    });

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
      savedToMatch,
      matchStreamId,
      relayId,
      relayAvailable,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unexpected error creating YouTube live broadcast' });
  }
});

// GET /api/youtube/stream-status/:streamId — poll camera ingestion health
router.get('/stream-status/:streamId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const found = getSessionFromReq(req);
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

// POST /api/youtube/transition — state-aware transition (testing | live | complete)
router.post('/transition', async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = getSessionFromReq(req);
  if (!found) return res.status(401).json({ error: 'Not connected to YouTube.' });
  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) return res.status(401).json({ error: 'YouTube session expired.' });

  const { broadcastId, broadcastStatus, latencyPreference = 'ultraLow', matchId } = req.body || {};
  if (!broadcastId || !['testing', 'live', 'complete'].includes(broadcastStatus)) {
    return res.status(400).json({ error: 'Valid broadcastId and broadcastStatus are required.' });
  }

  const safeBroadcastId = String(broadcastId).trim();
  const safeLatency: 'ultraLow' | 'low' | 'normal' =
    latencyPreference === 'low' || latencyPreference === 'normal' ? latencyPreference : 'ultraLow';
  const delaySec = LATENCY_SYNC_DELAY_SEC[safeLatency];
  const watchUrl = `https://www.youtube.com/watch?v=${safeBroadcastId}`;

  async function syncMatchEpoch() {
    await setStreamSyncDelay(watchUrl, delaySec);
    let sharedEpochMs: number | null = null;
    if (matchId) {
      const { data: existingStreams } = await supabase
        .from('streams')
        .select('hls_url')
        .eq('match_id', String(matchId))
        .eq('is_active', true);
      for (const s of existingStreams || []) {
        const url = String((s as any).hls_url || '');
        if (!url || url === watchUrl) continue;
        const ep = await getStreamEpoch(url);
        if (ep) {
          sharedEpochMs = ep;
          break;
        }
      }
    }
    await setStreamEpoch(watchUrl, sharedEpochMs ?? Date.now() - delaySec * 1000, { manual: true });
  }

  // 1. Inspect current broadcast lifecycle & bound stream status first
  const bCheck = await ytFetch(
    token,
    `/liveBroadcasts?part=status,contentDetails&id=${encodeURIComponent(safeBroadcastId)}`
  );
  const bItem = bCheck.data?.items?.[0];
  const currentLife: string = bItem?.status?.lifeCycleStatus || 'unknown';
  const boundStreamId: string = bItem?.contentDetails?.boundStreamId || '';
  const autoStartEnabled = Boolean(bItem?.contentDetails?.enableAutoStart);

  if (!bItem && bCheck.ok) {
    return res.status(404).json({ error: 'Broadcast not found on your YouTube channel.' });
  }

  // Handle already-in-target or terminal states gracefully (prevents "Invalid transition")
  if (broadcastStatus === 'live') {
    if (currentLife === 'live' || currentLife === 'liveStarting') {
      await syncMatchEpoch();
      return res.json({
        broadcastId: safeBroadcastId,
        lifeCycleStatus: currentLife,
        alreadyLive: true,
        message: currentLife === 'live'
          ? 'Broadcast is already live and synced!'
          : 'YouTube is starting your broadcast now — give it a few seconds.',
      });
    }
    if (currentLife === 'complete' || currentLife === 'revoked') {
      return res.status(400).json({
        error: 'This broadcast has already ended. Click "+ Add Another Camera" to create a fresh broadcast.',
        lifeCycleStatus: currentLife,
      });
    }
    if (currentLife === 'testStarting') {
      return res.status(202).json({
        broadcastId: safeBroadcastId,
        lifeCycleStatus: 'testStarting',
        retryRecommended: true,
        message: 'YouTube is still preparing the video feed. Wait ~5 seconds and click again.',
      });
    }

    // Verify YouTube is actually receiving video frames before requesting transition
    if (boundStreamId) {
      const sCheck = await ytFetch(
        token,
        `/liveStreams?part=status&id=${encodeURIComponent(boundStreamId)}`
      );
      const streamStatus: string = sCheck.data?.items?.[0]?.status?.streamStatus || 'unknown';
      if (streamStatus !== 'active') {
        return res.status(400).json({
          error: `No live video reaching YouTube yet (status: ${streamStatus}). Start streaming from your camera first, wait 5–10 seconds until Camera shows "active", then click Go Live & Sync.`,
          reason: 'streamNotActive',
          streamStatus,
          lifeCycleStatus: currentLife,
        });
      }
    }
  }

  if (broadcastStatus === 'complete') {
    if (currentLife === 'complete') {
      return res.json({ broadcastId: safeBroadcastId, lifeCycleStatus: 'complete' });
    }
    if (currentLife === 'created' || currentLife === 'ready') {
      return res.status(400).json({
        error: 'This broadcast has not gone live yet, so YouTube cannot mark it complete.',
        lifeCycleStatus: currentLife,
      });
    }
  }

  const params = new URLSearchParams({
    broadcastStatus,
    id: safeBroadcastId,
    part: 'id,status',
  });
  const tr = await ytFetch(token, `/liveBroadcasts/transition?${params.toString()}`, {
    method: 'POST',
  });

  if (!tr.ok) {
    const info = extractYtError(tr.data, `Failed to transition broadcast to ${broadcastStatus}.`);
    const isInvalidTransition =
      info.reason === 'invalidTransition' ||
      info.reason === 'errorExecutingTransition' ||
      /invalid transition/i.test(info.message);

    // If YouTube refuses direct ready -> live, step into testing first automatically
    if (broadcastStatus === 'live' && isInvalidTransition && (currentLife === 'ready' || currentLife === 'created')) {
      if (autoStartEnabled) {
        await syncMatchEpoch();
        return res.json({
          broadcastId: safeBroadcastId,
          lifeCycleStatus: currentLife,
          autoStarting: true,
          message: 'Auto-start is enabled — YouTube will switch to LIVE automatically once video stabilizes (usually 5–15s). Scoreboard timer is synced!',
        });
      }
      const testParams = new URLSearchParams({
        broadcastStatus: 'testing',
        id: safeBroadcastId,
        part: 'id,status',
      });
      const testTr = await ytFetch(token, `/liveBroadcasts/transition?${testParams.toString()}`, {
        method: 'POST',
      });
      if (testTr.ok) {
        return res.status(202).json({
          broadcastId: safeBroadcastId,
          lifeCycleStatus: testTr.data?.status?.lifeCycleStatus || 'testStarting',
          retryRecommended: true,
          message: 'Moved broadcast into YouTube testing first. Wait ~5–10 seconds, then tap Go Live & Sync again.',
        });
      }
    }

    return res.status(400).json({
      error: isInvalidTransition
        ? `YouTube is not ready for this transition yet (current state: ${currentLife}). Make sure camera shows "active", wait 5–10 seconds, then retry.`
        : info.message,
      reason: info.reason,
      lifeCycleStatus: currentLife,
    });
  }

  if (broadcastStatus === 'live') {
    await syncMatchEpoch();
  }

  return res.json({
    broadcastId: safeBroadcastId,
    lifeCycleStatus: tr.data?.status?.lifeCycleStatus || broadcastStatus,
  });
});

// POST /api/youtube/disconnect
router.post('/disconnect', async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = getSessionFromReq(req);
  if (found) {
    const tokenToRevoke = found.session.refreshToken || found.session.accessToken;
    fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(tokenToRevoke)}`, {
      method: 'POST',
    }).catch(() => {});
    deleteYouTubeSession(found.sessionId);
  }
  clearSessionCookie(res);
  res.json({ disconnected: true });
});

export default router;
