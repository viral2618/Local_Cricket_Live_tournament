/**
 * 🖥️ ADMIN PANEL + CLIENT SIDE E2E TESTS
 *
 * Run: npx playwright test tests/admin.spec.ts --project=e2e --reporter=list
 */

import { test, expect, Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS  = process.env.TEST_ADMIN_PASSWORD || '';
const BASE = 'http://localhost:3000';
const API  = 'http://localhost:4000';

async function adminLogin(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState('networkidle');
  await page.click('button:has-text("Admin")');
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', ADMIN_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/admin`, { timeout: 15000 });
}

// ─────────────────────────────────────────
// 1. LOGIN PAGE UI
// ─────────────────────────────────────────
test.describe('Login Page UI', () => {

  test('login page loads with User + Admin tabs', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await expect(page.locator('button:has-text("User")')).toBeVisible();
    await expect(page.locator('button:has-text("Admin")')).toBeVisible();
  });

  test('User tab — green theme on submit button', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.click('button:has-text("User")');
    await expect(page.locator('button[type="submit"]')).toHaveClass(/green/);
  });

  test('Admin tab — yellow theme + restricted warning', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.click('button:has-text("Admin")');
    // warning div — viewport size badhao taaki left panel na chhupaaye
    await expect(page.locator('text=admin credentials only')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('button[type="submit"]')).toHaveClass(/yellow/);
  });

  test('Sign Up tab switch works', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    // pehle User tab pe rehna chahiye, phir Sign Up click
    await page.click('button:has-text("User")');
    await page.click('button:has-text("Sign Up")');
    // h1 text: "Create account 🚀"
    await expect(page.locator('h1')).toContainText('Create account', { timeout: 5000 });
  });

  test('password strength meter — weak password', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.click('button:has-text("User")');
    await page.click('button:has-text("Sign Up")');
    await page.fill('input[type="password"]', 'weak');
    // p.text-xs ke andar text node: "Too weak" (strengthCount===0)
    await expect(page.locator('p.text-xs').getByText('Too weak')).toBeVisible({ timeout: 3000 });
  });

  test('password strength meter — strong password', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.click('button:has-text("User")');
    await page.click('button:has-text("Sign Up")');
    await page.fill('input[type="password"]', 'StrongPass1');
    // strengthCount===3 → span text: "Strong password ✓"
    await expect(page.locator('p.text-xs').getByText(/Strong password/)).toBeVisible({ timeout: 3000 });
  });

  test('wrong admin credentials shows error message', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await page.click('button:has-text("Admin")');
    await page.fill('input[type="email"]', 'wrong@test.com');
    await page.fill('input[type="password"]', 'WrongPass@123');
    await page.click('button[type="submit"]');
    // p.text-red-400.text-sm inside error div
    await expect(page.locator('p.text-red-400.text-sm')).toBeVisible({ timeout: 8000 });
  });

  test('unauthenticated user → redirects to /login', async ({ page }) => {
    await page.goto(`${BASE}/admin`);
    await page.waitForURL(/\/login/, { timeout: 8000 });
    expect(page.url()).toContain('/login');
  });

});

// ─────────────────────────────────────────
// 2. ADMIN DASHBOARD
// ─────────────────────────────────────────
test.describe('Admin Dashboard', () => {

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
  });

  test('admin login redirects to /admin', async ({ page }) => {
    expect(page.url()).toContain('/admin');
  });

  test('dashboard heading visible', async ({ page }) => {
    await expect(page.locator('text=Admin Dashboard')).toBeVisible();
  });

  test('admin email shown in navbar', async ({ page }) => {
    await expect(page.locator(`text=${ADMIN_EMAIL}`)).toBeVisible();
  });

  test('all 4 tabs visible', async ({ page }) => {
    await expect(page.locator('button:has-text("Matches")')).toBeVisible();
    await expect(page.locator('button:has-text("Streams")')).toBeVisible();
    await expect(page.locator('button:has-text("Score Control")')).toBeVisible();
    await expect(page.locator('button:has-text("Stream Setup")')).toBeVisible();
  });

  test('back button goes to home', async ({ page }) => {
    await page.locator('nav button').first().click();
    await page.waitForURL(`${BASE}/`, { timeout: 8000 });
    expect(page.url()).toBe(`${BASE}/`);
  });

});

