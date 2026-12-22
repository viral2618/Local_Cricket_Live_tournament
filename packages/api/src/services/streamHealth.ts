import http from 'http';
import https from 'https';
import { supabase } from './supabase';
import { emitStreamsChanged } from './socketHub';

const CHECK_INTERVAL_MS = 60_000;
const MAX_FAILS_BEFORE_OFFLINE = 3;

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
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return { ok: false, reason: 'invalid protocol' };
    // YouTube frequently rate-limits / challenges datacenter GETs or temporarily 404s before edge warmup;
    // avoid auto-disabling YouTube embeds via HTML scraping.
    if (isYouTubeStreamUrl(url)) return { ok: true };
    const lib = parsed.protocol === 'https:' ? https : http;
    await new Promise<void>((resolve, reject) => {
      const r = lib.get(url, { timeout: 4000 }, (resp) => {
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
    // Missing health columns (migration not run) would land here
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
    // Dead for 3 straight probes while a live match runs → flip off so
    // viewers stop getting a broken feed; the badge tells the admin.
    if (!ok && fails >= MAX_FAILS_BEFORE_OFFLINE && s.is_active) updates.is_active = false;
    // Stream healed on its own → bring it back
    if (ok && !s.is_active) updates.is_active = true;

    const changed = state !== (s.health_state || 'ok') || updates.is_active !== undefined;
    const { error } = await supabase.from('streams').update(updates).eq('id', s.id);
    if (error) {
      console.warn(`stream health: update failed for ${s.id}:`, error.message);
      continue;
    }
    if (changed && s.match_id) emitStreamsChanged(s.match_id, 'health');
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
