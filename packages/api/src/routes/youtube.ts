import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../services/supabase';
import { emitStreamsChanged } from '../services/socketHub';
import { invalidateStreamsCache } from './stream';
import {
  DEFAULT_YT_SYNC_DELAY_SEC,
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
    if (!liveCheck.ok) {
      const info = extractYtError(liveCheck.data, 'Unable to check live streaming status.');
      if (info.reason === 'liveStreamingNotEnabled') {
        liveEnabled = false;
        setupError = 'Live streaming is not enabled on this YouTube channel yet. Enable it in YouTube Studio (takes up to 24 hours the first time).';
      } else {
        setupError = info.message;
      }
    }

    const broadcasts = (liveCheck.data?.items || []).map((b: any) => ({
      id: b.id,
      title: b.snippet?.title,
      lifeCycleStatus: b.status?.lifeCycleStatus,
      privacyStatus: b.status?.privacyStatus,
      watchUrl: `https://www.youtube.com/watch?v=${b.id}`,
      boundStreamId: b.contentDetails?.boundStreamId || null,
    }));

    return res.json({
      connected: true,
      configured,
      redirectUri,
      channelId,
      channelTitle,
      channelThumbnail,
      hasChannel: Boolean(item || channelId),
      liveEnabled,
      setupError,
      broadcasts,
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
      return res.status(streamRes.status >= 400 && streamRes.status < 500 ? 400 : 500).json({
        error: info.message,
        reason: info.reason,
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

    // 4. Configure tighter sync delay & initial stream epoch so all viewers stay locked
    const syncDelaySec = await setStreamSyncDelay(watchUrl, LATENCY_SYNC_DELAY_SEC[safeLatency]);
    await setStreamEpoch(watchUrl, Date.now() - syncDelaySec * 1000, { manual: false });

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

// POST /api/youtube/transition — transition broadcast status (testing | live | complete)
router.post('/transition', async (req, res) => {
  if (!requireSameOriginMutation(req, res)) return;
  const found = getSessionFromReq(req);
  if (!found) return res.status(401).json({ error: 'Not connected to YouTube.' });
  const token = await ensureFreshAccessToken(found.sessionId, found.session);
  if (!token) return res.status(401).json({ error: 'YouTube session expired.' });

  const { broadcastId, broadcastStatus, latencyPreference = 'ultraLow' } = req.body || {};
  if (!broadcastId || !['testing', 'live', 'complete'].includes(broadcastStatus)) {
    return res.status(400).json({ error: 'Valid broadcastId and broadcastStatus are required.' });
  }

  const params = new URLSearchParams({
    broadcastStatus,
    id: String(broadcastId),
    part: 'id,status',
  });
  const tr = await ytFetch(token, `/liveBroadcasts/transition?${params.toString()}`, {
    method: 'POST',
  });
  if (!tr.ok) {
    const info = extractYtError(tr.data, `Failed to transition broadcast to ${broadcastStatus}.`);
    return res.status(400).json({ error: info.message, reason: info.reason });
  }

  if (broadcastStatus === 'live') {
    const watchUrl = `https://www.youtube.com/watch?v=${broadcastId}`;
    const safeLatency: 'ultraLow' | 'low' | 'normal' =
      latencyPreference === 'low' || latencyPreference === 'normal' ? latencyPreference : 'ultraLow';
    const delaySec = LATENCY_SYNC_DELAY_SEC[safeLatency];
    await setStreamSyncDelay(watchUrl, delaySec);
    await setStreamEpoch(watchUrl, Date.now() - delaySec * 1000, { manual: true });
  }

  return res.json({
    broadcastId,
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