// ─────────────────────────────────────────
// 3. MATCHES TAB
// ─────────────────────────────────────────
test.describe('Admin — Matches Tab', () => {

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
    await page.click('button:has-text("Matches")');
  });

  test('create match form visible', async ({ page }) => {
    await expect(page.locator('text=Create New Match')).toBeVisible();
    await expect(page.locator('input[placeholder*="Match Title"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="Venue"]')).toBeVisible();
  });

  test('empty title → HTML5 validation fires', async ({ page }) => {
    await page.click('button:has-text("+ Create Match")');
    const msg = await page.locator('input[placeholder*="Match Title"]')
      .evaluate((el: HTMLInputElement) => el.validationMessage);
    expect(msg.length).toBeGreaterThan(0);
  });

  test('create match → success toast + title in list', async ({ page }) => {
    const title = `E2E Match ${Date.now()}`;
    await page.fill('input[placeholder*="Match Title"]', title);
    await page.fill('input[placeholder*="Venue"]', 'E2E Stadium');
    await page.click('button:has-text("+ Create Match")');
    // exact text from admin page: '✅ Match created!'
    await expect(page.locator('text=\u2705 Match created!')).toBeVisible({ timeout: 8000 });
    await expect(page.locator(`text=${title}`).first()).toBeVisible({ timeout: 8000 });
  });

  test('match status dot visible in list', async ({ page }) => {
    await expect(
      page.locator('span.rounded-full.bg-red-500, span.rounded-full.bg-yellow-500, span.rounded-full.bg-zinc-500').first()
    ).toBeVisible({ timeout: 5000 });
  });

  test('+ Add Stream button switches to streams tab', async ({ page }) => {
    const addBtn = page.locator('button:has-text("+ Add Stream")').first();
    if (await addBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await addBtn.click();
      await expect(page.locator('text=Add Stream to Match')).toBeVisible({ timeout: 5000 });
    }
  });

});

// ─────────────────────────────────────────
// 4. STREAMS TAB
// ─────────────────────────────────────────
test.describe('Admin — Streams Tab', () => {

  let testMatchId = '';

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length > 0) testMatchId = matches[0].id;
    await page.click('button:has-text("Streams")');
  });

  test('streams tab shows Add Stream form', async ({ page }) => {
    await expect(page.locator('text=Add Stream to Match')).toBeVisible();
    await expect(page.locator('input[placeholder*="Camera Name"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="HLS URL"]')).toBeVisible();
  });

  test('add stream → success + appears in list', async ({ page }) => {
    if (!testMatchId) return;
    await page.selectOption('select', testMatchId);
    await page.fill('input[placeholder*="Camera Name"]', 'E2E Test Camera');
    await page.fill('input[placeholder*="HLS URL"]', 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
    await page.click('button:has-text("+ Add Stream")');
    await expect(page.locator('div.text-green-400').filter({ hasText: /Stream added/i })).toBeVisible({ timeout: 8000 });
    await expect(page.locator('text=E2E Test Camera').first()).toBeVisible({ timeout: 8000 });
  });

  test('stream shows active green dot', async ({ page }) => {
    const dot = page.locator('span.bg-green-500.animate-pulse').first();
    if (await dot.isVisible({ timeout: 3000 }).catch(() => false)) {
      await expect(dot).toBeVisible();
    }
  });

  test('deactivate → activate button appears', async ({ page }) => {
    const btn = page.locator('button:has-text("Deactivate")').first();
    if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await btn.click();
      await expect(page.locator('button:has-text("Activate")').first()).toBeVisible({ timeout: 5000 });
    }
  });

  test('delete stream → removed from list', async ({ page }) => {
    const deleteBtn = page.locator('button:has-text("Delete")').first();
    if (await deleteBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      const name = await page.locator('.text-white.font-medium.text-sm').first().textContent();
      page.on('dialog', (d) => d.accept());
      await deleteBtn.click();
      await page.waitForTimeout(1500);
      if (name) await expect(page.locator(`text=${name}`)).not.toBeVisible({ timeout: 5000 });
    }
  });

});

// ─────────────────────────────────────────
// 5. STREAM SETUP TAB
// ─────────────────────────────────────────
test.describe('Admin — Stream Setup Tab', () => {

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
    await page.click('button:has-text("Stream Setup")');
    await page.waitForLoadState('networkidle');
  });

  test('setup tab loads all steps', async ({ page }) => {
    await expect(page.locator('text=IP Webcam App Install')).toBeVisible();
    await expect(page.locator('text=Phone ka IP')).toBeVisible();
    await expect(page.locator('text=MediaMTX Download').first()).toBeVisible();
    await expect(page.locator('text=Cloudflare Tunnel').first()).toBeVisible();
  });

  test('phone IP input generates RTSP + MJPEG URLs', async ({ page }) => {
    await page.locator('input[placeholder="192.168.1.5"]').fill('192.168.1.55');
    await expect(page.locator('text=rtsp://192.168.1.55')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('text=http://192.168.1.55')).toBeVisible({ timeout: 3000 });
  });

  test('cloudflare URL generates final HLS URLs', async ({ page }) => {
    await page.locator('input[placeholder*="trycloudflare"]').fill('https://my-tunnel.trycloudflare.com');
    await expect(page.locator('text=my-tunnel.trycloudflare.com/cam1/index.m3u8')).toBeVisible({ timeout: 3000 });
  });

  test('camera count 3 → 3 URLs shown', async ({ page }) => {
    await page.locator('select').last().selectOption('3');
    await expect(page.locator('text=Camera 1')).toBeVisible();
    await expect(page.locator('text=Camera 2')).toBeVisible();
    await expect(page.locator('text=Camera 3')).toBeVisible();
  });

  test('copy button copies HLS URL', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const copyBtn = page.locator('button:has-text("Copy")').first();
    if (await copyBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await copyBtn.click();
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      expect(clip).toContain('index.m3u8');
    }
  });

});

