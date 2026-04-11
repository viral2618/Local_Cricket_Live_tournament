/**
 * 📡 STREAM CRUD TESTS
 *
 * Run: npx playwright test tests/stream.spec.ts --project=api --reporter=list
 *
 * Kya test hota hai:
 *  - Admin se match + stream banana
 *  - Stream fetch karna (by matchId)
 *  - Stream update (hls_url, camera_name, is_active)
 *  - Stream delete
 *  - Auth checks (viewer stream nahi bana sakta)
 *  - Proxy endpoint (CORS fix)
 *  - Health check endpoint
 */

import { test, expect, request } from '@playwright/test';

const API = 'http://localhost:4000';
const RUN_ID = Date.now();

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || '';

// Public HLS stream for testing
const TEST_HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const TEST_HLS_2 = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';

let adminToken = '';
let matchId = '';
let streamId = '';

// ─────────────────────────────────────────
// SETUP — admin login + match banana
// ─────────────────────────────────────────
test.beforeAll(async () => {
  if (!ADMIN_PASS) {
    console.log('⚠️  TEST_ADMIN_PASSWORD set karo .env.test mein');
    return;
  }

  const ctx = await request.newContext();

  // Admin login
  const loginRes = await ctx.post(`${API}/api/auth/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASS },
  });
  expect(loginRes.status()).toBe(200);
  const loginBody = await loginRes.json();
  adminToken = loginBody.token;
  console.log('✅ Admin logged in');

  // Test match banana
  const matchRes = await ctx.post(`${API}/api/matches`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { title: `Stream Test Match ${RUN_ID}`, venue: 'Test Ground', status: 'live' },
  });
  expect(matchRes.status()).toBe(201);
  matchId = (await matchRes.json()).id;
  console.log(`✅ Test match created: ${matchId}`);
});

// ─────────────────────────────────────────
// 1. STREAM CREATE
// ─────────────────────────────────────────
test.describe('Stream Create', () => {

  test('❌ create stream without auth → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      data: { match_id: matchId, camera_name: 'Cam1', hls_url: TEST_HLS },
    });
    expect(res.status()).toBe(401);
  });

  test('❌ create stream missing hls_url → 400', async () => {
    if (!adminToken) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { match_id: matchId, camera_name: 'Cam1' }, // hls_url missing
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('hls_url');
  });

  test('❌ create stream missing match_id → 400', async () => {
    if (!adminToken) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { camera_name: 'Cam1', hls_url: TEST_HLS }, // match_id missing
    });
    expect(res.status()).toBe(400);
  });

  test('✅ admin creates stream → 201 + stream object', async () => {
    if (!adminToken || !matchId) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        match_id: matchId,
        camera_name: 'Main Camera',
        hls_url: TEST_HLS,
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    expect(body.camera_name).toBe('Main Camera');
    expect(body.hls_url).toBe(TEST_HLS);
    expect(body.is_active).toBe(true);
    expect(body.match_id).toBe(matchId);
    // rtmp_key auto-generate hona chahiye
    expect(body.rtmp_key).toBeTruthy();
    streamId = body.id;
    console.log(`✅ Stream created: ${streamId}`);
  });

  test('✅ second stream bhi add ho sakti hai same match mein', async () => {
    if (!adminToken || !matchId) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {
        match_id: matchId,
        camera_name: 'Side Camera',
        hls_url: TEST_HLS_2,
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.camera_name).toBe('Side Camera');
  });

});

// ─────────────────────────────────────────
// 2. STREAM READ
// ─────────────────────────────────────────
test.describe('Stream Read', () => {

  test('✅ GET streams by matchId → array with our streams', async () => {
    if (!matchId) return;
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/${matchId}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThanOrEqual(2); // 2 streams banaye the
    // Har stream mein required fields hone chahiye
    for (const s of body) {
      expect(s.id).toBeTruthy();
      expect(s.camera_name).toBeTruthy();
      expect(s.hls_url).toBeTruthy();
      expect(s.is_active).toBe(true);
    }
  });

  test('✅ GET streams for non-existent match → empty array', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/00000000-0000-0000-0000-000000000000`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  test('✅ inactive stream GET mein nahi aati', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();

    // Stream deactivate karo
    await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { is_active: false },
    });

    // GET karo — inactive stream nahi aani chahiye
    const res = await ctx.get(`${API}/api/streams/${matchId}`);
    const body = await res.json();
    const found = body.find((s: any) => s.id === streamId);
    expect(found).toBeUndefined();

    // Reactivate karo
    await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { is_active: true },
    });
  });

});

