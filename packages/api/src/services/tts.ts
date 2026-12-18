import crypto from 'crypto';
import { MsEdgeTTS, OUTPUT_FORMAT, ProsodyOptions } from 'msedge-tts';
import type { CommentaryMood } from './commentary';

export const TTS_VOICES: Record<string, { label: string; lang: string; gender: 'M' | 'F'; defaultLang: 'en' | 'hi' }> = {
  'en-IN-PrabhatNeural': { label: 'Prabhat (Hindi-EN Male)',  lang: 'en-IN', gender: 'M', defaultLang: 'en' },
  'en-IN-NeerjaNeural':  { label: 'Neerja (Hindi-EN Female)', lang: 'en-IN', gender: 'F', defaultLang: 'en' },
  'hi-IN-MadhurNeural':  { label: 'Madhur (Hindi Male)',      lang: 'hi-IN', gender: 'M', defaultLang: 'hi' },
  'hi-IN-SwaraNeural':   { label: 'Swara (Hindi Female)',     lang: 'hi-IN', gender: 'F', defaultLang: 'hi' },
  'en-US-GuyNeural':     { label: 'Guy (US Male)',            lang: 'en-US', gender: 'M', defaultLang: 'en' },
  'en-GB-RyanNeural':    { label: 'Ryan (UK Male)',           lang: 'en-GB', gender: 'M', defaultLang: 'en' },
};

export const DEFAULT_VOICE = 'en-IN-PrabhatNeural';

export function isHindiVoice(voice: string): boolean {
  return TTS_VOICES[voice]?.defaultLang === 'hi' || voice.startsWith('hi-');
}

export function normalizeMood(raw: unknown): CommentaryMood {
  if (raw === 'wicket' || raw === 'six' || raw === 'four' || raw === 'clutch' || raw === 'steady') {
    return raw;
  }
  return 'steady';
}

// Escape XML special chars so SSML prosody wrapper can never be broken
function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Tune expressive rate / pitch / volume per cricket event mood and voice gender
export function getProsodyForMood(mood: CommentaryMood, voice: string): ProsodyOptions {
  const isFemale = TTS_VOICES[voice]?.gender === 'F';
  const isHi = isHindiVoice(voice);

  switch (mood) {
    case 'six':
      return {
        rate: isHi ? '+16%' : '+14%',
        pitch: isFemale ? '+7Hz' : '+11Hz',
        volume: '+20%',
      };
    case 'wicket':
      return {
        rate: isHi ? '+13%' : '+11%',
        pitch: isFemale ? '+8Hz' : '+10Hz',
        volume: '+18%',
      };
    case 'four':
      return {
        rate: '+10%',
        pitch: isFemale ? '+5Hz' : '+7Hz',
        volume: '+12%',
      };
    case 'clutch':
      return {
        rate: '+8%',
        pitch: isFemale ? '+3Hz' : '+5Hz',
        volume: '+10%',
      };
    case 'steady':
    default:
      return {
        rate: isHi ? '+3%' : '+2%',
        pitch: '+0Hz',
        volume: '+4%',
      };
  }
}

// Shape punctuation gently so neural TTS breathes naturally on key cricket moments
function shapeSpeechCadence(text: string): string {
  return text
    .replace(/[*_#`~<>]/g, '')
    .replace(/\s*—\s*/g, ', ... ')
    .replace(/\s+-\s+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

// Bounded LRU cache for synthesized MP3 buffers (free instant replay on voice/lang switch)
const TTS_CACHE_MAX = 80;
const TTS_CACHE_TTL_MS = 5 * 60_000;
const ttsCache = new Map<string, { buf: Buffer; ts: number }>();

function cacheKey(text: string, voice: string, mood: CommentaryMood): string {
  const hash = crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);
  return `${voice}:${mood}:${hash}`;
}

function getCachedAudio(key: string): Buffer | null {
  const entry = ttsCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > TTS_CACHE_TTL_MS) {
    ttsCache.delete(key);
    return null;
  }
  // Refresh LRU order
  ttsCache.delete(key);
  ttsCache.set(key, entry);
  return entry.buf;
}

function setCachedAudio(key: string, buf: Buffer): void {
  if (!buf || buf.length === 0) return;
  if (ttsCache.has(key)) ttsCache.delete(key);
  ttsCache.set(key, { buf, ts: Date.now() });
  while (ttsCache.size > TTS_CACHE_MAX) {
    const oldest = ttsCache.keys().next().value;
    if (oldest === undefined) break;
    ttsCache.delete(oldest);
  }
}

export function getTtsCacheSize(): number {
  return ttsCache.size;
}

// Edge TTS (primary — neural voice with dynamic SSML prosody)
async function edgeTTS(text: string, voice: string, mood: CommentaryMood): Promise<Buffer> {
  const safeVoice = TTS_VOICES[voice] ? voice : DEFAULT_VOICE;
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 7000,
    synthesisTimeoutMs: 12000,
  });

  try {
    await tts.setMetadata(safeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const prosody = getProsodyForMood(mood, safeVoice);
    const safeBody = escapeXml(shapeSpeechCadence(text));
    const { audioStream } = tts.toStream(safeBody, prosody);

    const buf = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => {
        audioStream.destroy();
        reject(new Error('Edge TTS stream deadline exceeded'));
      }, 13000);

      audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
      audioStream.on('end', () => {
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      audioStream.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    if (buf.length === 0) throw new Error('Edge TTS returned empty audio');
    return buf;
  } finally {
    try { tts.close(); } catch { /* ignore */ }
  }
}

// Google Translate TTS (fallback — plain HTTPS when WebSocket is blocked)
const GT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function chunkText(text: string, maxLen = 190): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxLen) {
      if (cur) chunks.push(cur);
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [text];
}

async function googleTTS(text: string, voice: string): Promise<Buffer> {
  const tl = isHindiVoice(voice) ? 'hi' : 'en';
  const chunks = chunkText(shapeSpeechCadence(text).slice(0, 800));
  const buffers: Buffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${tl}&client=tw-ob&q=${encodeURIComponent(chunks[i])}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': GT_UA, Referer: 'https://translate.google.com/' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
    if (i < chunks.length - 1) await new Promise((r) => setTimeout(r, 120));
  }
  const merged = Buffer.concat(buffers);
  if (merged.length === 0) throw new Error('Google TTS returned empty audio');
  return merged;
}

// Primary = Edge Neural TTS with SSML mood prosody + bounded LRU cache; fallback = Google TTS
export async function textToSpeech(
  text: string,
  voice = DEFAULT_VOICE,
  mood: CommentaryMood = 'steady',
): Promise<Buffer> {
  const cleanText = String(text ?? '').trim();
  if (!cleanText) throw new Error('Empty TTS text');

  const safeVoice = TTS_VOICES[voice] ? voice : DEFAULT_VOICE;
  const safeMood = normalizeMood(mood);
  const key = cacheKey(cleanText, safeVoice, safeMood);
  const cached = getCachedAudio(key);
  if (cached) return cached;

  let buf: Buffer;
  try {
    buf = await edgeTTS(cleanText, safeVoice, safeMood);
  } catch (e: any) {
    console.warn(`[TTS] Edge failed (${e?.message || e}) — falling back to Google Translate TTS`);
    buf = await googleTTS(cleanText, safeVoice);
  }

  setCachedAudio(key, buf);
  return buf;
}
