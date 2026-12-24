import { v2 as cloudinary } from 'cloudinary';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { stripSpeechTags } from './commentary';

export type TtsExcitement = 'calm' | 'lively' | 'hype' | 'drama';

export interface TtsVoiceMeta {
  key: 'kabir' | 'meera';
  label: string;
  shortName: string;
  gender: 'male' | 'female';
  lang: string;
  role: string;
  tagline: string;
  edgeVoice: string;
  baseRate: string;
  basePitch: string;
  freeProvider: 'edge-neural';
}

// ONLY 2 100% FREE Microsoft Edge Neural Hindi/Hinglish broadcast voices (no paid TTS API).
export const TTS_VOICES: Record<string, TtsVoiceMeta> = {
  kabir: {
    key: 'kabir',
    label: 'Kabir (Male · Desi Josh)',
    shortName: 'Kabir',
    gender: 'male',
    lang: 'hi-IN',
    role: 'Match Caller',
    tagline: 'Full josh, punchy comedy aur desi swag',
    edgeVoice: 'hi-IN-MadhurNeural',
    baseRate: '+8%',
    basePitch: '+2Hz',
    freeProvider: 'edge-neural',
  },
  meera: {
    key: 'meera',
    label: 'Meera (Female · Mirchi Vibes)',
    shortName: 'Meera',
    gender: 'female',
    lang: 'hi-IN',
    role: 'Field Desk',
    tagline: 'Crisp Hinglish, witty punches aur full energy',
    edgeVoice: 'hi-IN-SwaraNeural',
    baseRate: '+6%',
    basePitch: '+3Hz',
    freeProvider: 'edge-neural',
  },
};

export const DEFAULT_VOICE: 'kabir' | 'meera' = 'kabir';

const LEGACY_VOICE_MAP: Record<string, 'kabir' | 'meera'> = {
  kabir: 'kabir',
  madhur: 'kabir',
  puck: 'kabir',
  fenrir: 'kabir',
  charon: 'kabir',
  virat: 'kabir',
  dhoni: 'kabir',
  harsha: 'kabir',
  meera: 'meera',
  swara: 'meera',
  kore: 'meera',
  zephyr: 'meera',
  radhika: 'meera',
  maya: 'meera',
};

export function resolveVoiceKey(voice?: string | null): 'kabir' | 'meera' {
  const clean = String(voice || '').trim().toLowerCase();
  if (clean && LEGACY_VOICE_MAP[clean]) return LEGACY_VOICE_MAP[clean];
  return DEFAULT_VOICE;
}

export interface TtsAudioResult {
  buffer: Buffer;
  mimeType: string;
  provider: 'edge' | 'google';
}

function resolveVoiceMeta(voice: string): { key: 'kabir' | 'meera'; meta: TtsVoiceMeta } {
  const key = resolveVoiceKey(voice);
  return { key, meta: TTS_VOICES[key] };
}

function getProsodyForExcitement(meta: TtsVoiceMeta, excitement: TtsExcitement): { rate: string; pitch: string; volume: string } {
  if (excitement === 'hype') {
    return {
      rate: meta.gender === 'male' ? '+16%' : '+14%',
      pitch: meta.gender === 'male' ? '+9Hz' : '+8Hz',
      volume: '+12%',
    };
  }
  if (excitement === 'drama') {
    return {
      rate: meta.gender === 'male' ? '+10%' : '+9%',
      pitch: meta.gender === 'male' ? '+6Hz' : '+5Hz',
      volume: '+10%',
    };
  }
  if (excitement === 'lively') {
    return {
      rate: meta.gender === 'male' ? '+11%' : '+10%',
      pitch: meta.gender === 'male' ? '+4Hz' : '+4Hz',
      volume: '+6%',
    };
  }
  return {
    rate: meta.baseRate,
    pitch: meta.basePitch,
    volume: '+0%',
  };
}

// ── Primary: 100% Free Microsoft Edge Hindi/Hinglish Neural TTS with dynamic prosody ──
async function edgeTTS(text: string, meta: TtsVoiceMeta, excitement: TtsExcitement): Promise<TtsAudioResult> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(meta.edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const clean = stripSpeechTags(text)
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) throw new Error('Empty commentary text');

  const prosody = getProsodyForExcitement(meta, excitement);
  const { audioStream } = tts.toStream(clean, {
    rate: prosody.rate,
    pitch: prosody.pitch,
    volume: prosody.volume,
  });

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => reject(new Error('Edge TTS timeout')), 12000);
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

  if (!buffer.length) throw new Error('Edge TTS returned empty audio');
  console.log(`[TTS] Free Edge Neural voice=${meta.key} (${meta.edgeVoice}) mood=${excitement} bytes=${buffer.length}`);
  return { buffer, mimeType: 'audio/mpeg', provider: 'edge' };
}

// ── Fallback: 100% Free Google Translate Hindi TTS (plain HTTPS) ──
const GT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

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

async function googleTTS(text: string): Promise<TtsAudioResult> {
  const clean = stripSpeechTags(text);
  const chunks = chunkText(clean.slice(0, 1200));
  const buffers: Buffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=hi&client=tw-ob&q=${encodeURIComponent(chunks[i])}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': GT_UA, Referer: 'https://translate.google.com/' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
    if (i < chunks.length - 1) await new Promise((r) => setTimeout(r, 150));
  }
  return { buffer: Buffer.concat(buffers), mimeType: 'audio/mpeg', provider: 'google' };
}

function isCloudinaryReady(): boolean {
  if (process.env.TTS_CDN_UPLOAD === 'false') return false;
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

/**
 * Uploads one commentary audio clip to Cloudinary's free CDN so viewers
 * stream MP3 directly from CDN edge servers instead of draining Node bandwidth.
 */
export async function uploadCommentaryAudioToCdn(
  buffer: Buffer,
  mimeType: string,
  publicId: string
): Promise<string | null> {
  if (!isCloudinaryReady() || !buffer.length) return null;
  const isMp3 = /mpeg|mp3/i.test(mimeType);
  const safeId = publicId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  try {
    const url = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000);
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'gullycast/commentary',
          public_id: safeId,
          resource_type: 'video',
          ...(isMp3 ? { format: 'mp3' } : {}),
          overwrite: true,
        },
        (err, result) => {
          clearTimeout(timer);
          if (err || !result?.secure_url) return resolve(null);
          resolve(result.secure_url);
        }
      );
      stream.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      stream.end(buffer);
    });
    return url;
  } catch {
    return null;
  }
}

// 100% Free TTS pipeline ONLY:
// Primary = Microsoft Edge Hindi/Hinglish Neural (Kabir = hi-IN-MadhurNeural, Meera = hi-IN-SwaraNeural)
// Fallback = Free Google Translate Hindi TTS. Zero paid TTS API calls.
export async function textToSpeech(
  text: string,
  voice = DEFAULT_VOICE,
  excitement: TtsExcitement = 'lively'
): Promise<TtsAudioResult> {
  const { meta } = resolveVoiceMeta(voice);
  try {
    return await edgeTTS(text, meta, excitement);
  } catch (e: any) {
    console.warn(`[TTS] Free Edge TTS failed (${e?.message || e}) — falling back to free Google Hindi TTS`);
    return await googleTTS(text);
  }
}
