import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildClipPublicId,
  cleanupTempFileSafe,
  getCloudinaryUsageSnapshot,
  getCloudinaryVideoConfig,
  resolveSafeClipPath,
  safeDeleteCloudinaryVideo,
  uploadVideoClipToCloudinary,
  verifyFileForUpload,
} from '../../packages/api/src/services/cloudinaryVideo';
import {
  checkWorkerResources,
  getClipperMode,
  isSafeMediaSourceUrl,
  renderValidatedClipMp4,
  sweepExpiredTempClips,
} from '../../packages/api/src/services/videoClipper';
import {
  DEFAULT_PLANS,
  currentUtcPeriodKey,
  getCreatorRazorpayConfig,
  verifyRazorpayOrderPaymentSignature,
  verifyRazorpayWebhookHmac,
} from '../../packages/api/src/services/monetization';
import { deoverlapHighlightWindows, enrichHighlight } from '../../packages/api/src/utils/highlightClip';
import {
  castDrsVote,
  clearDrsMatch,
  closeDrsReview,
  decideDrsReview,
  getDrsStatePublic,
  startDrsReview,
} from '../../packages/api/src/services/drs';

describe('Cloudinary Video Service', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let tmpDir = '';

  beforeEach(() => {
    for (const k of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'CLOUDINARY_VIDEO_ENABLED']) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-test-clips-'));
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  });

  it('auto-disables cleanly when credentials are missing', () => {
    const cfg = getCloudinaryVideoConfig();
    expect(cfg.configured).toBe(false);
    expect(cfg.enabled).toBe(false);
    expect(cfg.disabledReason).toBeTruthy();
  });

  it('respects explicit CLOUDINARY_VIDEO_ENABLED=false even with credentials set', () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo';
    process.env.CLOUDINARY_API_KEY = '12345';
    process.env.CLOUDINARY_API_SECRET = 'secret';
    process.env.CLOUDINARY_VIDEO_ENABLED = 'false';
    const cfg = getCloudinaryVideoConfig();
    expect(cfg.configured).toBe(true);
    expect(cfg.enabled).toBe(false);
  });

  it('builds deterministic versioned public IDs and blocks path traversal characters', () => {
    const id1 = buildClipPublicId({ matchId: '../../evil', clipId: 'clip/1?x=2', processingVersion: 2 });
    const id2 = buildClipPublicId({ matchId: '../../evil', clipId: 'clip/1?x=2', processingVersion: 2 });
    expect(id1).toBe(id2);
    expect(id1).not.toContain('..');
    expect(id1).toMatch(/_v2$/);
  });

  it('confines clip paths strictly within allowedBaseDir', () => {
    expect(resolveSafeClipPath(path.join(tmpDir, 'a.mp4'), tmpDir)).toBe(path.resolve(tmpDir, 'a.mp4'));
    expect(resolveSafeClipPath(path.join(tmpDir, '..', 'escape.mp4'), tmpDir)).toBeNull();
    expect(resolveSafeClipPath(tmpDir + '-evil/a.mp4', tmpDir)).toBeNull();
    expect(resolveSafeClipPath(tmpDir, tmpDir)).toBeNull();
  });

  it('validates MP4 files and rejects missing, empty, oversized, fake, and symlink files', async () => {
    // Missing
    const missing = await verifyFileForUpload(path.join(tmpDir, 'none.mp4'), tmpDir, 1024 * 1024);
    expect(missing.ok).toBe(false);
    expect(missing.errorCode).toBe('file_missing');

    // Zero byte
    const emptyPath = path.join(tmpDir, 'empty.mp4');
    fs.writeFileSync(emptyPath, Buffer.alloc(0));
    const empty = await verifyFileForUpload(emptyPath, tmpDir, 1024 * 1024);
    expect(empty.ok).toBe(false);
    expect(empty.errorCode).toBe('zero_byte_output');

    // Invalid container (not ftyp)
    const fakePath = path.join(tmpDir, 'fake.mp4');
    fs.writeFileSync(fakePath, Buffer.from('not-an-mp4-header-at-all'));
    const fake = await verifyFileForUpload(fakePath, tmpDir, 1024 * 1024);
    expect(fake.ok).toBe(false);
    expect(fake.errorCode).toBe('invalid_video_container');

    // Valid ftyp header
    const validPath = path.join(tmpDir, 'valid.mp4');
    const mp4Buf = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
    fs.writeFileSync(validPath, mp4Buf);
    const ok = await verifyFileForUpload(validPath, tmpDir, 1024 * 1024);
    expect(ok.ok).toBe(true);
    expect(ok.bytes).toBe(mp4Buf.length);
    expect(ok.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Oversized
    const big = await verifyFileForUpload(validPath, tmpDir, 10);
    expect(big.ok).toBe(false);
    expect(big.errorCode).toBe('file_too_large');

    // Symlink rejected
    const symPath = path.join(tmpDir, 'sym.mp4');
    fs.symlinkSync(validPath, symPath);
    const sym = await verifyFileForUpload(symPath, tmpDir, 1024 * 1024);
    expect(sym.ok).toBe(false);
    expect(sym.errorCode).toBe('invalid_file_type');
  });

  it('returns disabled cleanly for uploads and usage without fabricating numbers', async () => {
    const up = await uploadVideoClipToCloudinary({
      filePath: path.join(tmpDir, 'x.mp4'),
      allowedBaseDir: tmpDir,
      matchId: 'match-1',
      clipId: 'clip-1',
      processingVersion: 1,
    });
    expect(up.ok).toBe(false);
    expect(up.errorCode).toBe('cloudinary_disabled');

    const usage = await getCloudinaryUsageSnapshot();
    expect(usage.available).toBe(false);
    expect(usage.source).toBe('provider');
    expect(usage.storageBytes).toBeNull();
    expect(usage.bandwidthBytes).toBeNull();

    const del = await safeDeleteCloudinaryVideo('gullycast/highlights/m/c_v1');
    expect(del.ok).toBe(false);
    expect(del.deleted).toBe(false);
  });

  it('refuses temp cleanup outside allowed directory', () => {
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-outside-'));
    const outsideFile = path.join(outsideDir, 'keep.mp4');
    fs.writeFileSync(outsideFile, 'keep');
    try {
      expect(cleanupTempFileSafe(outsideFile, tmpDir)).toBe(false);
      expect(fs.existsSync(outsideFile)).toBe(true);
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });
});

