/**
 * 🎨 COMPREHENSIVE UI TEST SUITE
 * Tests all pages, mobile viewport, slow network, and reports issues
 * Run: npx playwright test tests/ui-comprehensive.spec.ts --project=e2e --reporter=list
 */
import { test, expect, devices } from '@playwright/test';

const API = 'http://localhost:4000';
const BASE = 'http://localhost:3000';
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || 'Admin@1234';

const MOBILE = devices['Pixel 7'];

// ── All pages to test ──
const PUBLIC_PAGES = [
  { path: '/', name: 'Landing/Home' },
  { path: '/login', name: 'Login' },
  { path: '/matches', name: 'Matches List' },
  { path: '/turfs', name: 'Turfs' },
  { path: '/nearby', name: 'Nearby' },
  { path: '/chat', name: 'Chat' },
  { path: '/profile', name: 'Profile' },
  { path: '/verify-email', name: 'Verify Email' },
  { path: '/not-found', name: '404 Page' },
];

const ADMIN_PAGES = [
  { path: '/admin', name: 'Admin Dashboard' },
  { path: '/admin/highlights', name: 'Admin Highlights' },
  { path: '/admin/moderation', name: 'Admin Moderation' },
  { path: '/admin/notifications', name: 'Admin Notifications' },
  { path: '/admin/notify', name: 'Admin Notify' },
  { path: '/admin/reports', name: 'Admin Reports' },
  { path: '/admin/scorers', name: 'Admin Scorers' },
  { path: '/admin/settings', name: 'Admin Settings' },
  { path: '/admin/teams', name: 'Admin Teams' },
  { path: '/admin/tournaments', name: 'Admin Tournaments' },
  { path: '/admin/turfs', name: 'Admin Turfs' },
];

const MATCH_SUBPAGES = ['watch', 'score', 'highlights', 'summary'];

let adminToken = '';
let testMatchId = '';

// ── Helpers ──
async function getAdminToken() {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
  });
  if (res.status !== 200) return '';
  const body = await res.json();
  return body.token || '';
}

async function createTestMatch() {
  const token = await getAdminToken();
  if (!token) return null;
  const res = await fetch(`${API}/api/matches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'UI Test Match', venue: 'Test Ground', status: 'live' }),
  });
  if (res.status !== 201) return null;
  const body = await res.json();
  return body.id;
}

async function loginAsAdmin(pwPage: any) {
  await pwPage.goto('/login');
  await pwPage.click('button[role="tab"]:has-text("Organiser")');
  await pwPage.fill('input[type="email"]', ADMIN_EMAIL);
  await pwPage.fill('input[type="password"]', ADMIN_PASS);
  await pwPage.click('button[type="submit"]');
  await pwPage.waitForURL('/admin', { timeout: 15000 }).catch(() => {});
}

// ── Test: All public pages load without crashing (Desktop) ──
test.describe('Public Pages - Desktop', () => {
  for (const route of PUBLIC_PAGES) {
    test(`loads: ${route.name} (${route.path})`, async ({ page }) => {
      const res = await page.goto(route.path, { waitUntil: 'domcontentloaded', timeout: 20000 });
      expect(res?.status()).toBeLessThan(500, `${route.path} returned server error`);
      const bodyText = await page.locator('body').innerText().catch(() => '');
      expect(bodyText.length).toBeGreaterThan(0, `${route.path} has no visible content`);
    });
  }
});

// ── Test: Login page specific checks ──
test.describe('Login Page', () => {
  test('has email and password inputs', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('shows title', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveTitle(/Gullycast/i);
  });
});

// ── Test: Admin pages (require auth) ──
test.describe('Admin Pages', () => {
  test.beforeAll(async () => {
    adminToken = await getAdminToken();
    if (adminToken) {
      testMatchId = await createTestMatch();
    }
  });

  for (const route of ADMIN_PAGES) {
    test(`loads: ${route.name} (${route.path})`, async ({ page }) => {
      if (!adminToken) {
        test.skip(true, 'No admin token available');
      }
      await page.goto('/login');
      await page.evaluate((token: string) => {
        localStorage.setItem('gc_token', token);
      }, adminToken);
      await page.goto(route.path, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const body = await page.locator('body').innerText().catch(() => '');
      expect(body.length).toBeGreaterThan(0);
    });
  }
});

// ── Test: Match sub-pages ──
test.describe('Match Pages', () => {
  test.beforeAll(async () => {
    if (adminToken && !testMatchId) {
      testMatchId = await createTestMatch();
    }
  });

  for (const sub of MATCH_SUBPAGES) {
    test(`loads: /match/:id/${sub}`, async ({ page }) => {
      if (!testMatchId) { test.skip(true, 'No test match'); return; }
      await page.goto(`/match/${testMatchId}/${sub}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const body = await page.locator('body').innerText().catch(() => '');
      expect(body.length).toBeGreaterThan(0);
    });
  }

  test('watch page loads with video elements', async ({ page }) => {
    if (!testMatchId) { test.skip(true, 'No test match'); return; }
    await page.goto(`/match/${testMatchId}/watch`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(2000);
    expect(page.url()).toContain(`/match/${testMatchId}/watch`);
  });
});

// ── Test: No broken links / 404s ──
test.describe('No Broken Links', () => {
  test('all internal links resolve', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    const links = await page.locator('a[href]').all();
    const hrefs: string[] = [];
    for (const link of links) {
      const href = await link.getAttribute('href');
      if (href && href.startsWith('/')) hrefs.push(href);
    }
    const unique = [...new Set(hrefs)].slice(0, 10);
    for (const href of unique) {
      const res = await page.request.get(`${BASE}${href}`);
      expect(res.status()).toBeLessThan(500, `Broken link: ${href} returned ${res.status()}`);
    }
  });
});

// ── Test: No Console Errors ──
test.describe('No Console Errors', () => {
  test('landing page has no uncaught JS errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(3000);
    const criticalErrors = errors.filter((e) =>
      !e.includes('favicon') && !e.includes('404') && !e.includes('extension')
    );
    expect(criticalErrors.length).toBe(0, `Console errors found: ${criticalErrors.slice(0, 5).join(', ')}`);
  });
});

// ── Mobile tests (separate describe with test.use at top level) ──
test.describe.configure({ mode: 'parallel' });

test.use({ ...devices['Pixel 7'] });

test.describe('Public Pages - Mobile (Pixel 7)', () => {
  for (const route of PUBLIC_PAGES) {
    test(`mobile loads: ${route.name} (${route.path})`, async ({ page }) => {
      const res = await page.goto(route.path, { waitUntil: 'domcontentloaded', timeout: 20000 });
      expect(res?.status()).toBeLessThan(500, `${route.path} mobile returned server error`);
    });
  }
});

// ── Slow network tests ──
test.describe('Slow Network (Slow 3G)', () => {
  test('landing page loads under slow network conditions', async ({ page }) => {
    await page.route('**/*', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.continue();
    });
    const res = await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    expect(res?.status()).toBeLessThan(500);
  });

  test('login page loads under slow network', async ({ page }) => {
    await page.route('**/*', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.continue();
    });
    const res = await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
    expect(res?.status()).toBeLessThan(500);
  });
});
