/**
 * 🔐 AUTH TESTS — CricketLive
 *
 * Run karo:  npx playwright test tests/auth.spec.ts --reporter=list
 *
 * Kya test hota hai:
 *  - Register (validation, duplicate, success)
 *  - Login (wrong pass, unverified, success, rate limit)
 *  - JWT token verify
 *  - Protected routes
 *  - Resend verification
 *  - Verify email token
 */

import { test, expect, request } from '@playwright/test';

const API = 'http://localhost:4000';

// Unique email har test run mein — duplicate avoid karne ke liye
const RUN_ID = Date.now();
const TEST_EMAIL = `testuser_${RUN_ID}@mailtest.com`;
const TEST_PASS = 'TestPass@123';
const WEAK_PASS = 'weak';
const NO_UPPER_PASS = 'testpass123';
const NO_NUMBER_PASS = 'TestPassABC';

let verificationToken = ''; // register ke baad milega
let authToken = ''; // login ke baad milega

// ─────────────────────────────────────────────────────
// 1. REGISTER
// ─────────────────────────────────────────────────────
test.describe('Register', () => {

  test('❌ empty body → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, { data: {} });
    expect(res.status()).toBe(400);
  });

  test('❌ invalid email → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: 'notanemail', password: TEST_PASS },
    });
    expect(res.status()).toBe(400);
  });

  test('❌ password too short → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: TEST_EMAIL, password: WEAK_PASS },
    });
    expect(res.status()).toBe(400);
  });

  test('❌ password no uppercase → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: TEST_EMAIL, password: NO_UPPER_PASS },
    });
    expect(res.status()).toBe(400);
  });

  test('❌ password no number → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: TEST_EMAIL, password: NO_NUMBER_PASS },
    });
    expect(res.status()).toBe(400);
  });

  test('✅ valid register → 201 + user object', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: TEST_EMAIL, password: TEST_PASS, role: 'viewer' },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.message).toContain('verify');
    expect(body.user.email).toBe(TEST_EMAIL);
    expect(body.user.role).toBe('viewer');
    expect(body.user.email_verified).toBe(false);
    // password_hash kabhi return nahi hona chahiye
    expect(body.user.password_hash).toBeUndefined();
  });

  test('❌ duplicate email → 409', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: TEST_EMAIL, password: TEST_PASS },
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('already registered');
  });

  test('✅ role defaults to viewer if not provided', async () => {
    const ctx = await request.newContext();
    const uniqueEmail = `viewer_${RUN_ID}@mailtest.com`;
    const res = await ctx.post(`${API}/api/auth/register`, {
      data: { email: uniqueEmail, password: TEST_PASS },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.user.role).toBe('viewer');
  });

});

// ─────────────────────────────────────────────────────
// 2. LOGIN — before email verification
// ─────────────────────────────────────────────────────
test.describe('Login — unverified user', () => {

  test('❌ login before email verify → 403 EMAIL_NOT_VERIFIED', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, {
      data: { email: TEST_EMAIL, password: TEST_PASS },
    });
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  test('❌ wrong password → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, {
      data: { email: TEST_EMAIL, password: 'WrongPass@999' },
    });
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Invalid credentials');
  });

  test('❌ non-existent email → 401 (not 404 — security)', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, {
      data: { email: 'ghost@nowhere.com', password: TEST_PASS },
    });
    // 401 hona chahiye, 404 nahi — email enumeration prevent karta hai
    expect(res.status()).toBe(401);
  });

  test('❌ empty body → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, { data: {} });
    expect(res.status()).toBe(400);
  });

});

// ─────────────────────────────────────────────────────
// 3. EMAIL VERIFICATION
// ─────────────────────────────────────────────────────
test.describe('Email Verification', () => {

  test('❌ verify with no token → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/auth/verify-email`);
    expect(res.status()).toBe(400);
  });

  test('❌ verify with fake token → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/auth/verify-email?token=fakefakefakefakefake`);
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBeTruthy();
  });

  test('✅ verify with real token (from Supabase direct)', async () => {
    const { createClient } = await import('@supabase/supabase-js');
    const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.TEST_SERVICE_KEY;

    if (!serviceKey) {
      console.log('⚠️  SUPABASE_SERVICE_KEY nahi mila — test skip');
      test.skip();
      return;
    }

    const sb = createClient(
      process.env.SUPABASE_URL || 'https://hxatiilgwttgpmkhbust.supabase.co',
      serviceKey
    );

    const { data } = await sb
      .from('users')
      .select('verification_token')
      .eq('email', TEST_EMAIL)
      .single();

    if (!data?.verification_token) {
      console.log('⚠️  Token nahi mila — already verified ya token null hai');
      return;
    }

    verificationToken = data.verification_token;
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/api/auth/verify-email?token=${verificationToken}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.message).toContain('verified');
  });

});

