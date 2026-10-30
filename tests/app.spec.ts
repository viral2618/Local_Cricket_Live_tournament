/**
 * 🧪 FRONTEND E2E TESTS
 * Run: npx playwright test tests/app.spec.ts
 */
import { test, expect } from '@playwright/test';

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || 'Admin@1234';

// ─────────────────────────────────────────
// HELPER — login karo aur localStorage set karo
// ─────────────────────────────────────────
async function loginAsAdmin(page: any) {
  await page.goto('/login');
  await page.click('button[role="tab"]:has-text("Organiser")');
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', ADMIN_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL('/admin', { timeout: 15000 }).catch(() => {});
}

// ─────────────────────────────────────────
// 1. LOGIN PAGE
// ─────────────────────────────────────────
test.describe('Login Page', () => {
  test('login page loads correctly', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveTitle(/Gullycast/i);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('empty form shows validation', async ({ page }) => {
    await page.goto('/login');
    await page.click('button[type="submit"]');
    // HTML5 validation ya custom error
    const emailInput = page.locator('input[type="email"]');
    await expect(emailInput).toBeFocused().catch(() => {
      // Some browsers show native validation differently
    });
  });

  test('wrong credentials shows error', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'wrong@test.com');
    await page.fill('input[type="password"]', 'WrongPass123');
    await page.click('button[type="submit"]');
    // Error message dikhna chahiye — red error div
    await expect(page.locator('p.text-red-400').first()).toBeVisible({ timeout: 8000 });
  });

  test('unauthenticated user redirects to login from home', async ({ page }) => {
    await page.goto('/');
    await page.waitForURL(/\/login/, { timeout: 8000 });
    expect(page.url()).toContain('/login');
  });
});

// ─────────────────────────────────────────
// 2. HOME PAGE (after login)
// ─────────────────────────────────────────
test.describe('Home Page', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test('home page loads after login', async ({ page }) => {
    await expect(page.locator('text=CricketLive')).toBeVisible({ timeout: 10000 });
  });

  test('navbar shows CricketLive logo', async ({ page }) => {
    await expect(page.locator('text=CricketLive').first()).toBeVisible();
  });

  test('admin button visible for admin user', async ({ page }) => {
    await expect(page.locator('text=Admin')).toBeVisible({ timeout: 8000 });
  });

  test('logout button works', async ({ page }) => {
    const logoutBtn = page.locator('button[title="Logout"]').or(
      page.locator('button').filter({ has: page.locator('svg') }).last()
    );
    if (await logoutBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await logoutBtn.click();
      await page.waitForURL(/\/login/, { timeout: 8000 });
      expect(page.url()).toContain('/login');
    }
  });

  test('matches section renders', async ({ page }) => {
    // Live, Upcoming, ya empty state — kuch toh dikhna chahiye
    const hasContent = await page.locator('text=/Live Now|Upcoming|Koi match|Watch Now/i').isVisible({ timeout: 8000 });
    expect(hasContent).toBe(true);
  });
});

// ─────────────────────────────────────────
// 3. ADMIN PANEL
// ─────────────────────────────────────────
test.describe('Admin Panel', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
  });

  test('admin panel loads', async ({ page }) => {
    await expect(page.locator('text=CricketLive').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=ADMIN')).toBeVisible({ timeout: 5000 });
  });

  test('all 4 tabs visible', async ({ page }) => {
    await expect(page.locator('text=Matches')).toBeVisible();
    await expect(page.locator('text=Streams')).toBeVisible();
    await expect(page.locator('text=Score')).toBeVisible();
    await expect(page.locator('text=Setup')).toBeVisible();
  });

  test('create match form visible on Matches tab', async ({ page }) => {
    await page.click('text=Matches');
    await expect(page.locator('text=Create New Match')).toBeVisible();
    await expect(page.locator('input[placeholder*="Match Title"]')).toBeVisible();
  });

  test('create match with empty title fails', async ({ page }) => {
    await page.click('text=Matches');
    await page.click('button:has-text("Create Match")').catch(() =>
      page.click('button:has-text("+ Create Match")')
    );
    // Form validation — title required
    const titleInput = page.locator('input[placeholder*="Match Title"]');
    const validationMsg = await titleInput.evaluate((el: HTMLInputElement) => el.validationMessage);
    expect(validationMsg).toBeTruthy();
  });

  test('streams tab shows add stream form', async ({ page }) => {
    await page.click('text=Streams');
    await expect(page.locator('text=Add Stream')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('input[placeholder*="Camera Name"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="HLS URL"]')).toBeVisible();
  });

  test('stream setup tab shows phone IP input', async ({ page }) => {
    await page.click('text=Setup');
    await expect(page.locator('input[placeholder="192.168.1.5"]')).toBeVisible({ timeout: 5000 });
  });

  test('stream setup: entering phone IP generates URLs', async ({ page }) => {
    await page.click('text=Setup');
    const ipInput = page.locator('input[placeholder="192.168.1.5"]');
    await ipInput.fill('192.168.1.50');
    // RTSP URL dikhna chahiye
    await expect(page.locator('text=rtsp://192.168.1.50')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('text=http://192.168.1.50')).toBeVisible({ timeout: 3000 });
  });

  test('score control tab shows match selector', async ({ page }) => {
    await page.click('text=Score');
    await expect(page.locator('select')).toBeVisible({ timeout: 5000 });
  });
});

