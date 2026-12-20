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
      'Energetic, hilarious Indian street-cricket commentator speaking natural Hinglish with big excitement, playful comic timing, and genuine human laughter like a live Hindi IPL comedy box.',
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

// ── Primary: Google Gemini 3.8 Flash TTS (expressive vocal bursts + styles) ──
async function geminiTTS(text: string, voiceKey: string, meta: TtsVoiceMeta): Promise<TtsAudioResult> {
  const audioAi = getGeminiAudioClient();
  if (!audioAi) throw new Error('GEMINI_API_KEY not configured');

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-tts',
    input: [
      {
        type: 'text',
        text,
        annotations: [
          {
            type: 'speech_metadata',
            style: meta.style,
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

  const audio = interaction.output_audio;
  if (!audio?.data) throw new Error('Gemini TTS returned no audio data');

  // Unary default returns a complete WAV file (RIFF header, 24kHz mono 16-bit).
  return {
    buffer: Buffer.from(audio.data, 'base64'),
    mimeType: audio.mime_type || 'audio/wav',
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

// Primary = Gemini 3.8 Flash TTS (expressive Hinglish comedy + vocal bursts).
// Falls back to Hindi Edge neural voice -> Hindi Google TTS if key missing or transient error.
export async function textToSpeech(text: string, voice = DEFAULT_VOICE): Promise<TtsAudioResult> {
  const { key, meta } = resolveVoiceMeta(voice);
  try {
    return await geminiTTS(text, key, meta);
  } catch (e: any) {
    console.warn(`[TTS] Gemini failed (${e?.message || e}) — falling back to Edge Hindi neural TTS`);
    try {
      return await edgeTTS(text, meta.edgeFallback);
    } catch (e2: any) {
      console.warn(`[TTS] Edge failed (${e2?.message || e2}) — falling back to Google Hindi TTS`);
      return await googleTTS(text);
    }
  }
}
