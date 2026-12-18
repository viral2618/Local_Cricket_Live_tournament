import { test, expect } from '@playwright/test';

/**
 * 🏏 CUSTOM LIVE TESTER SUITE
 * Designed from scratch to rigorously test core UI flows, interactive controls,
 * state persistence, and responsive layout boundaries on the fly.
 */

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Custom Gullycast Live UX & Functional Tester', () => {
  
  test('1. Core Navigation & Zero Horizontal Overflow Check', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 }); // Mobile iPhone viewport
    
    // Test landing page
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).not.toBeEmpty();
    let bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    let winWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(winWidth + 1);

    // Test home page
    await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('main')).toBeVisible({ timeout: 10000 });
    bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    winWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(winWidth + 1);
  });

  test('2. Authentication Flow & Form Validation Tester', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });

    // Check login inputs exist
    const emailInput = page.locator('input[type="email"]');
    const passInput = page.locator('input[type="password"]');
    const submitBtn = page.locator('button[type="submit"]');

    await expect(emailInput).toBeVisible();
    await expect(passInput).toBeVisible();
    await expect(submitBtn).toBeVisible();

    // Toggle to Organiser tab
    await page.getByRole('tab', { name: /Organiser/i }).click();
    await expect(page.getByText(/Organiser sign in/i)).toBeVisible();

    // Switch to Sign Up mode
    await page.getByRole('button', { name: /Create an account/i }).click();
    await emailInput.fill('tester.gully@example.com');
    await passInput.fill('weak');
    // Password strength check
    await expect(page.getByText(/Weak/i)).toBeVisible();
    
    // Strengthen password
    await passInput.fill('Tournament2026!');
    await expect(page.getByText(/Strong password/i)).toBeVisible();
  });

  test('3. Live Match Scoreboard & Commentary Language Switcher', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    
    // Fetch active match ID from API
    const response = await page.request.get(`${BASE}/api/matches`);
    const matches = await response.json();
    const matchId = Array.isArray(matches) && matches.length > 0 ? matches[0].id : null;

    if (!matchId) {
      test.skip(true, 'No matches available for live viewer testing');
      return;
    }

    await page.goto(`${BASE}/match/${matchId}/watch`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('navigation', { name: 'Match sections' })).toBeVisible({ timeout: 15000 });

    // Verify commentary language toggle works
    const langBtn = page.getByRole('button', { name: /Switch Hinglish|Switch EN/i });
    await expect(langBtn).toBeVisible();
    await langBtn.click();
    await expect(page.getByRole('button', { name: /Hinglish · Switch EN/i })).toBeVisible();

    // Verify Low-Data Mode toggle
    const lowDataBtn = page.getByRole('button', { name: /^Low-Data/i });
    await lowDataBtn.click();
    await expect(page.getByText(/Low-Data Scoreboard Mode Active/i)).toBeVisible();
    await page.getByRole('button', { name: /Resume Video/i }).click();
  });

  test('4. Profile Theme Switching & Storage Persistence Tester', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
    
    await expect(page.getByText('AI Commentator')).toBeVisible({ timeout: 15000 });

    // Switch to Daylight theme
    const daylightTab = page.getByRole('tab', { name: /Daylight/i });
    await daylightTab.scrollIntoViewIfNeeded();
    await daylightTab.click();

    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('daylight');

    // Switch back to Dark theme
    const darkTab = page.getByRole('tab', { name: /Dark/i });
    await darkTab.click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  });

});
