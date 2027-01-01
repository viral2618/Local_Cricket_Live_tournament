import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';

export type SavedBroadcastPurpose = 'match' | 'auction' | 'opening' | 'champion';

export interface SavedBroadcastEntry {
  broadcastId: string;
  streamId: string;
  purpose: SavedBroadcastPurpose;
  matchId: string | null;
  title: string;
  cameraName: string;
  watchUrl: string;
  rtmpServerUrl: string;
  streamKey: string;
  rtmpFullUrl: string;
  privacyStatus: 'unlisted' | 'public';
  createdBy: string | null;
  createdAt: string;
}

const REDIS_KEY = 'gc:admin:yt_stream_vault:v1';
const MAX_ENTRIES = 120;
const TTL_SEC = 60 * 60 * 24 * 180; // 180 days

const memoryVault = new Map<string, SavedBroadcastEntry>();

function canUseRedis(): boolean {
  return isRedisConfigured() && isRedisConnected();
}

function normalizePurpose(raw: unknown, matchId: string | null): SavedBroadcastPurpose {
  if (raw === 'auction' || raw === 'opening' || raw === 'champion' || raw === 'match') {
    return raw;
  }
  return matchId ? 'match' : 'auction';
}

function sortEntries(list: SavedBroadcastEntry[]): SavedBroadcastEntry[] {
  return [...list].sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
}

async function readAll(): Promise<SavedBroadcastEntry[]> {
  if (canUseRedis()) {
    try {
      const raw = await getRedis().get(REDIS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryVault.clear();
          for (const item of parsed as SavedBroadcastEntry[]) {
            if (item?.broadcastId) memoryVault.set(item.broadcastId, item);
          }
          return sortEntries(Array.from(memoryVault.values()));
        }
      }
    } catch {}
  }
  return sortEntries(Array.from(memoryVault.values()));
}

async function writeAll(list: SavedBroadcastEntry[]): Promise<void> {
  const trimmed = sortEntries(list).slice(0, MAX_ENTRIES);
  memoryVault.clear();
  for (const item of trimmed) memoryVault.set(item.broadcastId, item);
  if (canUseRedis()) {
    try {
      await getRedis().set(REDIS_KEY, JSON.stringify(trimmed), 'EX', TTL_SEC);
    } catch {}
  }
}

export async function saveBroadcastToVault(input: {
  broadcastId: string;
  streamId: string;
  purpose?: unknown;
  matchId?: string | null;
  title: string;
  cameraName: string;
  watchUrl: string;
  rtmpServerUrl: string;
  streamKey: string;
  rtmpFullUrl: string;
  privacyStatus: 'unlisted' | 'public';
  createdBy?: string | null;
}): Promise<SavedBroadcastEntry> {
  const broadcastId = String(input.broadcastId || '').trim();
  const matchId = input.matchId ? String(input.matchId).trim() : null;
  const entry: SavedBroadcastEntry = {
    broadcastId,
    streamId: String(input.streamId || '').trim(),
    purpose: normalizePurpose(input.purpose, matchId),
    matchId,
    title: String(input.title || '').trim().slice(0, 120),
    cameraName: String(input.cameraName || 'Main Camera').trim().slice(0, 60),
    watchUrl: String(input.watchUrl || '').trim(),
    rtmpServerUrl: String(input.rtmpServerUrl || '').trim(),
    streamKey: String(input.streamKey || '').trim(),
    rtmpFullUrl: String(input.rtmpFullUrl || '').trim(),
    privacyStatus: input.privacyStatus === 'public' ? 'public' : 'unlisted',
    createdBy: input.createdBy ? String(input.createdBy).trim() : null,
    createdAt: new Date().toISOString(),
  };

  const all = await readAll();
  const filtered = all.filter((item) => item.broadcastId !== broadcastId);
  await writeAll([entry, ...filtered]);
  return entry;
}

export async function listSavedBroadcasts(ownerUserId?: string | null): Promise<SavedBroadcastEntry[]> {
  const all = await readAll();
  if (!ownerUserId) return all;
  // Show entries created by this admin or legacy entries without createdBy
  return all.filter((item) => !item.createdBy || item.createdBy === ownerUserId);
}

export async function deleteSavedBroadcast(broadcastId: string): Promise<boolean> {
  const id = String(broadcastId || '').trim();
  if (!id) return false;
  const all = await readAll();
  const next = all.filter((item) => item.broadcastId !== id);
  if (next.length === all.length) return false;
  await writeAll(next);
  return true;
}
