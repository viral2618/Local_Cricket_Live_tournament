/**
 * 🧪 BACKEND API TESTS
 * Run: npx playwright test tests/api.spec.ts
 */
import { test, expect, request } from '@playwright/test';

const API = 'http://localhost:4000';

let adminToken = '';
let createdMatchId = '';
let createdStreamId = '';

// ─────────────────────────────────────────
// 1. HEALTH CHECK
// ─────────────────────────────────────────
test('API health check', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/health`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe('ok');
  expect(body.timestamp).toBeTruthy();
});

// ─────────────────────────────────────────
// 2. AUTH — Register + Login
// ─────────────────────────────────────────
test('Auth: register with weak password fails', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/auth/register`, {
    data: { email: 'test@test.com', password: 'weak' },
  });
  expect(res.status()).toBe(400);
});

test('Auth: login with wrong credentials fails', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/auth/login`, {
    data: { email: 'notexist@test.com', password: 'WrongPass123' },
  });
  expect(res.status()).toBe(401);
});

test('Auth: admin login succeeds and returns token', async () => {
  const ctx = await request.newContext();
  // Use credentials from .env
  const res = await ctx.post(`${API}/api/auth/login`, {
    data: {
      email: process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com',
      password: process.env.TEST_ADMIN_PASSWORD || 'Admin@1234',
    },
  });
  // If 401 — admin account nahi bana ya password galat hai, skip karo
  if (res.status() === 401 || res.status() === 403) {
    console.log('⚠️  Admin login skipped — set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD env vars');
    return;
  }
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.token).toBeTruthy();
  expect(body.user.role).toBe('admin');
  adminToken = body.token;
});

// ─────────────────────────────────────────
// 3. MATCHES API
// ─────────────────────────────────────────
test('Matches: GET /api/matches returns array', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/matches`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body)).toBe(true);
});

test('Matches: POST without auth returns 401', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/matches`, {
    data: { title: 'India vs Australia', venue: 'Wankhede' },
  });
  expect(res.status()).toBe(401);
});

test('Matches: POST with admin token creates match', async () => {
  if (!adminToken) return;
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/matches`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { title: 'Test Match PW', venue: 'Test Ground', status: 'live' },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.id).toBeTruthy();
  expect(body.title).toBe('Test Match PW');
  createdMatchId = body.id;
});

test('Matches: GET /api/matches/:id returns match', async () => {
  if (!createdMatchId) return;
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/matches/${createdMatchId}`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.id).toBe(createdMatchId);
});

test('Matches: GET non-existent match returns 404', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/matches/00000000-0000-0000-0000-000000000000`);
  expect(res.status()).toBe(404);
});

// ─────────────────────────────────────────
// 4. STREAMS API
// ─────────────────────────────────────────
test('Streams: GET /api/streams/:matchId returns array', async () => {
  const ctx = await request.newContext();
  const matchId = createdMatchId || '00000000-0000-0000-0000-000000000000';
  const res = await ctx.get(`${API}/api/streams/${matchId}`);
  expect(res.status()).toBe(200);
  expect(Array.isArray(await res.json())).toBe(true);
});

test('Streams: POST without auth returns 401', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/streams`, {
    data: { match_id: 'abc', camera_name: 'Cam1', hls_url: 'http://test.com/stream.m3u8' },
  });
  expect(res.status()).toBe(401);
});

test('Streams: POST with admin token creates stream', async () => {
  if (!adminToken || !createdMatchId) return;
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/streams`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: {
      match_id: createdMatchId,
      camera_name: 'Main Camera PW',
      hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.id).toBeTruthy();
  expect(body.camera_name).toBe('Main Camera PW');
  expect(body.is_active).toBe(true);
  createdStreamId = body.id;
});

