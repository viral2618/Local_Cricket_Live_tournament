import { v2 as cloudinary } from 'cloudinary';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { stripSpeechTags, type CommentaryDialogueLine } from './commentary';
import { getGeminiAudioClient } from './gemini';

export type TtsExcitement = 'calm' | 'lively' | 'hype' | 'drama';

export interface TtsVoiceMeta {
  key: 'kabir' | 'meera';
  label: string;
  shortName: string;
  gender: 'male' | 'female';
  lang: string;
  role: string;
  tagline: string;
  geminiVoice: string;
  edgeVoice: string;
  baseRate: string;
  basePitch: string;
  freeProvider: 'edge-neural';
}

export interface TtsOptions {
  lines?: CommentaryDialogueLine[];
  banter?: boolean;
}

// Broadcast commentator personas:
// Primary voice engine = Gemini 3.8 expressive TTS (Fenrir / Kore with Hindi broadcast acting)
// Automatic safe fallback = Microsoft Edge Neural Hindi (Madhur / Swara) speaking Devanagari script
export const TTS_VOICES: Record<string, TtsVoiceMeta> = {
  kabir: {
    key: 'kabir',
    label: 'Kabir (Male · Desi Josh)',
    shortName: 'Kabir',
    gender: 'male',
    lang: 'hi-IN',
    role: 'Match Caller',
    tagline: 'Warm, punchy stadium caller with desi swag',
    geminiVoice: 'Fenrir',
    edgeVoice: 'hi-IN-MadhurNeural',
    baseRate: '+0%',
    basePitch: '-2Hz',
    freeProvider: 'edge-neural',
  },
  meera: {
    key: 'meera',
    label: 'Meera (Female · Studio Desk)',
    shortName: 'Meera',
    gender: 'female',
    lang: 'hi-IN',
    role: 'Field Desk',
    tagline: 'Expressive, witty Hinglish host with crisp energy',
    geminiVoice: 'Kore',
    edgeVoice: 'hi-IN-SwaraNeural',
    baseRate: '+0%',
    basePitch: '-1Hz',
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
  provider: 'gemini' | 'edge' | 'google';
}

function resolveVoiceMeta(voice: string): { key: 'kabir' | 'meera'; meta: TtsVoiceMeta } {
  const key = resolveVoiceKey(voice);
  return { key, meta: TTS_VOICES[key] };
}

function speakerDisplayName(key: 'kabir' | 'meera'): string {
  return key === 'meera' ? 'Meera' : 'Kabir';
}

function getGeminiStyleForSpeaker(key: 'kabir' | 'meera', excitement: TtsExcitement, isReaction = false): string {
  const persona =
    key === 'meera'
      ? 'Authentic Indian female TV cricket presenter, warm natural voice, grounded studio tone, smooth conversational Hindi like a live broadcast desk'
      : 'Authentic Indian male TV cricket commentator, deep warm chest voice, natural broadcast cadence, relaxed authority like a seasoned stadium caller';

  if (excitement === 'hype') {
    return isReaction
      ? `${persona}; genuine joyful excitement, natural laugh in voice, never shouting or shrill`
      : `${persona}; electrifying call that rises naturally on the key shot, punchy rhythm, crisp pauses, clear diction`;
  }
  if (excitement === 'drama') {
    return isReaction
      ? `${persona}; stunned, hushed disbelief with natural breath before reacting`
      : `${persona}; gripping tension, deliberate beat before the reveal, controlled power`;
  }
  if (excitement === 'lively') {
    return isReaction
      ? `${persona}; warm, effortless, friendly studio banter`
      : `${persona}; smooth flowing broadcast rhythm with natural micro-pauses`;
  }
  return `${persona}; calm, grounded, crisp observational tone`;
}

// Wrap raw headerless L16 PCM (24kHz mono 16-bit LE) in a standard RIFF WAV header if ever returned unexpectedly.
function ensurePlayableWav(buffer: Buffer, sampleRate = 24000): Buffer {
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WAVE') {
    return buffer;
  }
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + buffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(buffer.length, 40);
  return Buffer.concat([header, buffer]);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

// ── Primary: Gemini 3.8 expressive TTS (single speaker or Kabir + Meera dual-speaker banter) ──
async function geminiTTS(
  text: string,
  meta: TtsVoiceMeta,
  excitement: TtsExcitement,
  opts?: TtsOptions
): Promise<TtsAudioResult> {
  const audioAi = getGeminiAudioClient();
  if (!audioAi) throw new Error('GEMINI_API_KEY missing');

  const lines = (opts?.lines || []).filter((l) => (l.geminiSpeechText || l.speechText || l.text || '').trim().length > 0);
  const isMultiSpeaker = lines.length >= 2;

  if (isMultiSpeaker) {
    const interaction = await withTimeout(
      audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: lines.map((line, idx) => {
          const speakerKey = resolveVoiceKey(line.speaker);
          const speakerName = speakerDisplayName(speakerKey);
          const spoken = (line.geminiSpeechText || line.speechText || line.text).trim();
          return {
            type: 'text',
            text: `${speakerName}: ${spoken}`,
            annotations: [
              {
                type: 'speech_metadata',
                speaker: speakerName,
                style: line.style || getGeminiStyleForSpeaker(speakerKey, excitement, idx > 0),
              },
            ],
          };
        }),
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: [
              { speaker: 'Kabir', voice: TTS_VOICES.kabir.geminiVoice },
              { speaker: 'Meera', voice: TTS_VOICES.meera.geminiVoice },
            ],
          },
        },
      } as any),
      14000,
      'Gemini dual-speaker TTS'
    );

    const audio = (interaction as any)?.output_audio;
    if (!audio?.data) throw new Error('Gemini dual-speaker TTS returned empty audio');
    const raw = Buffer.from(audio.data, 'base64');
    const rawMime = String(audio.mime_type || 'audio/wav');
    const isPcm = /l16|pcm/i.test(rawMime);
    const buffer = isPcm ? ensurePlayableWav(raw, 24000) : raw;
    const mimeType = isPcm ? 'audio/wav' : (rawMime || 'audio/wav');
    console.log(`[TTS] Gemini 3.8 Flash dual-host banter lines=${lines.length} mood=${excitement} bytes=${buffer.length} mime=${mimeType}`);
    return { buffer, mimeType, provider: 'gemini' };
  }

  const singleLine = lines[0];
  const spoken = (singleLine?.geminiSpeechText || singleLine?.speechText || text).trim();
  if (!spoken) throw new Error('Empty commentary speech text');
  const useFlash = excitement === 'hype' || excitement === 'drama';
  const model = useFlash ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
  const styleHint = singleLine?.style || getGeminiStyleForSpeaker(meta.key, excitement, false);

  const interaction = await withTimeout(
    audioAi.interactions.create({
      model,
      input: [
        {
          type: 'text',
          text: spoken,
          annotations: [
            {
              type: 'speech_metadata',
              style: styleHint,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'hi-IN',
            voice: meta.geminiVoice,
          },
        ],
      },
    } as any),
    12000,
    'Gemini TTS'
  );

  const audio = (interaction as any)?.output_audio;
  if (!audio?.data) throw new Error('Gemini TTS returned empty audio');
  const raw = Buffer.from(audio.data, 'base64');
  const rawMime = String(audio.mime_type || 'audio/wav');
  const isPcm = /l16|pcm/i.test(rawMime);
  const buffer = isPcm ? ensurePlayableWav(raw, 24000) : raw;
  const mimeType = isPcm ? 'audio/wav' : (rawMime || 'audio/wav');
  console.log(`[TTS] Gemini (${model}) voice=${meta.key}/${meta.geminiVoice} mood=${excitement} bytes=${buffer.length} mime=${mimeType}`);
  return { buffer, mimeType, provider: 'gemini' };
}

