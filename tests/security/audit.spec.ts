import { expect, test } from '@playwright/test';
import { io } from 'socket.io-client';

const API_BASE = 'http://127.0.0.1:3000';
const MATCH_ID = '11111111-1111-4111-8111-111111111111';

test.describe('Security, RBAC, SSRF, XSS & Rate-Limit Audit', () => {
  test('blocks unauthenticated access to all protected admin & YouTube endpoints', async ({ request }) => {
    const protectedEndpoints: Array<{ method: 'GET' | 'POST' | 'PATCH'; url: string; body?: unknown }> = [
      { method: 'GET', url: '/api/admin/teams' },
      { method: 'GET', url: '/api/admin/tournaments' },
      { method: 'GET', url: '/api/admin/notifications' },
      { method: 'GET', url: '/api/admin/reports/stats' },
      { method: 'GET', url: '/api/admin/reports/recent' },
      { method: 'GET', url: '/api/admin/moderation/reports' },
      { method: 'POST', url: `/api/admin/moderation/users/${MATCH_ID}/ban` },
      { method: 'GET', url: '/api/admin/audit-logs' },
      { method: 'GET', url: '/api/admin/settings' },
      { method: 'GET', url: '/api/admin/scorers' },
      { method: 'GET', url: '/api/streams/mine' },
      { method: 'POST', url: '/api/streams', body: { match_id: MATCH_ID, camera_name: 'c1', hls_url: 'https://example.com/a.m3u8' } },
      { method: 'POST', url: '/api/youtube/go-live', body: { matchId: MATCH_ID, title: 'x' } },
      { method: 'GET', url: '/api/youtube/stream-status/abc123' },
      { method: 'POST', url: '/api/youtube/transition', body: { broadcastId: 'abc123', status: 'live' } },
      { method: 'PATCH', url: `/api/admin/tournaments/${MATCH_ID}`, body: { name: 'Hacked' } },
      { method: 'PATCH', url: `/api/admin/notifications/${MATCH_ID}`, body: { title: 'Hacked' } },
    ];

    const failures: string[] = [];
    for (const ep of protectedEndpoints) {
      const res =
        ep.method === 'GET'
          ? await request.get(`${API_BASE}${ep.url}`)
          : ep.method === 'POST'
            ? await request.post(`${API_BASE}${ep.url}`, { data: ep.body ?? {} })
            : await request.patch(`${API_BASE}${ep.url}`, { data: ep.body ?? {} });

      if (![401, 403].includes(res.status())) {
        failures.push(`${ep.method} ${ep.url} -> ${res.status()}`);
      }
    }
    expect(failures, `Unprotected endpoints: ${failures.join(', ')}`).toEqual([]);
  });

  test('blocks organiser privilege escalation on POST /api/auth/register', async ({ request }) => {
    const email = `sec-esc-${Date.now()}@example.com`;
    const res = await request.post(`${API_BASE}/api/auth/register`, {
      data: { email, password: 'Password123', role: 'admin', inviteCode: 'WRONG-CODE' },
    });
    expect([403, 503], `Unexpected status ${res.status()} on uninvited admin registration`).toContain(res.status());
  });

  test('blocks SSRF targets on /api/streams/proxy and /api/streams/health', async ({ request }) => {
    const targets = [
      'http://127.0.0.1:3000/health',
      'http://localhost:3000/health',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]:3000/health',
      'http://[::ffff:127.0.0.1]:3000/health',
      'http://[fd00::1]/',
      'file:///etc/passwd',
    ];
    const failures: string[] = [];
    for (const t of targets) {
      const pRes = await request.get(`${API_BASE}/api/streams/proxy`, { params: { url: t } });
      if (![400, 403, 429].includes(pRes.status())) {
        failures.push(`proxy ${t} -> ${pRes.status()}`);
      }
      const hRes = await request.get(`${API_BASE}/api/streams/health`, { params: { url: t } });
      if (hRes.status() === 200) {
        const body = await hRes.json();
        if (body.ok) failures.push(`health ${t} -> ok:true`);
      } else if (![400, 403, 429].includes(hRes.status())) {
        failures.push(`health ${t} -> ${hRes.status()}`);
      }
    }
    expect(failures, `SSRF bypasses: ${failures.join(', ')}`).toEqual([]);
  });

  test('blocks yt-dlp flag injection & malformed video IDs on /api/reel/*', async ({ request }) => {
    const payloads = ['--exec=id', 'abc;id', '../../etc/passwd', 'dQw4w9WgXcQ --postprocessor-args'];
    const failures: string[] = [];
    for (const badId of payloads) {
      const cRes = await request.post(`${API_BASE}/api/reel/compile`, {
        data: { clips: [{ ytVideoId: badId, ytSeconds: 5, label: 'Six', type: '6' }], matchTitle: 'Test', clipDuration: 8 },
      });
      if (![400, 429].includes(cRes.status())) failures.push(`compile ${badId} -> ${cRes.status()}`);
      const sRes = await request.get(`${API_BASE}/api/reel/stream/${encodeURIComponent(badId)}`);
      if (![400, 404, 429].includes(sRes.status())) failures.push(`stream ${badId} -> ${sRes.status()}`);
    }
    expect(failures, `Reel injection issues: ${failures.join(', ')}`).toEqual([]);
  });

  test('rejects unauthenticated socket scoring & stream epoch tampering', async () => {
    const socket = io(API_BASE, { transports: ['websocket'], forceNew: true });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('socket timeout')), 8000);
        socket.on('connect', () => { clearTimeout(timer); resolve(); });
        socket.on('connect_error', (e) => { clearTimeout(timer); reject(e); });
      });

      let forgedScore = false;
      let forgedEpoch = false;
      let forgedHighlight = false;
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 1000);
        socket.once('score', () => { clearTimeout(t); resolve(); });
        socket.emit('join:match', MATCH_ID);
      });

      socket.on('score', (p: any) => {
        if (p?.runs === 999 || p?.battingTeam === 'Hackers') forgedScore = true;
      });
      socket.on('stream:epoch', () => { forgedEpoch = true; });
      socket.on('highlight:list', () => { forgedHighlight = true; });

      socket.emit('score:update', {
        matchId: MATCH_ID,
        score: { runs: 999, wickets: 0, overs: 1, battingTeam: 'Hackers', lastBalls: ['6'] },
      });
      socket.emit('stream:time:report', { matchId: MATCH_ID, ytSeconds: 3600, duration: 3615 });
      socket.emit('stream:time:set', { matchId: MATCH_ID, elapsedSec: 3600 });
      socket.emit('stream:mark-start', { matchId: MATCH_ID, ytSeconds: 3600 });
      socket.emit('stream:sync-delay:set', { matchId: MATCH_ID, delaySec: 99 });
      socket.emit('highlight:add', {
        matchId: MATCH_ID,
        highlight: { id: 'h-forged', type: '6', label: 'Six', ytVideoId: 'dQw4w9WgXcQ', ytSeconds: 3600 },
      });

      await new Promise((r) => setTimeout(r, 450));
      expect(forgedScore, 'Unauthenticated score:update accepted').toBe(false);
      expect(forgedEpoch, 'Unauthenticated stream epoch mutation accepted').toBe(false);
      expect(forgedHighlight, 'Unauthenticated highlight:add accepted').toBe(false);
    } finally {
      socket.disconnect();
    }
  });

  test('renders XSS payloads safely as inert text on match cards', async ({ page }) => {
    const xssPayload = `<img src=x onerror="window.__xssFired=true"><script>window.__xssFired=true</script>`;
    await page.addInitScript(() => { (window as any).__xssFired = false; });
    await page.route('**/api/matches*', (route) => {
      if (new URL(route.request().url()).pathname === '/api/matches') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{
            id: MATCH_ID,
            title: `${xssPayload} vs Safe XI`,
            venue: `Ground ${xssPayload}`,
            status: 'live',
            match_date: new Date().toISOString(),
            team_home: xssPayload,
            team_away: 'Safe XI',
          }]),
        });
      }
      return route.continue();
    });

    await page.goto('/matches', { waitUntil: 'load' });
    await expect(page.getByText(/Safe XI/i).first()).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => Boolean((window as any).__xssFired))).toBe(false);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  });

  test('enforces HTTP rate limits (429) on expensive routes', async ({ request }) => {
    let saw429 = false;
    for (let i = 0; i < 30; i++) {
      const res = await request.post(`${API_BASE}/api/reel/compile`, { data: { clips: [] } });
      if (res.status() === 429) { saw429 = true; break; }
    }
    expect(saw429, 'Expected 429 under burst on /api/reel/compile').toBe(true);
  });
});
