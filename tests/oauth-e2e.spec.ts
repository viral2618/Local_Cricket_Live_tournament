/**
 * 🔐 OAUTH E2E — Real browser flow test
 * 
 * Run: npx playwright test tests/oauth-e2e.spec.ts --reporter=list --project=e2e
 *
 * Yeh test actual browser mein Google OAuth button click karta hai
 * aur har step pe kya ho raha hai woh log karta hai
 */

import { test, expect } from '@playwright/test';

const WEB = 'http://localhost:3000';
const API = 'http://localhost:4000';

test.describe('OAuth E2E — browser flow', () => {

  test('🔍 DIAGNOSE: Google button click se kya hota hai', async ({ page }) => {
    const logs: string[] = [];
    const networkErrors: string[] = [];
    const consoleErrors: string[] = [];

    // Capture all console logs
    page.on('console', (msg) => {
      const text = `[${msg.type()}] ${msg.text()}`;
      logs.push(text);
      if (msg.type() === 'error') consoleErrors.push(text);
    });

    // Capture all network requests
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('supabase') || url.includes('google') || url.includes('oauth') || url.includes('auth')) {
        logs.push(`→ REQUEST: ${req.method()} ${url}`);
      }
    });

    // Capture network failures
    page.on('requestfailed', (req) => {
      networkErrors.push(`✗ FAILED: ${req.url()} — ${req.failure()?.errorText}`);
    });

    // Capture responses
    page.on('response', async (res) => {
      const url = res.url();
      if (url.includes('supabase') || url.includes('oauth') || url.includes('auth')) {
        logs.push(`← RESPONSE: ${res.status()} ${url}`);
      }
    });

    await page.goto(`${WEB}/login`);
    await page.waitForLoadState('networkidle');

    // Check if Google button exists
    const googleBtn = page.getByText('Continue with Google');
    const btnExists = await googleBtn.count();
    console.log(`\n✅ Google button exists: ${btnExists > 0}`);

    if (btnExists === 0) {
      console.log('❌ Google button NOT FOUND on login page!');
      console.log('Page content snippet:', await page.content().then(c => c.slice(0, 500)));
      return;
    }

    // Intercept the Supabase authorize call before it redirects to Google
    let supabaseAuthUrl = '';
    let redirectTo = '';

    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('supabase.co/auth/v1/authorize')) {
        supabaseAuthUrl = url;
        const parsed = new URL(url);
        redirectTo = parsed.searchParams.get('redirect_to') || '';
        logs.push(`🎯 SUPABASE AUTH URL: ${url}`);
        logs.push(`🎯 redirect_to: ${redirectTo}`);
        // Abort so we don't actually go to Google
        await route.abort();
      } else {
        await route.continue();
      }
    });

    await googleBtn.click();
    await page.waitForTimeout(2000);

    // Print all captured info
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📋 NETWORK + CONSOLE LOG:');
    logs.forEach(l => console.log(l));

    if (networkErrors.length > 0) {
      console.log('\n❌ NETWORK ERRORS:');
      networkErrors.forEach(e => console.log(e));
    }

    if (consoleErrors.length > 0) {
      console.log('\n❌ CONSOLE ERRORS:');
      consoleErrors.forEach(e => console.log(e));
    }

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    if (supabaseAuthUrl) {
      console.log('\n✅ Supabase OAuth URL captured!');
      console.log(`   redirect_to = "${redirectTo}"`);

      // Check redirect_to is correct
      const isCorrect = redirectTo.includes('/auth/callback');
      console.log(`   redirect_to has /auth/callback: ${isCorrect}`);

      if (!isCorrect) {
        console.log('❌ PROBLEM: redirect_to is wrong! Should be http://localhost:3000/auth/callback');
      }
    } else {
      console.log('\n❌ Supabase OAuth URL was NEVER called!');
      console.log('   Possible reasons:');
      console.log('   1. Google provider not enabled in Supabase dashboard');
      console.log('   2. supabase.auth.signInWithOAuth() threw an error');
      console.log('   3. NEXT_PUBLIC_SUPABASE_URL or ANON_KEY is wrong');

      // Check if there's an error shown on page
      const errorText = await page.locator('text=/not configured|error|failed/i').first().textContent().catch(() => '');
      if (errorText) {
        console.log(`\n❌ ERROR ON PAGE: "${errorText}"`);
      }
    }
  });

  test('🔍 DIAGNOSE: /auth/callback with real code param', async ({ page }) => {
    const logs: string[] = [];

    page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
    page.on('request', (req) => {
      if (req.url().includes('localhost:4000') || req.url().includes('supabase')) {
        logs.push(`→ ${req.method()} ${req.url()}`);
      }
    });
    page.on('response', async (res) => {
      if (res.url().includes('localhost:4000') || res.url().includes('supabase')) {
        let body = '';
        try { body = await res.text(); } catch {}
        logs.push(`← ${res.status()} ${res.url()} ${body.slice(0, 200)}`);
      }
    });

    // Visit callback with a fake code — should show error gracefully
    await page.goto(`${WEB}/auth/callback?code=fakecode123`);
    await page.waitForTimeout(3000);

    const content = await page.content();
    const hasError = content.includes('OAuth failed') || content.includes('Back to Sign In');
    const hasSpinner = content.includes('Completing sign in');

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📋 /auth/callback?code=fakecode123 result:');
    console.log(`   Shows error UI: ${hasError}`);
    console.log(`   Still spinning: ${hasSpinner}`);
    console.log('\n📋 Network calls made:');
    logs.forEach(l => console.log(l));

    if (hasSpinner && !hasError) {
      console.log('\n❌ PROBLEM: Callback is stuck spinning — exchangeCodeForSession never resolves/rejects');
      console.log('   Check: supabase.auth.exchangeCodeForSession() might be hanging');
    }
  });

  test('🔍 DIAGNOSE: API /api/auth/oauth/google reachable from browser', async ({ page }) => {
    // Check if the API is reachable and CORS is not blocking
    const result = await page.evaluate(async (apiUrl) => {
      try {
        const res = await fetch(`${apiUrl}/api/auth/oauth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: 'test' }),
        });
        return { status: res.status, ok: res.ok, body: await res.json() };
      } catch (e: any) {
        return { error: e.message };
      }
    }, API);

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📋 API reachability from browser (CORS check):');
    console.log(JSON.stringify(result, null, 2));

    if ('error' in result) {
      console.log('\n❌ CORS ERROR or API unreachable!');
      console.log(`   Error: ${result.error}`);
      console.log('   Fix: Add http://localhost:3000 to ALLOWED_ORIGINS in api/src/index.ts');
    } else {
      console.log(`\n✅ API reachable, status: ${result.status}`);
      // 401 is expected for fake token — means CORS is fine
      if (result.status === 401) console.log('   (401 expected for fake token — CORS is OK ✅)');
    }
  });

});
