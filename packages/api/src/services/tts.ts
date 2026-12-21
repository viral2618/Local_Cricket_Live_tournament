import { spawn } from 'child_process';
import { v2 as cloudinary } from 'cloudinary';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { getGeminiAudioClient } from './gemini';
import { stripSpeechTags } from './commentary';

export interface TtsVoiceMeta {
  label: string;
  lang: string;
  style: string;
  edgeFallback: string;
}

export const TTS_VOICES: Record<string, TtsVoiceMeta> = {
  Puck: {
    label: 'Puck (Comedy Desi Boy)',
    lang: 'hi-IN',
    style:
      'Energetic, hilarious Indian street-cricket commentator speaking natural Hinglish with big excitement, playful comic timing, and genuine human laughter like a live Hindi stadium comedy box.',
    edgeFallback: 'hi-IN-MadhurNeural',
  },
  Fenrir: {
    label: 'Fenrir (Joshi Stadium Hype)',
    lang: 'hi-IN',
    style:
      'Booming, hyper-energetic Indian Hindi cricket commentator bursting with drama, passion, rising pitch on boundaries and wickets, speaking natural Hinglish like a packed stadium broadcast.',
    edgeFallback: 'hi-IN-MadhurNeural',
  },
  Charon: {
    label: 'Charon (Thanda Comedy Ustaad)',
    lang: 'hi-IN',
    style:
      'Calm, witty senior Indian cricket commentator delivering deadpan Hindi-Hinglish humor, cheeky roasting, and warm chuckles with relaxed broadcast confidence.',
    edgeFallback: 'hi-IN-MadhurNeural',
  },
  Kore: {
    label: 'Kore (Mirchi Field Desk)',
    lang: 'hi-IN',
    style:
      'Lively, bright, funny Indian female cricket commentator speaking expressive Hinglish with crisp energy, teasing wit, and natural smile in her voice.',
    edgeFallback: 'hi-IN-SwaraNeural',
  },
  Zephyr: {
    label: 'Zephyr (Prime-Time Fun Host)',
    lang: 'hi-IN',
    style:
      'Warm, playful, charismatic Indian female broadcast anchor speaking fluent Hinglish with lively conversational rhythm and expressive reactions.',
    edgeFallback: 'hi-IN-SwaraNeural',
  },
};

export const DEFAULT_VOICE = 'Puck';

export interface TtsAudioResult {
  buffer: Buffer;
  mimeType: string;
  provider: 'gemini' | 'edge' | 'google';
}

function resolveVoiceMeta(voice: string): { key: string; meta: TtsVoiceMeta } {
  if (TTS_VOICES[voice]) return { key: voice, meta: TTS_VOICES[voice] };
  return { key: DEFAULT_VOICE, meta: TTS_VOICES[DEFAULT_VOICE] };
}

// ── Primary: Google Gemini 3.8 TTS (Flash w/ expressive bursts -> Flash-Lite fallback) ──
async function geminiTTS(text: string, voiceKey: string, meta: TtsVoiceMeta): Promise<TtsAudioResult> {
  const audioAi = getGeminiAudioClient();
  if (!audioAi) throw new Error('GEMINI_API_KEY not configured');

  // 1) Flagship gemini-3.8-flash-tts (supports <laugh>, <gasp>, <breath> + Voice Design speakers config)
  try {
    const speakerName = 'Commentator';
    const flashRes = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-tts',
      input: [
        {
          type: 'text',
          text: `${speakerName}: ${text}`,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: speakerName,
              style: `${meta.style} Natural Indian Hinglish pronunciation.`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: {
          speakers: [
            {
              speaker: speakerName,
              voice: voiceKey,
            },
          ],
        },
      },
      store: false,
    } as any);

    const flashAudio = flashRes.output_audio;
    if (flashAudio?.data) {
      const buffer = Buffer.from(flashAudio.data, 'base64');
      console.log(`[TTS] Gemini gemini-3.8-flash-tts voice=${voiceKey} bytes=${buffer.length}`);
      return {
        buffer,
        mimeType: flashAudio.mime_type || 'audio/wav',
        provider: 'gemini',
      };
    }
  } catch (flashErr: any) {
    console.warn(`[TTS] gemini-3.8-flash-tts failed (${flashErr?.message || flashErr}) — trying gemini-3.8-flash-lite-tts`);
  }

  // 2) Cost/latency-optimized gemini-3.8-flash-lite-tts (array speech_config with explicit hi-IN language)
  const cleanText = stripSpeechTags(text);
  const liteRes = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: `${meta.style} Natural Indian Hinglish pronunciation.`,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: meta.lang,
          voice: voiceKey,
        },
      ],
    },
    store: false,
  } as any);

  const liteAudio = liteRes.output_audio;
  if (!liteAudio?.data) throw new Error('Gemini TTS returned no audio data');

  const buffer = Buffer.from(liteAudio.data, 'base64');
  console.log(`[TTS] Gemini gemini-3.8-flash-lite-tts voice=${voiceKey} bytes=${buffer.length}`);
  return {
    buffer,
    mimeType: liteAudio.mime_type || 'audio/wav',
    provider: 'gemini',
  };
}

