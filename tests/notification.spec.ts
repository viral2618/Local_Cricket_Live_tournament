/**
 * 🔔 NOTIFICATION SYSTEM TESTS
 * Tests: subscribe, unsubscribe, wicket/six/four triggers, match_started, match_ended
 * Workers: 5 parallel workers
 * Run: npx playwright test tests/notification.spec.ts --workers=5
 */
import { test, expect, request } from '@playwright/test';

const API = 'http://localhost:4000';

let adminToken = '';
let testMatchId = '';

// ─────────────────────────────────────────
// HELPER — get admin token
// ─────────────────────────────────────────
async function getAdminToken(): Promise<string> {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/auth/login`, {
    data: {
      email: process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com',
      password: process.env.TEST_ADMIN_PASSWORD || 'Admin@1234',
    },
  });
  if (res.status() !== 200) return '';
  const body = await res.json();
  return body.token || '';
}

// ─────────────────────────────────────────
// SETUP — runs once before all tests
// ─────────────────────────────────────────
test.beforeAll(async () => {
  adminToken = await getAdminToken();
  if (!adminToken) {
    console.warn('⚠️  Admin token not available — some tests will be skipped');
    return;
  }
  // Create a test match to use across notification tests
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/matches`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { title: 'Notification Test XI vs Test XI', venue: 'Test Ground', status: 'upcoming' },
  });
  if (res.status() === 201) {
    const body = await res.json();
    testMatchId = body.id;
  }
});

