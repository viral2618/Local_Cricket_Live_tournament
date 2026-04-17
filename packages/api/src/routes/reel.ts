import { Router, Request, Response } from 'express';
import ytdl from '@distube/ytdl-core';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';

// Point fluent-ffmpeg to the bundled static binary
if (ffmpegStatic) ffmpeg.setFfmpegPath(ffmpegStatic);

const router = Router();

interface ClipInput {
  ytVideoId: string;
  ytSeconds: number;
  label: string;
  type: string;
}

// Download a single YouTube video stream to a temp file
function downloadToFile(ytVideoId: string, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = `https://www.youtube.com/watch?v=${ytVideoId}`;
    const stream = ytdl(url, {
      quality: 'highestvideo',
      filter: (f) => f.container === 'mp4' && !!f.hasVideo,
    });
    const file = fs.createWriteStream(outPath);
    stream.pipe(file);
    stream.on('error', reject);
    file.on('finish', resolve);
    file.on('error', reject);
  });
}

// Trim a video file from startSec for durationSec seconds
function trimClip(input: string, output: string, startSec: number, durationSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(input)
      .setStartTime(startSec)
      .setDuration(durationSec)
      .outputOptions(['-c:v libx264', '-c:a aac', '-avoid_negative_ts make_zero', '-movflags +faststart'])
      .output(output)
      .on('end', resolve)
      .on('error', reject)
      .run();
  });
}

// Concatenate multiple trimmed clips into one final video
function concatClips(clipPaths: string[], output: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const listFile = output + '.txt';
    const content = clipPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(listFile, content);
    ffmpeg()
      .input(listFile)
      .inputOptions(['-f concat', '-safe 0'])
      .outputOptions(['-c copy', '-movflags +faststart'])
      .output(output)
      .on('end', () => { fs.unlinkSync(listFile); resolve(); })
      .on('error', (err) => { try { fs.unlinkSync(listFile); } catch {} reject(err); })
      .run();
  });
}

function cleanup(files: string[]) {
  for (const f of files) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {} }
}

// POST /api/reel/compile
// Body: { clips: ClipInput[], matchTitle: string, clipDuration: number }
router.post('/compile', async (req: Request, res: Response) => {
  const { clips, matchTitle = 'Highlights', clipDuration = 10 } = req.body as {
    clips: ClipInput[];
    matchTitle: string;
    clipDuration: number;
  };

  if (!Array.isArray(clips) || clips.length === 0) {
    return res.status(400).json({ error: 'clips array required' });
  }

  const validClips = clips.filter((c) => c.ytVideoId);
  if (validClips.length === 0) {
    return res.status(400).json({ error: 'No clips with YouTube video IDs' });
  }

  const tmpDir = path.join(os.tmpdir(), `reel_${uuidv4()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  const rawFiles: string[] = [];
  const trimmedFiles: string[] = [];
  const finalOutput = path.join(tmpDir, 'reel_final.mp4');

  try {
    // Send progress updates via SSE not possible here — just process sequentially
    for (let i = 0; i < validClips.length; i++) {
      const clip = validClips[i];
      const rawPath = path.join(tmpDir, `raw_${i}.mp4`);
      const trimPath = path.join(tmpDir, `trim_${i}.mp4`);

      // Download
      await downloadToFile(clip.ytVideoId, rawPath);
      rawFiles.push(rawPath);

      // Trim from ytSeconds for clipDuration seconds
      await trimClip(rawPath, trimPath, clip.ytSeconds, clipDuration);
      trimmedFiles.push(trimPath);
    }

    // Merge all trimmed clips
    await concatClips(trimmedFiles, finalOutput);

    // Stream the final file as download
    const safeTitle = matchTitle.replace(/[^a-z0-9]/gi, '_').slice(0, 40);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_highlights.mp4"`);

    const readStream = fs.createReadStream(finalOutput);
    readStream.pipe(res);
    readStream.on('end', () => cleanup([...rawFiles, ...trimmedFiles, finalOutput, tmpDir]));
    readStream.on('error', () => cleanup([...rawFiles, ...trimmedFiles, finalOutput, tmpDir]));

  } catch (err: any) {
    cleanup([...rawFiles, ...trimmedFiles, finalOutput]);
    try { fs.rmdirSync(tmpDir, { recursive: true }); } catch {}
    console.error('Reel compile error:', err?.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Reel compilation failed: ' + (err?.message || 'unknown error') });
    }
  }
});

export default router;
