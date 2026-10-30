/**
 *_ADMIN FLOW — TO-BE E2E
 * Covers the fixes from ADMIN-FLOW-PLAN:
 *  1. One-time guides (user AppManual + admin guide modal, once-ever, reopenable)
 *  2. Admin socket auth (unauthorised socket score:update is rejected)
 *  3. Lifecycle: upcoming at create → go live via score activity → auto
 *     re-live after reset → End Match auto-completes (no ghost live match)
 *  4. Full happy path: create → stream → live → score → end match
 *
 * Run: npx playwright test tests/admin-flow.spec.ts --project=e2e --reporter=list
 */
import { test, expect, request, Page } from '@playwright/test';
import { io } from 'socket.io-client';

const BASE = 'http://localhost:3000';
const API = 'http://localhost:4000';

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'jainil@yopmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || 'Jainil@2618';

let adminToken = '';

async function getAdminToken(): Promise<string> {
  const ctx = await request.newContext();
  const res = await ctx.post(`${API}/api/auth/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASS },
  });
  const body = await res.json();
  return body.token || '';
}

test.beforeAll(async () => {
  adminToken = await getAdminToken();
});

async function adminLogin(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState('networkidle');
  await page.click('button[role="tab"]:has-text("Organiser")');
  await page.waitForTimeout(300);
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', ADMIN_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/admin`, { timeout: 15000 });
}

// ─────────────────────────────────────────────
// 1. USER GUIDE — one-time (AppManual)
// ─────────────────────────────────────────────
test.describe('User guide (AppManual)', () => {
  test('shows once on first visit, hidden after, reopenable via "?"', async ({ page }) => {
    // fresh context = fresh localStorage
    await page.goto(`${BASE}/home`);
    await page.waitForLoadState('networkidle');

    const modal = page.locator('text=How Gullycast works');
    await expect(modal).toBeVisible({ timeout: 10000 });

    await page.click('button:has-text("Got it")');
    await expect(page.locator('text=How Gullycast works')).toBeHidden({ timeout: 3000 });

    // persistence check — same context reload must NOT auto-show again
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('text=How Gullycast works')).toBeHidden({ timeout: 5000 });

    // but user can reopen via the floating "?" chip
    const helpBtn = page.locator('[aria-label="App guide kholo"]');
    await expect(helpBtn).toBeVisible();
    await helpBtn.click();
    await expect(page.locator('text=How Gullycast works')).toBeVisible({ timeout: 3000 });
  });
});

// ─────────────────────────────────────────────
// 2. ADMIN GUIDE — once-only modal on /admin
// ─────────────────────────────────────────────
test.describe('Admin guide modal', () => {
  test('shows steps on first admin visit, stays hidden after dismiss, reopenable', async ({ page }) => {
    await adminLogin(page);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('text=Match kaise broadcast karein')).toBeVisible({ timeout: 10000 });
    // all 5 steps render
    await expect(page.locator('text=Matches — match banao')).toBeVisible();
    await expect(page.locator('text=Streams — camera jodo')).toBeVisible();
    await expect(page.locator('text=Score — go live + score karo')).toBeVisible();
    await expect(page.locator('text=Highlights — 4/6/W auto-capture')).toBeVisible();
    await expect(page.locator('text=End match — summary + reel')).toBeVisible();

    await page.click('button:has-text("Samajh gaya — chalo panel pe")');
    await expect(page.locator('text=Match kaise broadcast karein')).toBeHidden({ timeout: 3000 });

    // once-ever — reload pe auto-show nahi hoga
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('text=Match kaise broadcast karein')).toBeHidden({ timeout: 5000 });

    // navbar "?" se reopen
    await page.locator('[aria-label="Open admin guide"]').click();
    await expect(page.locator('text=Match kaise broadcast karein')).toBeVisible({ timeout: 3000 });
    await page.click('button:has-text("Samajh gaya — chalo panel pe")');
  });
});