describe('FFmpeg Video Clipper Guards', () => {
  it('defaults REEL_SERVER_CLIPPER to off for zero unnecessary load', () => {
    const prev = process.env.REEL_SERVER_CLIPPER;
    delete process.env.REEL_SERVER_CLIPPER;
    try {
      expect(getClipperMode()).toBe('off');
    } finally {
      if (prev !== undefined) process.env.REEL_SERVER_CLIPPER = prev;
    }
  });

  it('blocks SSRF / private / non-HTTP URLs and permits safe public HTTPS URLs', () => {
    expect(isSafeMediaSourceUrl('https://cdn.example.com/match.mp4')).toBe(true);
    expect(isSafeMediaSourceUrl('http://127.0.0.1/secret')).toBe(false);
    expect(isSafeMediaSourceUrl('http://localhost:3000/api')).toBe(false);
    expect(isSafeMediaSourceUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeMediaSourceUrl('http://10.0.0.1/internal')).toBe(false);
    expect(isSafeMediaSourceUrl('http://192.168.1.5/cam')).toBe(false);
    expect(isSafeMediaSourceUrl('http://172.16.0.9/cam')).toBe(false);
    expect(isSafeMediaSourceUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeMediaSourceUrl('javascript:alert(1)')).toBe(false);
  });

  it('rejects invalid timestamps and blocked URLs before spawning FFmpeg', async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-clip-guard-'));
    try {
      const badUrl = await renderValidatedClipMp4({
        sourceUrl: 'http://127.0.0.1/x.mp4',
        outputPath: path.join(base, 'out.mp4'),
        allowedBaseDir: base,
        startSec: 0,
        endSec: 10,
      });
      expect(badUrl.ok).toBe(false);
      expect(badUrl.errorCode).toBe('invalid_source_url');

      const badTs = await renderValidatedClipMp4({
        sourceUrl: 'https://example.com/x.mp4',
        outputPath: path.join(base, 'out.mp4'),
        allowedBaseDir: base,
        startSec: 20,
        endSec: 10,
      });
      expect(badTs.ok).toBe(false);
      expect(badTs.errorCode).toBe('invalid_timestamps');

      const negTs = await renderValidatedClipMp4({
        sourceUrl: 'https://example.com/x.mp4',
        outputPath: path.join(base, 'out.mp4'),
        allowedBaseDir: base,
        startSec: -5,
        endSec: 10,
      });
      expect(negTs.ok).toBe(false);
      expect(negTs.errorCode).toBe('invalid_timestamps');

      const badOut = await renderValidatedClipMp4({
        sourceUrl: 'https://example.com/x.mp4',
        outputPath: path.join(base, '..', 'escape.mp4'),
        allowedBaseDir: base,
        startSec: 0,
        endSec: 10,
      });
      expect(badOut.ok).toBe(false);
      expect(badOut.errorCode).toBe('invalid_output_path');

      const resources = checkWorkerResources(base);
      expect(typeof resources.ok).toBe('boolean');
      expect(resources.maxConcurrent).toBe(1);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('sweepExpiredTempClips runs safely without crashing', () => {
    expect(typeof sweepExpiredTempClips(6)).toBe('number');
  });
});

describe('Creator Monetization Security & Integrity', () => {
  it('defines expected Free / Starter / Plus packages', () => {
    expect(DEFAULT_PLANS.free.price_inr).toBe(0);
    expect(DEFAULT_PLANS.free.monthly_credits).toBe(2);
    expect(DEFAULT_PLANS.starter.price_inr).toBe(49);
    expect(DEFAULT_PLANS.plus.price_inr).toBe(99);
  });

  it('formats UTC monthly period keys cleanly', () => {
    expect(currentUtcPeriodKey(new Date('2026-12-26T00:00:00Z'))).toBe('2026-12');
    expect(currentUtcPeriodKey(new Date('2026-01-05T00:00:00Z'))).toBe('2026-01');
  });

  it('verifies Razorpay webhook HMAC-SHA256 strictly in constant time', () => {
    const secret = 'whsec_test_12345';
    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured', id: 'evt_1' }));
    const validSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    expect(verifyRazorpayWebhookHmac(rawBody, validSig, secret)).toBe(true);
    expect(verifyRazorpayWebhookHmac(Buffer.from('{"tampered":true}'), validSig, secret)).toBe(false);
    expect(verifyRazorpayWebhookHmac(rawBody, 'bad_signature', secret)).toBe(false);
    expect(verifyRazorpayWebhookHmac(rawBody, validSig, '')).toBe(false);
  });

  it('verifies Razorpay checkout order signature strictly', () => {
    const secret = 'rzp_secret_abc';
    const orderId = 'order_123';
    const paymentId = 'pay_456';
    const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

    expect(verifyRazorpayOrderPaymentSignature(orderId, paymentId, validSig, secret)).toBe(true);
    expect(verifyRazorpayOrderPaymentSignature(orderId, 'pay_wrong', validSig, secret)).toBe(false);
    expect(verifyRazorpayOrderPaymentSignature('order_wrong', paymentId, validSig, secret)).toBe(false);
  });

  it('reports Razorpay unconfigured honestly when keys are missing', () => {
    const prevId = process.env.RAZORPAY_KEY_ID;
    const prevSecret = process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    try {
      expect(getCreatorRazorpayConfig().configured).toBe(false);
      expect(getCreatorRazorpayConfig().apiReady).toBe(false);
    } finally {
      if (prevId !== undefined) process.env.RAZORPAY_KEY_ID = prevId;
      if (prevSecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSecret;
    }
  });
});

describe('Regression: Existing Highlight Windowing & De-overlap', () => {
  it('computes expected windows and prevents overlapping same-video highlights', () => {
    const h1 = enrichHighlight({
      id: 'h1',
      type: '6',
      label: 'Big Six',
      ytVideoId: 'dQw4w9WgXcQ',
      ytSeconds: 100,
      batter: 'A',
      created_at: '2026-12-26T00:00:00Z',
    });
    const h2 = enrichHighlight({
      id: 'h2',
      type: '4',
      label: 'Boundary Four',
      ytVideoId: 'dQw4w9WgXcQ',
      ytSeconds: 104,
      batter: 'B',
      created_at: '2026-12-26T00:00:04Z',
    });
    expect(h1.durationSec).toBe(10);
    expect(h2.durationSec).toBe(8);

    const resolved = deoverlapHighlightWindows([h1, h2]);
    expect(resolved[0].endSec).toBeLessThanOrEqual(resolved[1].startSec);
    expect(resolved[0].durationSec).toBeGreaterThanOrEqual(3);
    expect(resolved[1].durationSec).toBeGreaterThanOrEqual(3);
  });
});

describe('Regression: Existing DRS Review Lifecycle', () => {
  const matchId = 'drs-reg-match-1';

  afterEach(() => {
    clearDrsMatch(matchId);
  });

  it('retains review on boundary/umpires_call and decrements reviewsLeft on lost review', () => {
    const started = startDrsReview(matchId, {
      id: 'rev-1',
      type: 'run_out',
      reviewingSide: 'batting',
      reviewingTeamSlot: 'home',
      reviewingTeamName: 'Team A',
      ytSeconds: 120,
      ytVideoId: 'dQw4w9WgXcQ',
    });
    expect(started.ok).toBe(true);
    expect(started.state.active?.clipStartSec).toBe(115);
    expect(started.state.active?.clipEndSec).toBe(125);

    const voted = castDrsVote(matchId, 'rev-1', 'voter-1', 'not_out');
    expect(voted.ok).toBe(true);
    expect(getDrsStatePublic(matchId).active?.votes.notOut).toBe(1);

    const lost = decideDrsReview(matchId, 'out');
    expect(lost.ok).toBe(true);
    expect(lost.state.active?.outcome).toBe('lost');
    expect(lost.state.reviewsLeft.home).toBe(1);

    closeDrsReview(matchId);
    const boundary = startDrsReview(matchId, {
      id: 'rev-2',
      type: 'boundary',
      reviewingSide: 'bowling',
      reviewingTeamSlot: 'home',
      reviewingTeamName: 'Team A',
    });
    expect(boundary.ok).toBe(true);
    const retained = decideDrsReview(matchId, 'not_out');
    expect(retained.ok).toBe(true);
    expect(retained.state.active?.outcome).toBe('retained');
    expect(retained.state.reviewsLeft.home).toBe(1);
  });
});