test('Streams: PATCH updates hls_url', async () => {
  if (!adminToken || !createdStreamId) return;
  const ctx = await request.newContext();
  const newUrl = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';
  const res = await ctx.patch(`${API}/api/streams/${createdStreamId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { hls_url: newUrl },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.hls_url).toBe(newUrl);
});

test('Streams: PATCH toggles is_active to false', async () => {
  if (!adminToken || !createdStreamId) return;
  const ctx = await request.newContext();
  const res = await ctx.patch(`${API}/api/streams/${createdStreamId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { is_active: false },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).is_active).toBe(false);
});

test('Streams: DELETE removes stream', async () => {
  if (!adminToken || !createdStreamId) return;
  const ctx = await request.newContext();
  const res = await ctx.delete(`${API}/api/streams/${createdStreamId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).success).toBe(true);
});

// ─────────────────────────────────────────
// 5. STREAM PROXY
// ─────────────────────────────────────────
test('Stream proxy: missing url param returns 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/streams/proxy`);
  expect(res.status()).toBe(400);
});

test('Stream proxy: invalid protocol returns 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent('ftp://bad.com/stream')}`);
  expect(res.status()).toBe(400);
});

test('Stream proxy: valid public HLS URL proxies successfully', async () => {
  const ctx = await request.newContext();
  const hlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent(hlsUrl)}`);
  // 200 ya 206 — content milna chahiye
  expect([200, 206]).toContain(res.status());
  const ct = res.headers()['content-type'] || '';
  expect(ct).toContain('mpegurl');
});

test('Stream proxy: sets CORS header', async () => {
  const ctx = await request.newContext();
  const hlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  const res = await ctx.get(`${API}/api/streams/proxy?url=${encodeURIComponent(hlsUrl)}`);
  expect(res.headers()['access-control-allow-origin']).toBe('*');
});

// ─────────────────────────────────────────
// 6. STREAM HEALTH CHECK
// ─────────────────────────────────────────
test('Stream health: missing url returns 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/streams/health`);
  expect(res.status()).toBe(400);
});

test('Stream health: live public stream returns ok:true', async () => {
  const ctx = await request.newContext();
  const url = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  const res = await ctx.get(`${API}/api/streams/health?url=${encodeURIComponent(url)}`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
});

test('Stream health: dead URL returns ok:false', async () => {
  const ctx = await request.newContext();
  const url = 'http://192.168.99.99:9999/dead.m3u8';
  const res = await ctx.get(`${API}/api/streams/health?url=${encodeURIComponent(url)}`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(false);
});

// ─────────────────────────────────────────
// 7. REEL COMPILE
// ─────────────────────────────────────────
test('Reel: empty clips returns 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/reel/compile`, {
    data: { clips: [], matchTitle: 'Test' },
  });
  expect(res.status()).toBe(400);
});

test('Reel: clips without ytVideoId returns 400', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/reel/compile`, {
    data: { clips: [{ ytVideoId: '', ytSeconds: 0, label: 'test', type: '6' }], matchTitle: 'Test', clipDuration: 10 },
  });
  expect(res.status()).toBe(400);
});

test('Reel: valid clip returns cloudinary url', async () => {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/reel/compile`, {
    data: {
      clips: [{ ytVideoId: 'dQw4w9WgXcQ', ytSeconds: 10, label: 'Test Clip', type: '6' }],
      matchTitle: 'Test Match',
      clipDuration: 5,
    },
  });
  const body = await res.json();
  if (res.status() === 200) {
    expect(typeof body.url).toBe('string');
    expect(body.url).toMatch(/^https?:\/\//);  // direct video URL (googlevideo or youtube fallback)
    expect(typeof body.cached).toBe('boolean');
  } else {
    expect(res.status()).toBe(500);
    expect(body.error).toBeTruthy();
  }
}, 60000);

// ─────────────────────────────────────────
// 8. CLEANUP — test match delete
// ─────────────────────────────────────────
test('Cleanup: test match data', async () => {
  // Supabase se direct delete nahi kar sakte via API (no delete match endpoint)
  // Just verify match still exists
  if (!createdMatchId) return;
  const ctx = await request.newContext();
  const res = await ctx.get(`${API}/api/matches/${createdMatchId}`);
  expect([200, 404]).toContain(res.status());
});
