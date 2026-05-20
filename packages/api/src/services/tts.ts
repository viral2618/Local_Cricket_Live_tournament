import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export const TTS_VOICES: Record<string, { label: string; lang: string }> = {
  'en-IN-PrabhatNeural':   { label: 'Prabhat (Hindi-EN Male)',   lang: 'en-IN' },
  'en-IN-NeerjaNeural':    { label: 'Neerja (Hindi-EN Female)',  lang: 'en-IN' },
  'hi-IN-MadhurNeural':    { label: 'Madhur (Hindi Male)',       lang: 'hi-IN' },
  'hi-IN-SwaraNeural':     { label: 'Swara (Hindi Female)',      lang: 'hi-IN' },
  'en-US-GuyNeural':       { label: 'Guy (US Male)',             lang: 'en-US' },
  'en-GB-RyanNeural':      { label: 'Ryan (UK Male)',            lang: 'en-GB' },
};

export const DEFAULT_VOICE = 'en-IN-PrabhatNeural';

export async function textToSpeech(text: string, voice = DEFAULT_VOICE): Promise<Buffer> {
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