// ── Fallback 1: Edge Hindi Neural TTS (plain text without tags) ──
async function edgeTTS(text: string, edgeVoice: string): Promise<TtsAudioResult> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const clean = stripSpeechTags(text);
  const { audioStream } = tts.toStream(clean);

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
    audioStream.on('end', () => resolve(Buffer.concat(chunks)));
    audioStream.on('error', reject);
  });
  return { buffer, mimeType: 'audio/mpeg', provider: 'edge' };
}

// ── Fallback 2: Google Translate Hindi TTS (plain HTTPS) ──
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

// ── Zero-cost bandwidth optimization: transcode bulky WAV (~400 KB) to 32kbps mono MP3 (~40 KB) ──
let ffmpegAvailable: boolean | null = null;
function compressAudioBuffer(buffer: Buffer, mimeType: string): Promise<{ buffer: Buffer; mimeType: string }> {
  if (ffmpegAvailable === false) return Promise.resolve({ buffer, mimeType });
  if (!/wav|pcm|x-wav/i.test(mimeType) || buffer.length < 80_000) {
    return Promise.resolve({ buffer, mimeType });
  }
  return new Promise((resolve) => {
    const outChunks: Buffer[] = [];
    let settled = false;
    const finish = (res: { buffer: Buffer; mimeType: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const ff = spawn(
      'ffmpeg',
      [
        '-loglevel', 'error',
        '-i', 'pipe:0',
        '-vn',
        '-ar', '24000',
        '-ac', '1',
        '-b:a', '32k',
        '-f', 'mp3',
        'pipe:1',
      ],
      { stdio: ['pipe', 'pipe', 'ignore'] }
    );
    const timer = setTimeout(() => {
      try { ff.kill('SIGKILL'); } catch {}
      finish({ buffer, mimeType });
    }, 6000);
    ff.stdout.on('data', (c: Buffer) => outChunks.push(c));
    ff.on('error', () => {
      clearTimeout(timer);
      ffmpegAvailable = false;
      finish({ buffer, mimeType });
    });
    ff.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && outChunks.length > 0) {
        ffmpegAvailable = true;
        const mp3 = Buffer.concat(outChunks);
        if (mp3.length > 0 && mp3.length < buffer.length) {
          console.log(`[TTS] Compressed WAV ${buffer.length}B -> MP3 ${mp3.length}B (${Math.round((mp3.length / buffer.length) * 100)}%)`);
          return finish({ buffer: mp3, mimeType: 'audio/mpeg' });
        }
      }
      finish({ buffer, mimeType });
    });
    ff.stdin.on('error', () => {});
    ff.stdin.end(buffer);
  });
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
 * Uploads one commentary audio clip to Cloudinary's free CDN so 2,000+ viewers
 * download audio from CDN edge servers instead of draining Node server bandwidth.
 * Returns null cleanly when Cloudinary is not configured or upload fails.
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

// Primary = Gemini 3.8 Flash TTS (expressive Hinglish comedy + vocal bursts).
// Falls back to Hindi Edge neural voice -> Hindi Google TTS if key missing or transient error.
// Automatically compresses bulky WAV outputs to crisp 32kbps mono MP3 when ffmpeg is present.
export async function textToSpeech(text: string, voice = DEFAULT_VOICE): Promise<TtsAudioResult> {
  const { key, meta } = resolveVoiceMeta(voice);
  let result: TtsAudioResult;
  try {
    result = await geminiTTS(text, key, meta);
  } catch (e: any) {
    console.warn(`[TTS] Gemini failed (${e?.message || e}) — falling back to Edge Hindi neural TTS`);
    try {
      result = await edgeTTS(text, meta.edgeFallback);
    } catch (e2: any) {
      console.warn(`[TTS] Edge failed (${e2?.message || e2}) — falling back to Google Hindi TTS`);
      result = await googleTTS(text);
    }
  }
  const compact = await compressAudioBuffer(result.buffer, result.mimeType);
  return { ...result, buffer: compact.buffer, mimeType: compact.mimeType };
}