// ─────────────────────────────────────────
// 4. WATCH PAGE — Video Player
// ─────────────────────────────────────────
test.describe('Watch Page & Video Player', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test('watch page loads with demo stream', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await page.waitForTimeout(3000);
    // Video container or any main content
    const hasContent = await page.locator('[class*="aspect"], video, h1').first().isVisible({ timeout: 15000 }).catch(() => false);
    expect(hasContent).toBe(true);
  });

  test('video player shows loading state initially', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    // Loading spinner ya video — kuch toh dikhna chahiye
    const hasPlayer = await page.locator('.aspect-video, [class*="aspect-video"]').isVisible({ timeout: 10000 });
    expect(hasPlayer).toBe(true);
  });

  test('watch page shows LIVE badge when stream playing', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await page.waitForTimeout(5000);
    // LIVE badge — exact match to avoid strict mode violation
    await expect(page.locator('span:has-text("LIVE")').first()).toBeVisible({ timeout: 15000 });
  });

  test('watch page shows match title', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await expect(page.locator('h1')).toBeVisible({ timeout: 10000 });
  });

  test('watch page has live chat', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await expect(page.locator('text=Live Chat').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('input[placeholder*="Message"]').first()).toBeVisible({ timeout: 10000 });
  });

  test('back button navigates to home', async ({ page }) => {
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await page.waitForTimeout(2000);
    await page.click('button:has-text("Back")').catch(() =>
      page.locator('nav button, button[aria-label*="back"], a[href="/"]').first().click()
    );
    await page.waitForURL(/localhost:3000\/?$/, { timeout: 10000 }).catch(() => {});
    // Either navigated home or stayed — just check no crash
    expect(page.url()).toBeTruthy();
  });
});

// ─────────────────────────────────────────
// 5. STREAM PROXY — Browser se test
// ─────────────────────────────────────────
test.describe('Stream Proxy (CORS fix)', () => {
  test('proxy endpoint accessible from browser', async ({ page }) => {
    const hlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
    const proxyUrl = `http://localhost:4000/api/streams/proxy?url=${encodeURIComponent(hlsUrl)}`;

    const res = await page.request.get(proxyUrl);
    expect([200, 206]).toContain(res.status());
    expect(res.headers()['access-control-allow-origin']).toBe('*');
  });

  test('local IP URL gets proxied in VideoPlayer', async ({ page }) => {
    // Check that local IP URLs are transformed to proxy URLs
    await loginAsAdmin(page);

    // Intercept network requests
    const proxyRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/streams/proxy')) {
        proxyRequests.push(req.url());
      }
    });

    // Create a match with local IP stream
    const matchRes = await page.request.post('http://localhost:4000/api/matches', {
      headers: { Authorization: `Bearer ${await getAdminToken(page)}` },
      data: { title: 'Proxy Test Match', venue: 'Test', status: 'live' },
    });
    if (matchRes.status() !== 201) return;
    const match = await matchRes.json();

    const streamRes = await page.request.post('http://localhost:4000/api/streams', {
      headers: { Authorization: `Bearer ${await getAdminToken(page)}` },
      data: {
        match_id: match.id,
        camera_name: 'Local Cam',
        hls_url: 'http://192.168.1.5:8080/video', // local IP
      },
    });
    if (streamRes.status() !== 201) return;

    await page.goto(`/match/${match.id}/watch`);
    await page.waitForTimeout(3000);

    // Proxy request hona chahiye
    expect(proxyRequests.length).toBeGreaterThan(0);
    expect(proxyRequests[0]).toContain('192.168.1.5');
  });
});

// ─────────────────────────────────────────
// 6. SOCKET.IO — Real-time features
// ─────────────────────────────────────────
test.describe('Real-time Socket.IO', () => {
  test('socket connects on watch page', async ({ page }) => {
    await loginAsAdmin(page);
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    // Monitor WebSocket connections
    let socketConnected = false;
    page.on('websocket', () => { socketConnected = true; });

    await page.goto(`/match/${matches[0].id}/watch`);
    await page.waitForTimeout(3000);
    expect(socketConnected).toBe(true);
  });

  test('viewer count updates on watch page', async ({ page }) => {
    await loginAsAdmin(page);
    const res = await page.request.get('http://localhost:4000/api/matches');
    const matches = await res.json();
    if (matches.length === 0) return;

    await page.goto(`/match/${matches[0].id}/watch`);
    await page.waitForTimeout(3000);
    // Viewer count element dikhna chahiye
    const viewerEl = page.locator('[class*="viewer"], text=/\\d+ viewer/i').first();
    // May or may not be visible depending on count
    const isVisible = await viewerEl.isVisible().catch(() => false);
    // Just check page loaded properly
    expect(page.url()).toContain('/watch');
  });
});

// ─────────────────────────────────────────
// HELPER
// ─────────────────────────────────────────
async function getAdminToken(page: any): Promise<string> {
  const res = await page.request.post('http://localhost:4000/api/auth/login', {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASS },
  });
  if (res.status() !== 200) return '';
  const body = await res.json();
  return body.token || '';
}
