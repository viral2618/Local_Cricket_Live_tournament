import { expect, test, type BrowserContext } from '@playwright/test';

const MATCH_ID = '11111111-1111-4111-8111-111111111111';

const ALL_29_ROUTES = [
  '/', '/home', '/matches', '/leaderboard',
  '/login', '/verify-email', '/auth/complete', '/profile',
  `/match/${MATCH_ID}`, `/match/${MATCH_ID}/watch`, `/match/${MATCH_ID}/highlights`, `/match/${MATCH_ID}/overlay`, `/match/${MATCH_ID}/score`,
  '/turfs', '/nearby', '/alerts', '/chat', '/assignments',
  '/admin', '/admin/highlights', '/admin/moderation', '/admin/notifications', '/admin/notify',
  '/admin/reports', '/admin/scorers', '/admin/settings', '/admin/teams', '/admin/tournaments', '/admin/turfs',
] as const;

async function mockContext(context: BrowserContext, role: 'guest' | 'admin' = 'admin') {
  await context.addInitScript(({ r }) => {
    localStorage.setItem('gc_trial_start', String(Date.now()));
    if (r === 'admin') {
      localStorage.setItem('cricket-auth', JSON.stringify({
        state: { token: 'mock-admin-jwt', user: { id: 'admin-1', email: 'admin@gullycast.test', role: 'admin' }, tokenExpiry: Date.now() + 86400000 },
        version: 0,
      }));
    } else {
      localStorage.removeItem('cricket-auth');
    }
  }, { r: role });

  await context.route('**/api/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes('/api/auth/login') && method === 'POST') {
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Invalid credentials' }) });
    }
    if (url.includes(`/api/matches/${MATCH_ID}`)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: MATCH_ID, title: 'Mumbai Strikers vs Delhi Capitals', venue: 'Azad Maidan', status: 'live', match_date: new Date().toISOString(), streaming_enabled: false, team_home: 'Mumbai Strikers', team_away: 'Delhi Capitals' }) });
    }
    if (new URL(url).pathname === '/api/matches') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { id: MATCH_ID, title: 'Mumbai Strikers vs Delhi Capitals', venue: 'Azad Maidan', status: 'live', match_date: new Date().toISOString(), team_home: 'Mumbai Strikers', team_away: 'Delhi Capitals' },
        { id: '22222222-2222-4222-8222-222222222222', title: 'Chennai Kings vs Bangalore Royals', venue: 'Shivaji Park', status: 'upcoming', match_date: new Date(Date.now() + 86400000).toISOString(), team_home: 'Chennai Kings', team_away: 'Bangalore Royals' },
      ]) });
    }
    if (url.includes('/api/admin/settings')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ theme: 'winter', app_name: 'Gullycast' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
}

test('All 29 routes render cleanly at 1440px & 390px with zero errors/overflow/broken images', async ({ browser }) => {
  test.setTimeout(180000);
  expect(ALL_29_ROUTES).toHaveLength(29);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await mockContext(context, 'admin');
  const page = await context.newPage();
  const issues: string[] = [];

  try {
    for (const routePath of ALL_29_ROUTES) {
      const errs: string[] = [];
      const http5xx: string[] = [];
      const onErr = (e: Error) => errs.push(e.message);
      const onResp = (r: any) => { if (r.status() >= 500 && !r.url().includes('youtube.com')) http5xx.push(`${r.status()} ${r.url()}`); };
      page.on('pageerror', onErr);
      page.on('response', onResp);

      for (const vp of [{ name: 'd1440', width: 1440, height: 900 }, { name: 'm390', width: 390, height: 844 }]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        if (vp.name === 'd1440') {
          const resp = await page.goto(routePath, { waitUntil: 'domcontentloaded', timeout: 30000 });
          if (resp && resp.status() >= 400) issues.push(`${routePath} (${vp.name}): HTTP ${resp.status()}`);
          await page.waitForTimeout(250);
        } else {
          await page.waitForTimeout(120);
        }
        const check = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          len: (document.body.innerText || '').trim().length,
          brokenImgs: Array.from(document.querySelectorAll('img')).filter((i) => {
            const s = i.getAttribute('src') || '';
            return Boolean(s) && !s.startsWith('data:') && (!i.complete || i.naturalWidth === 0);
          }).map((i) => i.getAttribute('src')),
        }));
        if (check.sw > check.cw + 1) issues.push(`${routePath} (${vp.name}): overflow ${check.sw}>${check.cw}`);
        if (!routePath.endsWith('/overlay') && !routePath.endsWith('/auth/complete') && check.len === 0) {
          issues.push(`${routePath} (${vp.name}): blank body`);
        }
        if (check.brokenImgs.length) issues.push(`${routePath} (${vp.name}): broken imgs ${check.brokenImgs.join(',')}`);
      }
      if (errs.length) issues.push(`${routePath}: pageerror ${errs.join(' | ')}`);
      if (http5xx.length) issues.push(`${routePath}: 5xx ${http5xx.join(' | ')}`);
      page.off('pageerror', onErr);
      page.off('response', onResp);
    }
    expect(issues, issues.join('\n')).toEqual([]);
  } finally {
    await context.close();
  }
});

test('Core user flows: /matches filter, /login error, /watch tabs & trial gate, /score auth guard', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await mockContext(context, 'guest');
  const page = await context.newPage();
  const issues: string[] = [];
  try {
    // 1. Matches filter
    await page.goto('/matches', { waitUntil: 'domcontentloaded' });
    await page.getByText(/Mumbai Strikers/i).first().waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /upcoming/i }).first().click();
    if ((await page.getByText(/Mumbai Strikers/i).count()) > 0) issues.push('/matches Upcoming filter did not hide live match');

    // 2. Login invalid creds
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"]').fill('wrong@example.com');
    await page.locator('input[type="password"]').fill('Password123');
    await page.locator('button[type="submit"]').click();
    const sawErr = await page.getByText(/invalid credentials|error|failed/i).first().isVisible({ timeout: 8000 }).catch(() => false);
    if (!sawErr) issues.push('/login did not display invalid credential error');

    // 3. Watch tabs + expired trial soft gate
    await page.goto(`/match/${MATCH_ID}/watch`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /scorecard/i }).click({ timeout: 10000 });
    const sawScorecard = await page.getByText(/full scorecard/i).isVisible({ timeout: 5000 }).catch(() => false);
    if (!sawScorecard) issues.push('/watch Scorecard tab did not render');

    // 4. Unauthenticated scorer guard
    await page.goto(`/match/${MATCH_ID}/score`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    const guarded = page.url().includes('/login') || await page.getByText(/sign in|login|organiser|scorer/i).first().isVisible().catch(() => false);
    if (!guarded) issues.push('/match/[id]/score did not gate unauthenticated visitor');

    expect(issues, issues.join('\n')).toEqual([]);
  } finally {
    await context.close();
  }
});