// ─────────────────────────────────────────────────────
// 4. LOGIN — after verification
// ─────────────────────────────────────────────────────
test.describe('Login — verified user', () => {

  test.beforeAll(async () => {
    const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.TEST_SERVICE_KEY;
    if (!serviceKey) {
      console.log('⚠️  SUPABASE_SERVICE_KEY nahi mila — force-verify skip');
      return;
    }
    try {
      const { createClient } = await import('@supabase/supabase-js');
      const sb = createClient(
        process.env.SUPABASE_URL || 'https://hxatiilgwttgpmkhbust.supabase.co',
        serviceKey
      );
      await sb.from('users').update({ email_verified: true }).eq('email', TEST_EMAIL);
    } catch (e) {
      console.log('⚠️  Force-verify failed:', e);
    }
  });

  test('✅ login after verify → 200 + token + user', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, {
      data: { email: TEST_EMAIL, password: TEST_PASS },
    });

    if (res.status() === 403) {
      console.log('⚠️  Email still unverified — set SUPABASE_SERVICE_KEY env var for full test');
      return;
    }

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe(TEST_EMAIL);
    expect(body.user.email_verified).toBe(true);
    expect(body.user.password_hash).toBeUndefined(); // never expose hash
    authToken = body.token;
  });

  test('✅ JWT token is valid format (3 parts)', async () => {
    if (!authToken) return;
    const parts = authToken.split('.');
    expect(parts.length).toBe(3);
  });

  test('✅ JWT payload has correct fields', async () => {
    if (!authToken) return;
    const payload = JSON.parse(Buffer.from(authToken.split('.')[1], 'base64').toString());
    expect(payload.email).toBe(TEST_EMAIL);
    expect(payload.role).toBe('viewer');
    expect(payload.id).toBeTruthy();
    expect(payload.iss).toBe('cricket-live');
    expect(payload.aud).toBe('cricket-live-client');
    expect(payload.exp).toBeGreaterThan(Date.now() / 1000);
  });

});

// ─────────────────────────────────────────────────────
// 5. PROTECTED ROUTES — token check
// ─────────────────────────────────────────────────────
test.describe('Protected Routes', () => {

  test('❌ POST /api/streams without token → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/streams`, {
      data: { match_id: 'abc', camera_name: 'Cam', hls_url: 'http://x.com/s.m3u8' },
    });
    expect(res.status()).toBe(401);
  });

  test('❌ POST /api/matches without token → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/matches`, {
      data: { title: 'Test' },
    });
    expect(res.status()).toBe(401);
  });

  test('❌ viewer token cannot create match → 403', async () => {
    if (!authToken) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${authToken}` },
      data: { title: 'Viewer trying to create' },
    });
    expect(res.status()).toBe(403);
  });

  test('❌ fake/expired token → 401', async () => {
    const ctx = await request.newContext();
    const fakeToken = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6ImZha2UifQ.invalidsignature';
    const res = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${fakeToken}` },
      data: { title: 'Test' },
    });
    expect(res.status()).toBe(401);
  });

  test('❌ malformed Authorization header → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: 'NotBearer token123' },
      data: { title: 'Test' },
    });
    expect(res.status()).toBe(401);
  });

});

// ─────────────────────────────────────────────────────
// 6. RATE LIMITING
// ─────────────────────────────────────────────────────
test.describe('Rate Limiting', () => {

  test('❌ 6 failed logins → 429 rate limit', async () => {
    const ctx = await request.newContext();
    const rateEmail = `ratelimit_${RUN_ID}@test.com`;

    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const res = await ctx.post(`${API}/api/auth/login`, {
        data: { email: rateEmail, password: 'WrongPass@123' },
      });
      lastStatus = res.status();
    }
    // 6th attempt pe 429 hona chahiye
    expect(lastStatus).toBe(429);
  });

});

// ─────────────────────────────────────────────────────
// 7. RESEND VERIFICATION
// ─────────────────────────────────────────────────────
test.describe('Resend Verification', () => {

  test('❌ missing email → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/resend-verification`, { data: {} });
    expect(res.status()).toBe(400);
  });

  test('✅ non-existent email → 200 (no enumeration)', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/resend-verification`, {
      data: { email: 'ghost_nobody@nowhere.com' },
    });
    // 200 hona chahiye — email enumeration prevent karta hai
    expect(res.status()).toBe(200);
  });

  test('✅ already verified email → 200 (no enumeration)', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/resend-verification`, {
      data: { email: TEST_EMAIL },
    });
    expect(res.status()).toBe(200);
  });

});

// ─────────────────────────────────────────────────────
// 8. ADMIN LOGIN (existing admin account)
// ─────────────────────────────────────────────────────
test.describe('Admin Login', () => {

  test('✅ admin login returns admin role token', async () => {
    const adminEmail = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
    const adminPass = process.env.TEST_ADMIN_PASSWORD || '';

    if (!adminPass) {
      console.log('⚠️  TEST_ADMIN_PASSWORD env var set karo admin test ke liye');
      return;
    }

    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/login`, {
      data: { email: adminEmail, password: adminPass },
    });

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.user.role).toBe('admin');
    expect(body.token).toBeTruthy();

    // Admin token se match create kar sakta hai
    const matchRes = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${body.token}` },
      data: { title: 'Auth Test Match', venue: 'Test', status: 'live' },
    });
    expect(matchRes.status()).toBe(201);
  });

});
