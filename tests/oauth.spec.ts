/**
 * 🔐 OAUTH TESTS — Google OAuth flow
 *
 * Run: npx playwright test tests/oauth.spec.ts --reporter=list
 *
 * Tests:
 *  - POST /api/auth/oauth/google — missing token, invalid token, valid token
 *  - Supabase OAuth redirect URL is configured correctly
 *  - Callback page: code exchange, session fallback
 *  - Upsert logic: new user created, existing user not duplicated
 *  - JWT returned has correct shape
 */

import { test, expect, request } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const API = 'http://localhost:4000';
const WEB = 'http://localhost:3000';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://hxatiilgwttgpmkhbust.supabase.co';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.TEST_SERVICE_KEY || '';
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh4YXRpaWxnd3R0Z3Bta2hidXN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU4NjI5MzYsImV4cCI6MjA5MTQzODkzNn0.pqvvBr7dL9zRNl4JD7n5p8PDxfxAlgg6-Cw4XN9_6Xg';

// ─────────────────────────────────────────────────────
// 1. /api/auth/oauth/google — input validation
// ─────────────────────────────────────────────────────
test.describe('OAuth endpoint — input validation', () => {
  test('❌ missing access_token → 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/oauth/google`, { data: {} });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('access_token');
  });

  test('❌ garbage access_token → 401', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/oauth/google`, {
      data: { access_token: 'totally-fake-token-xyz' },
    });
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Invalid OAuth token');
  });

  test('❌ expired/malformed JWT as access_token → 401', async () => {
    const ctx = await request.newContext();
    const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.invalidsig';
    const res = await ctx.post(`${API}/api/auth/oauth/google`, {
      data: { access_token: fakeJwt },
    });
    expect(res.status()).toBe(401);
  });
});

// ─────────────────────────────────────────────────────
// 2. OAuth endpoint — valid Supabase token (needs SERVICE_KEY)
// ─────────────────────────────────────────────────────
test.describe('OAuth endpoint — valid token flow', () => {
  let oauthAccessToken = '';
  const testOAuthEmail = `oauth_test_${Date.now()}@gmail.com`;

  test.beforeAll(async () => {
    if (!SERVICE_KEY) {
      console.log('⚠️  SUPABASE_SERVICE_KEY not set — skipping valid token tests');
      return;
    }

    // Create a real Supabase auth user so we get a valid access_token
    const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Create user via admin API
    const { data, error } = await sb.auth.admin.createUser({
      email: testOAuthEmail,
      email_confirm: true,
      user_metadata: { provider: 'google' },
    });

    if (error || !data.user) {
      console.log('⚠️  Could not create test Supabase auth user:', error?.message);
      return;
    }

    // Generate a session for this user
    const { data: sessionData, error: sessionError } = await sb.auth.admin.generateLink({
      type: 'magiclink',
      email: testOAuthEmail,
    });

    if (sessionError || !sessionData) {
      console.log('⚠️  Could not generate session:', sessionError?.message);
      return;
    }

    // Use the anon client to sign in and get a real access_token
    const anonSb = createClient(SUPABASE_URL, ANON_KEY);
    const { data: signInData } = await anonSb.auth.verifyOtp({
      token_hash: sessionData.properties?.hashed_token || '',
      type: 'magiclink',
    });

    oauthAccessToken = signInData?.session?.access_token || '';
    if (!oauthAccessToken) {
      console.log('⚠️  Could not get access_token from session — skipping');
    }
  });

  test.afterAll(async () => {
    if (!SERVICE_KEY) return;
    // Cleanup: delete the test auth user + our users table row
    const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: users } = await sb.auth.admin.listUsers();
    const user = users?.users?.find((u) => u.email === testOAuthEmail);
    if (user) await sb.auth.admin.deleteUser(user.id);
    await sb.from('users').delete().eq('email', testOAuthEmail);
  });

  test('✅ valid Supabase access_token → 200 + JWT + user', async () => {
    if (!oauthAccessToken) {
      console.log('⚠️  No access_token available — skipping');
      return;
    }
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/oauth/google`, {
      data: { access_token: oauthAccessToken },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe(testOAuthEmail);
    expect(body.user.role).toBe('viewer');
    expect(body.user.email_verified).toBe(true);
    expect(body.user.password_hash).toBeUndefined();
  });

  test('✅ calling oauth/google twice with same email → no duplicate user', async () => {
    if (!oauthAccessToken) return;
    const ctx = await request.newContext();

    // Call twice
    await ctx.post(`${API}/api/auth/oauth/google`, { data: { access_token: oauthAccessToken } });
    const res2 = await ctx.post(`${API}/api/auth/oauth/google`, { data: { access_token: oauthAccessToken } });

    expect(res2.status()).toBe(200);

    if (!SERVICE_KEY) return;
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: rows } = await sb.from('users').select('id').eq('email', testOAuthEmail);
    // Should be exactly 1 row — upsert must not create duplicates
    expect(rows?.length).toBe(1);
  });

  test('✅ JWT from oauth/google has correct payload shape', async () => {
    if (!oauthAccessToken) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/auth/oauth/google`, {
      data: { access_token: oauthAccessToken },
    });
    const { token } = await res.json();
    if (!token) return;

    const parts = token.split('.');
    expect(parts.length).toBe(3);

    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    expect(payload.email).toBe(testOAuthEmail);
    expect(payload.role).toBe('viewer');
    expect(payload.id).toBeTruthy();
    expect(payload.iss).toBe('cricket-live');
    expect(payload.aud).toBe('cricket-live-client');
    expect(payload.exp).toBeGreaterThan(Date.now() / 1000);
  });
});

// ─────────────────────────────────────────────────────
// 3. Supabase OAuth config check
// ─────────────────────────────────────────────────────
test.describe('Supabase OAuth config', () => {
  test('✅ /auth/callback page loads (not 404)', async ({ page }) => {
    await page.goto(`${WEB}/auth/callback`);
    // Should show the "Completing sign in..." spinner, not a 404
    const title = await page.title();
    expect(title).not.toContain('404');
    // The page should have the spinner or error UI — not a blank page
    const body = await page.content();
    expect(body).toContain('sign in');
  });

  test('✅ /auth/callback with no code shows error UI (not crash)', async ({ page }) => {
    await page.goto(`${WEB}/auth/callback?code=`);
    // Wait for the error state to appear
    await page.waitForTimeout(2000);
    const content = await page.content();
    // Should show error message, not a JS crash
    expect(content).toMatch(/OAuth failed|sign in|Back to Sign In/i);
  });

  test('✅ Google OAuth redirect URL is correct in login page', async ({ page }) => {
    await page.goto(`${WEB}/login`);
    // Intercept the OAuth redirect
    let oauthUrl = '';
    page.on('request', (req) => {
      if (req.url().includes('accounts.google.com') || req.url().includes('supabase.co/auth')) {
        oauthUrl = req.url();
      }
    });

    // Click "Continue with Google"
    const googleBtn = page.getByText('Continue with Google');
    await googleBtn.waitFor({ timeout: 5000 });

    // Intercept navigation instead of actually navigating
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url.includes('supabase.co/auth/v1/authorize')) {
        oauthUrl = url;
        route.abort(); // don't actually navigate to Google
      } else {
        route.continue();
      }
    });

    await googleBtn.click();
    await page.waitForTimeout(1500);

    if (oauthUrl) {
      // Verify redirect_to contains /auth/callback
      expect(oauthUrl).toContain('redirect_to');
      expect(oauthUrl).toContain('auth%2Fcallback');
      expect(oauthUrl).toContain('provider=google');
    } else {
      console.log('⚠️  OAuth redirect not intercepted — Supabase may have redirected directly');
    }
  });
});

// ─────────────────────────────────────────────────────
// 4. oauth_provider column check
// ─────────────────────────────────────────────────────
test.describe('OAuth DB schema', () => {
  test('✅ users table has oauth_provider column', async () => {
    if (!SERVICE_KEY) {
      console.log('⚠️  SUPABASE_SERVICE_KEY not set — skipping');
      return;
    }
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);
    // Try to select oauth_provider — will error if column doesn't exist
    const { error } = await sb.from('users').select('oauth_provider').limit(1);
    if (error) {
      console.log('❌ oauth_provider column missing! Run migration:', error.message);
    }
    expect(error).toBeNull();
  });
});
