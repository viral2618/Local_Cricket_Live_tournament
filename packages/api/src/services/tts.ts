import { spawn } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { readFile, unlink } from 'fs/promises';
import { randomUUID } from 'crypto';

// Voice options — Microsoft neural voices via edge-tts
const VOICE = 'en-IN-PrabhatNeural'; // Indian English male — perfect for cricket

export async function textToSpeech(text: string): Promise<Buffer> {
  const outFile = join(tmpdir(), `commentary-${randomUUID()}.mp3`);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn('edge-tts', [
      '--voice', VOICE,
      '--text', text,
      '--write-media', outFile,
    ]);

    let stderr = '';
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`edge-tts failed (code ${code}): ${stderr}`));
    });
    proc.on('error', reject);
  });

  const buffer = await readFile(outFile);
  await unlink(outFile).catch(() => {});
  return buffer;
}
