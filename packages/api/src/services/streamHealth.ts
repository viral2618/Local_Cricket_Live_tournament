import http from 'http';
import https from 'https';
import { supabase } from './supabase';
import { emitStreamsChanged, emitToMatch } from './socketHub';
import { freezeMatchStreamClock, resumeMatchStreamClock } from './streamEpoch';
import { resolvePinnedSafeTarget } from '../routes/stream';

const CHECK_INTERVAL_MS = 20_000;
const MAX_FAILS_BEFORE_OFFLINE = 2;

function isYouTubeStreamUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

/**
 * Probe a stream URL the same way GET /api/streams/health does —
 * cheap HEAD-style GET that accepts any non-5xx response as "alive".
 */
export async function probeStreamUrl(url: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    // YouTube frequently rate-limits / challenges datacenter GETs or temporarily 404s before edge warmup;
    // client Watch player telemetry detects YouTube stream drops immediately without datacenter scraping.
    if (isYouTubeStreamUrl(url)) return { ok: true };
    const allowPrivate = process.env.NODE_ENV === 'production'
      ? process.env.ALLOW_PRIVATE_STREAM_URLS === 'true'
      : process.env.ALLOW_PRIVATE_STREAM_URLS !== 'false';
    const { parsed, lookup } = await resolvePinnedSafeTarget(url, { allowPrivate });
    const lib = parsed.protocol === 'https:' ? https : http;
    await new Promise<void>((resolve, reject) => {
      const r = lib.get(parsed, { timeout: 4000, lookup }, (resp) => {
        resp.destroy();
        resp.statusCode && resp.statusCode < 500 ? resolve() : reject(new Error(`HTTP ${resp.statusCode}`));
      });
      r.on('error', reject);
      r.on('timeout', () => { r.destroy(); reject(new Error('timeout')); });
    });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, reason: e?.message || 'unknown error' };
  }
}

/** Probe every stream that belongs to a currently live match and update health state. */
export async function checkLiveMatchStreams() {
  const { data: matches, error: mErr } = await supabase.from('matches').select('id').eq('status', 'live');
  if (mErr) {
    console.warn('stream health: could not list live matches:', mErr.message);
    return;
  }
  const liveIds = (matches || []).map((m: any) => m.id);
  if (liveIds.length === 0) return;

  const { data: streams, error: sErr } = await supabase
    .from('streams')
    .select('id, match_id, camera_name, hls_url, is_active, health_state, health_fails')
    .in('match_id', liveIds)
    .not('hls_url', 'is', null)
    .neq('hls_url', '');
  if (sErr) {
    console.warn('stream health: could not list streams —', sErr.message);
    return;
  }
  if (!streams || streams.length === 0) return;

  for (const s of streams) {
    if (!s.hls_url) continue;
    if (isYouTubeStreamUrl(s.hls_url)) continue;
    const { ok } = await probeStreamUrl(s.hls_url);
    const fails = ok ? 0 : (s.health_fails || 0) + 1;
    const state = ok ? 'ok' : fails >= MAX_FAILS_BEFORE_OFFLINE ? 'offline' : 'down';

    const updates: Record<string, unknown> = { health_state: state, health_fails: fails };
    if (!ok && fails >= MAX_FAILS_BEFORE_OFFLINE && s.is_active) updates.is_active = false;
    if (ok && !s.is_active) updates.is_active = true;

    const changed = state !== (s.health_state || 'ok') || updates.is_active !== undefined;
    const { error } = await supabase.from('streams').update(updates).eq('id', s.id);
    if (error) {
      console.warn(`stream health: update failed for ${s.id}:`, error.message);
      continue;
    }
    if (changed && s.match_id) {
      emitStreamsChanged(s.match_id, 'health');
      if (state === 'offline') {
        const hasAnotherActive = streams.some(
          (other: any) => other.id !== s.id && other.match_id === s.match_id && other.is_active && other.health_state !== 'offline',
        );
        if (!hasAnotherActive) {
          const frozen = await freezeMatchStreamClock(s.match_id, s.hls_url);
          const now = Date.now();
          emitToMatch(s.match_id, 'stream:epoch', {
            epochMs: null,
            serverNowMs: now,
            url: s.hls_url,
            delaySec: frozen.delaySec,
            paused: true,
            frozenSec: frozen.frozenSec,
            epochSeconds: Math.floor(frozen.frozenSec),
          });
          emitToMatch(s.match_id, 'sync:state', {
            matchId: s.match_id,
            mode: 'hls',
            serverNowMs: now,
            epochMs: null,
            delaySec: frozen.delaySec,
            targetVideoSec: frozen.frozenSec,
            paused: true,
            frozenSec: frozen.frozenSec,
          });
          emitToMatch(s.match_id, 'stream:feed:offline', { matchId: s.match_id, reason: 'health_offline' });
        }
      } else if (ok && updates.is_active === true) {
        const resumed = await resumeMatchStreamClock(s.match_id, s.hls_url);
        const now = Date.now();
        emitToMatch(s.match_id, 'stream:epoch', {
          epochMs: resumed.epochMs,
          serverNowMs: now,
          url: s.hls_url,
          delaySec: resumed.delaySec,
          paused: false,
          frozenSec: resumed.resumedFromSec,
          epochSeconds: Math.floor(resumed.resumedFromSec),
        });
        emitToMatch(s.match_id, 'sync:state', {
          matchId: s.match_id,
          mode: 'hls',
          serverNowMs: now,
          epochMs: resumed.epochMs,
          delaySec: resumed.delaySec,
          targetVideoSec: resumed.resumedFromSec,
          paused: false,
          frozenSec: resumed.resumedFromSec,
        });
        emitToMatch(s.match_id, 'stream:feed:online', { matchId: s.match_id, url: s.hls_url, resumedFromSec: resumed.resumedFromSec });
      }
    }
    if (!ok) console.warn(`stream health: ${s.camera_name} ${state} (${fails}/${MAX_FAILS_BEFORE_OFFLINE})`);
  }
}

/** Boot hook — staggered first probe, then steady interval. */
export function startStreamHealthChecker() {
  const run = async () => {
    try { await checkLiveMatchStreams(); }
    catch (e) { console.error('stream health check failed:', (e as Error).message); }
  };
  setTimeout(run, 15_000);
  setInterval(run, CHECK_INTERVAL_MS);
}
