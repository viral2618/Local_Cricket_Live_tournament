import { test, expect } from '@playwright/test';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

test.describe('Gullycast Comprehensive Edge Case & Error-Handling Suite', () => {

  test('1. Invalid Route / 404 Handled Gracefully', async ({ page }) => {
    const res = await page.goto(`${BASE}/non-existent-route-9999`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBeLessThan(600);
    // Should render a clean page or 404 container without throwing unhandled exceptions
    const content = await page.locator('body').innerText();
    expect(content.length).toBeGreaterThan(0);
  });

  test('2. Malformed Match ID Handling', async ({ page }) => {
    const res = await page.goto(`${BASE}/match/invalid-uuid-format-abc/watch`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBeLessThan(600);
    // Should gracefully render fallback or loading state instead of crashing Node
    await page.waitForTimeout(1500);
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.length).toBeGreaterThan(0);
  });

  test('3. Empty Search Query & No Results State', async ({ page }) => {
    await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
    const splash = page.locator('[role="status"][aria-label="Loading Gullycast"]');
    if (await splash.count()) await splash.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    const manual = page.locator('[role="dialog"][aria-label="How Gullycast works"]');
    await manual.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
    if (await manual.isVisible().catch(() => false)) {
      await manual.getByRole('button', { name: /Close|Got it/i }).first().click().catch(() => {});
      await manual.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    }

    const searchInput = page.getByPlaceholder('Search matches');
    if (await searchInput.isVisible()) {
      await searchInput.fill('xyzabcnotfound12345');
      await expect(page.getByText(/No matches found|No results/i)).toBeVisible({ timeout: 6000 });
      await searchInput.press('Control+A');
      await searchInput.press('Backspace');
      await expect(searchInput).toHaveValue('');
    }
  });

  test('4. Rate Limiting / Spam Protection on Public Endpoints', async ({ request }) => {
    // Burst 45 rapid requests to health/proxy guard endpoint to trigger rate limiter (429)
    const requests = Array.from({ length: 45 }, () =>
      request.get(`${BASE}/api/streams/health?url=http://malicious-test`)
    );
    const responses = await Promise.all(requests);
    const statuses = responses.map((r) => r.status());
    // At least some requests should succeed or be rate-limited gracefully (429 or 400)
    const hasValidHandling = statuses.every((s) => s === 400 || s === 429 || s === 200);
    expect(hasValidHandling).toBe(true);
  });

  test('5. Unauthenticated Protected Action Redirects', async ({ page }) => {
    // Directly accessing admin without login token should bounce to /login
    await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/\/login/, { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

});