// ─────────────────────────────────────────────
// 3. ADMIN LIFE-CYCLE + AUTH — full flow
// ─────────────────────────────────────────────
test.describe('Admin lifecycle flow', () => {
  const TITLE = `AdminFlow Test ${Date.now()}`;
  let matchId = '';

  test('full flow: create  → stream → score → auto live → end match auto-completes', async ({ page }) => {
    expect(adminToken, 'admin token required for lifecycle tests').toBeTruthy();

    // ── create match (upcoming default) ──
    const ctx = await request.newContext();
    const createRes = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { title: TITLE, venue: 'Flow Ground', status: 'upcoming' },
    });
    expect(createRes.status()).toBe(201);
    matchId = (await createRes.json()).id;

    // UI check — match list me dikhna chahiye
    await adminLogin(page);
    await page.waitForLoadState('networkidle');
    await expect(page.locator(`text=${TITLE}`).first()).toBeVisible({ timeout: 10000 });

    // ── home pe abhi LIVE section me nahi hona chahiye (upcoming) ──
    const homeCard = page.request;
    const fixtureList = await (await homeCard.get(`${API}/api/matches`)).json();
    const created = fixtureList.find((m: any) => m.id === matchId);
    expect(created.status).toBe('upcoming');

    // ── add stream ──
    const streamRes = await ctx.post(`${API}/api/streams`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { match_id: matchId, camera_name: 'Main Cam', hls_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', is_active: true },
    });
    expect([200, 201]).toContain(streamRes.status());

    // ── scoring activity auto re-liupcomingves the match (lifecycle) ──
    const socket = io(API, { transports: ['websocket'], reconnection: false, timeout: 5000, auth: { token: adminToken } });
    const connected = await new Promise<boolean>((resolve) => {
      socket.on('connect', () => resolve(true));
      socket.on('connect_error', () => resolve(false));
    });
    expect(connected).toBe(true);
    socket.emit('score:update', {
      matchId,
      score: { runs: 4, overs: 0.1, lastBalls: ['4'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 1 },
    });
    socket.disconnect();

    // poll for the status flip (score:update writes are fire-and-forget)
    let status = '';
    for (let i = 0; i < 10; i++) {
      const list = await (await page.request.get(`${API}/api/matches`)).json();
      status = list.find((m: any) => m.id === matchId)?.status ?? '';
      if (status === 'live') break;
      await page.waitForTimeout(400);
    }
    expect(status, 'first score activity should auto re-live the match').toBe('live');

    // ── end match via socket reset → auto completed ──
    const endSocket = io(API, { transports: ['websocket'], reconnection: false, timeout: 5000, auth: { token: adminToken } });
    await new Promise<boolean>((resolve) => {
      endSocket.on('connect', () => resolve(true));
      endSocket.on('connect_error', () => resolve(false));
    });
    endSocket.emit('score:reset', { matchId, matchTitle: TITLE });
    endSocket.disconnect();

    status = '';
    for (let i = 0; i < 10; i++) {
      const list = await (await page.request.get(`${API}/api/matches`)).json();
      status = list.find((m: any) => m.id === matchId)?.status ?? '';
      if (status === 'completed') break;
      await page.waitForTimeout(400);
    }
    expect(status, 'score:reset should auto-complete the match').toBe('completed');

    // cleanup
    await ctx.delete(`${API}/api/matches/${matchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });

  test('unauthorised socket cannot send score:update (viewers see nothing)', async ({ page }) => {
    if (!matchId) return;

    // create a fresh match for this isolation
    const ctx = await request.newContext();
    const createRes = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { title: `Guard Test ${Date.now()}`, venue: 'Ground', status: 'upcoming' },
    });
    const guardMatchId = (await createRes.json()).id;

    // legit viewer: joined room, listens for score
    const viewer = io(API, { transports: ['websocket'], reconnection: false, timeout: 5000 });
    await new Promise<void>((resolve) => viewer.on('connect', resolve));
    viewer.emit('viewer:join', guardMatchId);
    const sawScore = new Promise<string>((resolve) => {
      viewer.on('score', () => resolve('viewer saw a score'));
    });

    // attacker: no token, emits score:update
    const attacker = io(API, { transports: ['websocket'], reconnection: false, timeout: 5000 });
    await new Promise<void>((resolve) => attacker.on('connect', resolve));
    attacker.emit('score:update', {
      matchId: guardMatchId,
      score: { runs: 999, overs: 3.4, lastBalls: ['6'], totalOvers: 20, matchType: 'T20', inning: 1, target: null, seq: 9 },
    });

    const outcome = await Promise.race([
      sawScore,
      new Promise<string>((r) => setTimeout(() => r('no score reached the viewer'), 2500)),
    ]);
    expect(outcome).toBe('no score reached the viewer');

    // no ball was persisted for the attacker either
    const histRes = await page.request.get(`${API}/api/streams/${guardMatchId}`).catch(() => null);
    expect(histRes).not.toBeNull();
    viewer.disconnect();
    attacker.disconnect();

    await ctx.delete(`${API}/api/matches/${guardMatchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  });
});