// Warm, natural broadcast prosody curves for Edge Neural Hindi voices.
// Avoids shrill high pitch (+4Hz) and rushed pacing (+10%) that made commentary sound robotic.
function getProsodyForExcitement(meta: TtsVoiceMeta, excitement: TtsExcitement): { rate: string; pitch: string; volume: string } {
  if (excitement === 'hype') {
    return {
      rate: meta.gender === 'male' ? '+4%' : '+3%',
      pitch: meta.gender === 'male' ? '+0Hz' : '+0Hz',
      volume: '+6%',
    };
  }
  if (excitement === 'drama') {
    return {
      rate: meta.gender === 'male' ? '+1%' : '+1%',
      pitch: meta.gender === 'male' ? '-2Hz' : '-1Hz',
      volume: '+4%',
    };
  }
  if (excitement === 'lively') {
    return {
      rate: meta.gender === 'male' ? '+2%' : '+2%',
      pitch: meta.gender === 'male' ? '-1Hz' : '-1Hz',
      volume: '+2%',
    };
  }
  return {
    rate: meta.baseRate,
    pitch: meta.basePitch,
    volume: '+0%',
  };
}

function polishSpeechText(raw: string): string {
  return stripSpeechTags(raw)
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\.{3,}/g, ', ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+([,।!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

async function synthesizeEdgeSingle(text: string, meta: TtsVoiceMeta, excitement: TtsExcitement): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(meta.edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  const clean = polishSpeechText(text);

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
  return buffer;
}

// ── Fallback 1: 100% Free Microsoft Edge Hindi Neural TTS (Devanagari + dual-host stitching) ──
async function edgeTTS(
  text: string,
  meta: TtsVoiceMeta,
  excitement: TtsExcitement,
  opts?: TtsOptions
): Promise<TtsAudioResult> {
  const lines = (opts?.lines || []).filter((l) => stripSpeechTags(l.speechText || l.text).length > 0);
  if (lines.length >= 2) {
    const mp3Buffers: Buffer[] = [];
    for (const line of lines) {
      const lineMeta = TTS_VOICES[resolveVoiceKey(line.speaker)] || meta;
      const lineBuf = await synthesizeEdgeSingle(line.speechText || line.text, lineMeta, excitement);
      mp3Buffers.push(lineBuf);
    }
    const combined = Buffer.concat(mp3Buffers);
    console.log(`[TTS] Edge Neural dual-host fallback lines=${lines.length} mood=${excitement} bytes=${combined.length}`);
    return { buffer: combined, mimeType: 'audio/mpeg', provider: 'edge' };
  }

  const spoken = lines[0]?.speechText || text;
  const buffer = await synthesizeEdgeSingle(spoken, meta, excitement);
  console.log(`[TTS] Edge Neural voice=${meta.key} (${meta.edgeVoice}) mood=${excitement} bytes=${buffer.length}`);
  return { buffer, mimeType: 'audio/mpeg', provider: 'edge' };
}

// ── Fallback 2: 100% Free Google Translate Hindi TTS (plain HTTPS) ──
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
 * stream audio directly from CDN edge servers instead of draining Node bandwidth.
 */
export async function uploadCommentaryAudioToCdn(
  buffer: Buffer,
  mimeType: string,
  publicId: string
): Promise<string | null> {
  if (!isCloudinaryReady() || !buffer.length) return null;
  const isMp3 = /mpeg|mp3/i.test(mimeType);
  const isWav = /wav|wave/i.test(mimeType);
  const safeId = publicId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  try {
    const url = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000);
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'gullycast/commentary',
          public_id: safeId,
          resource_type: 'video',
          ...(isMp3 ? { format: 'mp3' } : isWav ? { format: 'wav' } : {}),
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

// Expressive Commentary TTS pipeline:
// 1. Primary  = Gemini 3.8 Expressive TTS (v1beta) — Devanagari + natural emotion + Kabir/Meera dual-speaker banter
// 2. Fallback = Microsoft Edge Neural Hindi (hi-IN-MadhurNeural / hi-IN-SwaraNeural) — Devanagari + dual-host MP3 stitching
// 3. Safety   = Google Translate Hindi TTS (Devanagari)
export async function textToSpeech(
  text: string,
  voice = DEFAULT_VOICE,
  excitement: TtsExcitement = 'lively',
  opts?: TtsOptions
): Promise<TtsAudioResult> {
  const { meta } = resolveVoiceMeta(voice);
  try {
    return await geminiTTS(text, meta, excitement, opts);
  } catch (geminiErr: any) {
    console.warn(`[TTS] Gemini TTS skipped/failed (${geminiErr?.message || geminiErr}) — falling back to Edge Neural Hindi`);
  }

  try {
    return await edgeTTS(text, meta, excitement, opts);
  } catch (edgeErr: any) {
    console.warn(`[TTS] Edge TTS failed (${edgeErr?.message || edgeErr}) — falling back to Google Hindi TTS`);
    return await googleTTS(text);
  }
}