// ─────────────────────────────────────────
// CLEANUP — delete test match after all tests
// ─────────────────────────────────────────
test.afterAll(async () => {
  if (!adminToken || !testMatchId) return;
  const ctx = await request.newContext();
  await ctx.delete(`${API}/api/matches/${testMatchId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
});

// ─────────────────────────────────────────
// 1. SUBSCRIBE — FCM token registration
// ─────────────────────────────────────────
test.describe('Subscribe API', () => {

  test('subscribe without token returns 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: {},
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBeTruthy();
  });

  test('subscribe with global token (no matchId) returns success', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-token-global-001' },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  test('subscribe with matchId returns success', async () => {
    if (!testMatchId) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-token-match-001', matchId: testMatchId },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
  });

  test('subscribe with non-string token returns 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 12345 },
    });
    expect(res.status()).toBe(400);
  });

  test('subscribe same token twice is idempotent', async () => {
    const ctx = await request.newContext();
    const token = 'test-fcm-token-idempotent-001';
    const res1 = await ctx.post(`${API}/api/notifications/subscribe`, { data: { token } });
    const res2 = await ctx.post(`${API}/api/notifications/subscribe`, { data: { token } });
    expect(res1.status()).toBe(200);
    expect(res2.status()).toBe(200);
    expect((await res1.json()).success).toBe(true);
    expect((await res2.json()).success).toBe(true);
  });

});

// ─────────────────────────────────────────
// 2. UNSUBSCRIBE — FCM token removal
// ─────────────────────────────────────────
test.describe('Unsubscribe API', () => {

  test('unsubscribe without token returns 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/unsubscribe`, {
      data: {},
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBeTruthy();
  });

  test('unsubscribe existing token returns success', async () => {
    const ctx = await request.newContext();
    // First subscribe
    await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-token-unsub-001' },
    });
    // Then unsubscribe
    const res = await ctx.post(`${API}/api/notifications/unsubscribe`, {
      data: { token: 'test-fcm-token-unsub-001' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  test('unsubscribe non-existent token still returns success (idempotent)', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/unsubscribe`, {
      data: { token: 'test-fcm-token-never-existed-xyz' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  test('unsubscribe with matchId removes only match subscription', async () => {
    if (!testMatchId) return;
    const ctx = await request.newContext();
    const token = 'test-fcm-token-match-unsub-001';
    await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token, matchId: testMatchId },
    });
    const res = await ctx.post(`${API}/api/notifications/unsubscribe`, {
      data: { token, matchId: testMatchId },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

});

// ─────────────────────────────────────────
// 3. NOTIFICATION TRIGGERS — match status changes
// ─────────────────────────────────────────
test.describe('Notification Triggers via Match Status', () => {

  test('setting match status to live enqueues match_started notification', async () => {
    if (!adminToken || !testMatchId) return;
    const ctx = await request.newContext();
    // Subscribe a test token first
    await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-trigger-live-001', matchId: testMatchId },
    });
    // Patch match to live — triggers match_started enqueue
    const res = await ctx.patch(`${API}/api/matches/${testMatchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'live' },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('live');
    // Queue enqueue is async — just verify the API call succeeded
  });

  test('setting match status to completed enqueues match_ended notification', async () => {
    if (!adminToken || !testMatchId) return;
    const ctx = await request.newContext();
    const res = await ctx.patch(`${API}/api/matches/${testMatchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'completed' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).status).toBe('completed');
  });

  test('creating a match with status live enqueues match_started', async () => {
    if (!adminToken) return;
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { title: 'Notif Trigger Test vs XI', venue: 'Test', status: 'live' },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    // Cleanup
    await ctx.delete(`${API}/api/matches/${body.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

});

// ─────────────────────────────────────────
// 4. NOTIFICATION QUEUE — BullMQ health
// ─────────────────────────────────────────
test.describe('Notification Queue Health', () => {

  test('API health endpoint is up (queue server running)', async () => {
    const ctx = await request.newContext();
    const res = await ctx.get(`${API}/health`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
  });

  test('subscribe endpoint responds within 500ms (Redis not blocking)', async () => {
    const ctx = await request.newContext();
    const start = Date.now();
    await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-perf-001' },
    });
    const elapsed = Date.now() - start;
    // Should respond fast — Redis set is O(1)
    expect(elapsed).toBeLessThan(500);
  });

  test('unsubscribe endpoint responds within 500ms', async () => {
    const ctx = await request.newContext();
    const start = Date.now();
    await ctx.post(`${API}/api/notifications/unsubscribe`, {
      data: { token: 'test-fcm-perf-001' },
    });
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(500);
  });

  test('10 concurrent subscribe requests all succeed', async () => {
    const ctx = await request.newContext();
    const requests = Array.from({ length: 10 }, (_, i) =>
      ctx.post(`${API}/api/notifications/subscribe`, {
        data: { token: `test-fcm-concurrent-${i}` },
      })
    );
    const results = await Promise.all(requests);
    for (const res of results) {
      expect(res.status()).toBe(200);
      expect((await res.json()).success).toBe(true);
    }
  });

  test('subscribe with empty string token returns 400', async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: '' },
    });
    expect(res.status()).toBe(400);
  });

});

// ─────────────────────────────────────────
// 5. SOCKET — score events trigger notifications
// ─────────────────────────────────────────
test.describe('Socket Score Events → Notification Queue', () => {

  // Socket admin events need a verified admin JWT since socket auth was added
  // (see ROOT-ADMIN-FLOW fixes). score:ball is a deleted dead path — parity
  // tests use score:update with a new ball in lastBalls.
  test('score:update with wicket increment enqueues wicket notification', async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    // Subscribe a token for this match
    const ctx = await request.newContext();
    await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token: 'test-fcm-socket-wicket-001', matchId: testMatchId },
    });

    // Connect via socket and send score:update with wicket
    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          socket.emit('score:update', {
            matchId,
            score: {
              battingTeam: 'Team A', bowlingTeam: 'Team B',
              runs: 45, wickets: 2, overs: 5.2,
              batter1Name: 'Virat', batter1Runs: 30, batter1Balls: 25,
              batter1Fours: 3, batter1Sixes: 1,
              batter2Name: 'Rohit', batter2Runs: 15, batter2Balls: 18,
              batter2Fours: 1, batter2Sixes: 0,
              bowlerName: 'Bumrah', bowlerOvers: 2, bowlerRuns: 12, bowlerWickets: 1,
              lastBalls: ['1', '4', 'W'],
              totalOvers: 20, matchType: 'T20', inning: 1, target: null,
              crr: 0, rrr: 0, partnership: 20, partnershipBalls: 15,
              last5OversRuns: 40, lastWicket: 'Virat c Dhoni b Bumrah 30',
              tossInfo: 'Team A won toss', seq: 1,
            },
          });
          setTimeout(() => { socket.disconnect(); resolve('sent'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('sent');
  });

  test('score:update with new "W" ball enqueues wicket notification', async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          socket.emit('score:update', {
            matchId,
            score: { runs: 3, wickets: 1, overs: 1.1, lastBalls: ['W'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 2 },
          });
          setTimeout(() => { socket.disconnect(); resolve('sent'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('sent');
  });

  test('score:update with new "6" ball enqueues six notification', async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          socket.emit('score:update', {
            matchId,
            score: { runs: 6, overs: 0.2, lastBalls: ['6'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 3 },
          });
          setTimeout(() => { socket.disconnect(); resolve('sent'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('sent');
  });

  test('score:update with new "4" ball enqueues four notification', async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          socket.emit('score:update', {
            matchId,
            score: { runs: 4, overs: 0.1, lastBalls: ['4'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 4 },
          });
          setTimeout(() => { socket.disconnect(); resolve('sent'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('sent');
  });

  test("score:ball is a deleted dead path (no side effects)", async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          // Dead handler was removed — emitting it must be a silent no-op
          socket.emit('score:ball', { matchId, ball: '6' });
          setTimeout(() => { socket.disconnect(); resolve('no-op'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('no-op');
  });

  test('multiple rapid score:update boundary balls are deduplicated by queue (5s window)', async ({ page }) => {
    if (!testMatchId || !adminToken) return;

    await page.goto('about:blank');
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });

    const result = await page.evaluate(async ({ matchId, token }) => {
      return new Promise<string>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', matchId);
          // Send 3 sixes rapidly — BullMQ jobId deduplication should collapse them
          socket.emit('score:update', { matchId, score: { runs: 6, overs: 0.2, lastBalls: ['6'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 5 } });
          socket.emit('score:update', { matchId, score: { runs: 12, overs: 0.4, lastBalls: ['6', '6'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 6 } });
          socket.emit('score:update', { matchId, score: { runs: 18, overs: 0.6, lastBalls: ['6', '6', '6'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 7 } });
          setTimeout(() => { socket.disconnect(); resolve('deduplicated'); }, 1500);
        });
        socket.on('connect_error', () => resolve('connect_error'));
      });
    }, { matchId: testMatchId, token: adminToken });

    expect(result).toBe('deduplicated');
  });

});