// ─────────────────────────────────────────
// 6. SCORE CONTROL TAB
// ─────────────────────────────────────────
test.describe('Admin — Score Control Tab', () => {

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
    await page.click('button:has-text("Score Control")');
  });

  test('score tab shows match selector label', async ({ page }) => {
    await expect(page.locator('label:has-text("Match Select Karo")')).toBeVisible();
    await expect(page.locator('select')).toBeVisible();
  });

  test('selecting match shows score control panel', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.selectOption('select', matches[0].id);
    await expect(page.locator('text=/Score|Batting|Runs|Wickets/i').first()).toBeVisible({ timeout: 5000 });
  });

});

// ─────────────────────────────────────────
// 7. WATCH PAGE — USER SIDE
// ─────────────────────────────────────────
test.describe('Watch Page — User Side', () => {

  test.beforeEach(async ({ page }) => {
    if (!ADMIN_PASS) { test.skip(); return; }
    await adminLogin(page);
    await page.goto(`${BASE}/`);
    await page.waitForLoadState('networkidle');
  });

  test('home page loads with CricketLive in nav', async ({ page }) => {
    await expect(page.locator('nav >> text=CricketLive')).toBeVisible();
    // h2 heading check — strict mode avoid karne ke liye .first()
    await expect(page.locator('h2').filter({ hasText: /Live Now|Upcoming/i }).first()).toBeVisible({ timeout: 5000 });
  });

  test('clicking Watch Now opens watch page', async ({ page }) => {
    const btn = page.locator('text=/Watch Now|Abhi Dekho/i').first();
    if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await btn.click();
      await page.waitForURL(/\/watch/, { timeout: 10000 });
      expect(page.url()).toContain('/watch');
    }
  });

  test('watch page has video player container', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await expect(page.locator('.aspect-video').first()).toBeVisible({ timeout: 10000 });
  });

  test('watch page shows LIVE badge', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await expect(page.locator('text=LIVE').first()).toBeVisible({ timeout: 15000 });
  });

  test('watch page shows match title in h1', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await expect(page.locator('h1')).toBeVisible({ timeout: 10000 });
    expect((await page.locator('h1').textContent())?.length).toBeGreaterThan(0);
  });

  test('watch page — live chat visible + connected', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await expect(page.locator('text=Live Chat')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Connected')).toBeVisible({ timeout: 10000 });
  });

  test('watch page — send chat message appears', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await page.waitForSelector('input[placeholder*="Message"]', { timeout: 10000 });
    const msg = `TestMsg_${Date.now()}`;
    await page.fill('input[placeholder*="Message"]', msg);
    await page.click('button[type="submit"]');
    await expect(page.locator(`text=${msg}`)).toBeVisible({ timeout: 5000 });
  });

  test('watch page — viewer count visible in nav', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await page.waitForTimeout(3000);
    // Specific span — viewer count div ke andar
    await expect(page.locator('span.text-zinc-400.text-xs.font-medium').first()).toBeVisible({ timeout: 8000 });
  });

  test('watch page — video container loads', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await page.waitForTimeout(3000);
    await expect(page.locator('.aspect-video').first()).toBeVisible({ timeout: 10000 });
  });

  test('watch page — admin sees Manage button', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await expect(page.locator('text=Manage')).toBeVisible({ timeout: 8000 });
  });

  test('watch page — back button returns to home', async ({ page }) => {
    const res = await page.request.get(`${API}/api/matches`);
    const matches = await res.json();
    if (matches.length === 0) return;
    await page.goto(`${BASE}/match/${matches[0].id}/watch`);
    await page.waitForLoadState('networkidle');
    await page.locator('nav button').first().click();
    await page.waitForURL(/localhost:3000\/?$/, { timeout: 10000 });
    expect(page.url()).toMatch(/localhost:3000\/?$/);
  });

});
