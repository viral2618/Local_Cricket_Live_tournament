import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { synthesizeCloned, wavToMp3 } from './voiceClone';

export const TTS_VOICES: Record<string, { label: string; lang: string }> = {
  'en-IN-PrabhatNeural':   { label: 'Prabhat (Hindi-EN Male)',   lang: 'en-IN' },
  'en-IN-NeerjaNeural':    { label: 'Neerja (Hindi-EN Female)',  lang: 'en-IN' },
  'hi-IN-MadhurNeural':    { label: 'Madhur (Hindi Male)',       lang: 'hi-IN' },
  'hi-IN-SwaraNeural':     { label: 'Swara (Hindi Female)',      lang: 'hi-IN' },
  'en-US-GuyNeural':       { label: 'Guy (US Male)',             lang: 'en-US' },
  'en-GB-RyanNeural':      { label: 'Ryan (UK Male)',            lang: 'en-GB' },
  // virtual voice — sample + XTTS space se aata hai, warna preset fallback
  'clone':                 { label: 'Meri Awaaz (voice clone)',  lang: 'hi-IN' },
};

export const DEFAULT_VOICE = 'en-IN-PrabhatNeural';

// ── Edge TTS (primary — best quality) ─────────────────────────
async function edgeTTS(text: string, voice: string): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const { audioStream } = tts.toStream(text);

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
    audioStream.on('end', () => resolve(Buffer.concat(chunks)));
    audioStream.on('error', reject);
  });
}

// ── Google Translate TTS (fallback — plain HTTPS, works when WSS is blocked) ──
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
  // hi-IN voices -> Hindi audio, everything else -> English
  const tl = voice.startsWith('hi') ? 'hi' : 'en';
  const chunks = chunkText(text.slice(0, 1200));
  const buffers: Buffer[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${tl}&client=tw-ob&q=${encodeURIComponent(chunks[i])}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': GT_UA, 'Referer': 'https://translate.google.com/' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
    if (i < chunks.length - 1) await new Promise(r => setTimeout(r, 150));
  }
  return Buffer.concat(buffers);
}

// Primary = Edge (best quality). Any failure -> automatic Google fallback.
// voice 'clone' = sample (user ki awaaz) ke saath XTTS space se synth,
// sample na aaye ya space fail -> preset voice pe graceful fallback.
export async function textToSpeech(text: string, voice = DEFAULT_VOICE, sample?: Buffer | null): Promise<Buffer> {
  if (voice === 'clone') {
    if (sample) {
      const wav = await synthesizeCloned(text, sample);
      if (wav) return await wavToMp3(wav);
      console.warn('[TTS] clone synth fail — preset voice pe fallback');
    }
    voice = DEFAULT_VOICE;
  }
  try {
    return await edgeTTS(text, voice);
  } catch (e: any) {
    console.warn(`[TTS] Edge failed (${e?.message || e}) — falling back to Google Translate TTS`);
    return await googleTTS(text, voice);
  }
}
