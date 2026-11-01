/**
 * Voice cloning backend — XTTS-v2 self-hosted (HuggingFace Space, free CPU)
 * ke peeche HTTP client. Sample storage = private Supabase bucket
 * `voice-samples` (server-side download only, public URL kabhi expose nahi).
 *
 * Flow:
 *   user profile se 30s sample upload -> voice-samples/voices/{userId}/sample.wav
 *   match voice 'clone' -> matchOwnerSample() -> Space /synthesize -> wav
 *   -> wavToMp3() (ffmpeg-static) -> commentary cache
 * Space down/unconfigured = synthesizeCloned null -> edge preset fallback,
 * kabhi hard-fail nahi hota.
 */
import { execFile } from 'child_process';
import path from 'path';
import { tmpdir } from 'os';
import { readFile, writeFile, unlink } from 'fs/promises';
import ffmpegPath from 'ffmpeg-static';
import { supabase } from './supabase';

export const SAMPLE_BUCKET = 'voice-samples';

/* sample buffers chhote (~2-3MB) — process lifetime cache, upload/delete pe invalidate */
const sampleCache = new Map<string, Buffer>();

export function cloningConfigured(): boolean {
  const u = process.env.XTTS_SPACE_URL;
  return !!u && u.startsWith('http');
}

export function invalidateSample(userId: string): void {
  if (userId) sampleCache.delete(userId);
}

export async function getUserSample(userId: string): Promise<Buffer | null> {
  if (!userId) return null;
  const hit = sampleCache.get(userId);
  if (hit) return hit;
  try {
    const { data, error } = await supabase.storage
      .from(SAMPLE_BUCKET)
      .download(`voices/${userId}/sample.wav`);
    if (error || !data) return null;
    const buf = Buffer.from(await (data as unknown as Blob).arrayBuffer());
    if (buf.length < 2_000) return null;
    sampleCache.set(userId, buf);
    return buf;
  } catch { /* bucket missing / network — clone unavailable */ return null; }
}

/* commentary per-match broadcast hai — sample hamesha match OWNER ke user ka */
export async function matchOwnerSample(matchId: string): Promise<Buffer | null> {
  try {
    const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
    return await getUserSample(((data as Record<string, unknown> | null)?.created_by as string) || '');
  } catch { return null; }
}

/* HF Space pe FastAPI /synthesize — multipart (text, language, sample file) */
export async function synthesizeCloned(text: string, sample: Buffer): Promise<Buffer | null> {
  const base = (process.env.XTTS_SPACE_URL || '').replace(/\/$/, '');
  if (!base || !sample) return null;
  try {
    const fd = new FormData();
    fd.append('text', text.slice(0, 600));
    fd.append('language', 'hi');
    fd.append('sample', new Blob([new Uint8Array(sample)], { type: 'audio/wav' }), 'sample.wav');
    const res = await fetch(`${base}/synthesize`, {
      method: 'POST',
      headers: process.env.XTTS_SPACE_TOKEN
        ? { Authorization: `Bearer ${process.env.XTTS_SPACE_TOKEN}` }
        : undefined,
      body: fd as unknown as BodyInit,
      signal: AbortSignal.timeout(120000), // free CPU slow — cold start ~2min
    });
    if (!res.ok) {
      console.warn(`[VOICE] clone server HTTP ${res.status} (space down ya config)`);
      return null;
    }
    return Buffer.from(await res.arrayBuffer());
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[VOICE] clone server fail: ${msg}`);
    return null;
  }
}

/* Space WAV deta hai (bohot bada bandwidth) — viewers ko patli mp3 jaati hai */
export async function wavToMp3(wav: Buffer): Promise<Buffer> {
  const exe = ffmpegPath as unknown as string | null;
  if (!exe) return wav;
  const id = `gc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const inP = path.join(tmpdir(), `${id}.wav`);
  const outP = path.join(tmpdir(), `${id}.mp3`);
  try {
    await writeFile(inP, wav);
    await new Promise<void>((resolve, reject) => {
      execFile(exe, ['-y', '-i', inP, '-codec:a', 'libmp3lame', '-b:a', '48k', '-ac', '1', outP],
        { timeout: 30000 }, (err) => { err ? reject(err) : resolve(); });
    });
    const mp3 = await readFile(outP);
    return mp3.length > 1_000 ? mp3 : wav;
  } catch { /* ffmpeg na chale to wav hi chal jaayega */ return wav; }
  finally {
    unlink(inP).catch(() => {});
    unlink(outP).catch(() => {});
  }
}