// ─────────────────────────────────────────
// 3. STREAM UPDATE
// ─────────────────────────────────────────
test.describe('Stream Update', () => {

  test('❌ update without auth → 401', async () => {
    if (!streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      data: { hls_url: TEST_HLS_2 },
    });
    expect(res.status()).toBe(401);
  });

  test('✅ update hls_url → new URL saved', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { hls_url: TEST_HLS_2 },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).hls_url).toBe(TEST_HLS_2);
  });

  test('✅ update camera_name → new name saved', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { camera_name: 'Updated Camera' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).camera_name).toBe('Updated Camera');
  });

  test('✅ toggle is_active false → stream inactive', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { is_active: false },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).is_active).toBe(false);
  });

  test('✅ toggle is_active true → stream active again', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { is_active: true },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).is_active).toBe(true);
  });

  test('❌ update with empty body → 400', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: {},
    });
    expect(res.status()).toBe(400);
  });

});

// ─────────────────────────────────────────
// 4. PROXY ENDPOINT
// ─────────────────────────────────────────
test.describe('Stream Proxy (CORS fix)', () => {

  test('❌ proxy without url param → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/proxy`);
    expect(res.status()).toBe(400);
  });

  test('❌ proxy with invalid protocol → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent('ftp://bad.com')}`);
    expect(res.status()).toBe(400);
  });

  test('✅ proxy public HLS → 200 + correct content-type', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent(TEST_HLS)}`);
    expect([200, 206]).toContain(res.status());
    expect(res.headers()['content-type']).toContain('mpegurl');
  });

  test('✅ proxy sets CORS header *', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent(TEST_HLS)}`);
    expect(res.headers()['access-control-allow-origin']).toBe('*');
  });

  test('✅ proxy sets no-cache header', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent(TEST_HLS)}`);
    expect(res.headers()['cache-control']).toContain('no-cache');
  });

});

// ─────────────────────────────────────────
// 5. HEALTH CHECK ENDPOINT
// ─────────────────────────────────────────
test.describe('Stream Health Check', () => {

  test('❌ health without url → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/health`);
    expect(res.status()).toBe(400);
  });

  test('✅ live public stream → ok: true', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/health?url=${encodeURIComponent(TEST_HLS)}`);
    expect(res.status()).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });

  test('✅ dead URL → ok: false with reason', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/health?url=${encodeURIComponent('http://192.168.99.99:9999/dead.m3u8')}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.reason).toBeTruthy();
  });

});

// ─────────────────────────────────────────
// 6. STREAM DELETE
// ─────────────────────────────────────────
test.describe('Stream Delete', () => {

  test('❌ delete without auth → 401', async () => {
    if (!streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.delete(`${API}/api/streams/${streamId}`);
    expect(res.status()).toBe(401);
  });

  test('✅ admin deletes stream → 200 success', async () => {
    if (!adminToken || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.delete(`${API}/api/streams/${streamId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  test('✅ deleted stream no longer in GET', async () => {
    if (!matchId || !streamId) return;
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/streams/${matchId}`);
    const body = await res.json();
    const found = body.find((s: any) => s.id === streamId);
    expect(found).toBeUndefined();
  });

});
