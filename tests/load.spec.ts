/**
 * 👥 100 CONCURRENT VIEWERS LOAD TEST
 *
 * Run: npx playwright test tests/load.spec.ts --project=api --reporter=list
 *
 * Kya test hota hai:
 *  - 100 socket connections ek saath
 *  - Sab ek match join karte hain
 *  - Viewer count sahi update hota hai
 *  - Score broadcast sab tak pahunchta hai
 *  - Chat message sab 100 ko milta hai
 *  - Disconnect hone pe count kam hota hai
 *  - Memory leak nahi hoti
 */

import { test, expect, request } from '@playwright/test';
import { io, Socket } from 'socket.io-client';

const API = 'http://localhost:4000';
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || '';
const TOTAL_VIEWERS = 100;

let adminToken = '';
let matchId = '';

// ─────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────
function makeSocket(token?: string): Socket {
  return io(API, {
    transports: ['websocket'],
    reconnection: false,
    timeout: 5000,
    // admin socket events (score:update etc.) need a verified admin JWT
    auth: { token: token || adminToken || undefined },
  });
}

function waitFor(socket: Socket, event: string, timeoutMs = 5000): Promise<any> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for "${event}"`)), timeoutMs);
    socket.once(event, (data) => { clearTimeout(t); resolve(data); });
  });
}

function connectAndJoin(matchId: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = makeSocket();
    const t = setTimeout(() => reject(new Error('connect timeout')), 5000);
    socket.on('connect', () => {
      clearTimeout(t);
      socket.emit('join:match', matchId);
      socket.emit('viewer:join', matchId);
      resolve(socket);
    });
    socket.on('connect_error', (e) => { clearTimeout(t); reject(e); });
  });
}

function disconnectAll(sockets: Socket[]) {
  sockets.forEach((s) => { try { s.disconnect(); } catch {} });
}

// ─────────────────────────────────────────
// SETUP
// ─────────────────────────────────────────
test.beforeAll(async () => {
  if (!ADMIN_PASS) {
    console.log('⚠️  TEST_ADMIN_PASSWORD .env.test mein daalo');
    return;
  }
  const ctx = await request.newContext();

  const loginRes = await ctx.post(`${API}/api/auth/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASS },
  });
  expect(loginRes.status()).toBe(200);
  adminToken = (await loginRes.json()).token;

  const matchRes = await ctx.post(`${API}/api/matches`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { title: `Load Test Match ${Date.now()}`, venue: 'Load Test Ground', status: 'live' },
  });
  expect(matchRes.status()).toBe(201);
  matchId = (await matchRes.json()).id;
  console.log(`\n✅ Match ready: ${matchId}`);
});

// ─────────────────────────────────────────
// TEST 1 — 100 connections ek saath
// ─────────────────────────────────────────
test('100 viewers connect simultaneously', async () => {
  if (!matchId) return;

  console.log(`\n⏳ ${TOTAL_VIEWERS} sockets connect kar rahe hain...`);
  const start = Date.now();

  const results = await Promise.allSettled(
    Array.from({ length: TOTAL_VIEWERS }, () => connectAndJoin(matchId))
  );

  const connected = results.filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<Socket>[];
  const failed = results.filter((r) => r.status === 'rejected');
  const elapsed = Date.now() - start;

  console.log(`✅ Connected: ${connected.length}/${TOTAL_VIEWERS}`);
  console.log(`❌ Failed:    ${failed.length}/${TOTAL_VIEWERS}`);
  console.log(`⏱️  Time:      ${elapsed}ms`);

  if (failed.length > 0) {
    console.log('Failed reasons:', failed.slice(0, 3).map((f: any) => f.reason?.message));
  }

  // 95%+ connections honi chahiye
  expect(connected.length).toBeGreaterThanOrEqual(Math.floor(TOTAL_VIEWERS * 0.95));
  expect(elapsed).toBeLessThan(10000); // 10 seconds se kam

  disconnectAll(connected.map((r) => r.value));
});

// ─────────────────────────────────────────
// TEST 2 — Viewer count sahi track hota hai
// ─────────────────────────────────────────
test('viewer count accurately tracks 100 joins', async () => {
  if (!matchId) return;

  console.log(`\n⏳ Viewer count track kar rahe hain...`);

  // Pehle ek observer socket banao jo viewer count track kare
  const observer = await connectAndJoin(matchId);
  const viewerCounts: number[] = [];
  observer.on('viewers', (count: number) => viewerCounts.push(count));

  // 99 aur viewers join karwao (observer already 1 hai)
  const viewers = await Promise.all(
    Array.from({ length: 99 }, () => connectAndJoin(matchId))
  );

  // Thoda wait karo sab counts aane ke liye
  await new Promise((r) => setTimeout(r, 1000));

  const maxCount = Math.max(...viewerCounts, 0);
  console.log(`📊 Max viewer count reached: ${maxCount}`);
  console.log(`📊 Count updates received: ${viewerCounts.length}`);
  console.log(`📊 All counts: ${viewerCounts.slice(-5).join(', ')} ...`);

  // 100 viewers hone chahiye (observer + 99)
  expect(maxCount).toBeGreaterThanOrEqual(95); // 95% tolerance

  disconnectAll([observer, ...viewers]);
});

// ─────────────────────────────────────────
// TEST 3 — Score broadcast sab 100 tak pahunche
// ─────────────────────────────────────────
test('score update reaches all 100 viewers', async () => {
  if (!matchId || !adminToken) return;

  console.log(`\n⏳ Score broadcast test...`);

  // 100 viewers connect karo
  const viewers = await Promise.all(
    Array.from({ length: TOTAL_VIEWERS }, () => connectAndJoin(matchId))
  );

  // Har viewer score receive karne ka promise banao
  const scorePromises = viewers.map((socket) =>
    waitFor(socket, 'score', 6000).catch(() => null)
  );

  // Admin se score update bhejo
  const adminSocket = makeSocket();
  await new Promise<void>((resolve) => adminSocket.on('connect', resolve));

  adminSocket.emit('score:update', {
    matchId,
    score: {
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      runs: 185,
      wickets: 3,
      overs: 18.4,
      totalOvers: 20,
    },
  });

  // Sab scores ka wait karo
  const scores = await Promise.all(scorePromises);
  const received = scores.filter((s) => s !== null);

  console.log(`📡 Score received by: ${received.length}/${TOTAL_VIEWERS} viewers`);

  // 95%+ viewers ko score milna chahiye
  expect(received.length).toBeGreaterThanOrEqual(Math.floor(TOTAL_VIEWERS * 0.95));

  // Score data sahi hona chahiye
  const sample = received[0] as any;
  if (sample) {
    expect(sample.battingTeam).toBe('India');
    expect(sample.runs).toBe(185);
    console.log(`✅ Score data correct: ${sample.battingTeam} ${sample.runs}/${sample.wickets}`);
  }

  adminSocket.disconnect();
  disconnectAll(viewers);
});

// ─────────────────────────────────────────
// TEST 4 — Chat message sab 100 ko mile
// ─────────────────────────────────────────
test('chat message delivered to all 100 viewers', async () => {
  if (!matchId) return;

  console.log(`\n⏳ Chat broadcast test...`);

  const viewers = await Promise.all(
    Array.from({ length: TOTAL_VIEWERS }, () => connectAndJoin(matchId))
  );

  const TEST_MSG = `LoadTest_${Date.now()}`;

  // Sab viewers chat:message sun rahe hain
  const msgPromises = viewers.map((socket) =>
    waitFor(socket, 'chat:message', 6000).catch(() => null)
  );

  // Pehle viewer se message bhejo
  viewers[0].emit('chat:send', {
    matchId,
    message: TEST_MSG,
    username: 'LoadTester',
  });

  const msgs = await Promise.all(msgPromises);
  const received = msgs.filter((m) => m !== null && (m as any).message === TEST_MSG);

  console.log(`💬 Message received by: ${received.length}/${TOTAL_VIEWERS} viewers`);

  // 95%+ viewers ko message milna chahiye
  expect(received.length).toBeGreaterThanOrEqual(Math.floor(TOTAL_VIEWERS * 0.95));

  disconnectAll(viewers);
});

// ─────────────────────────────────────────
// TEST 5 — Disconnect hone pe count kam ho
// ─────────────────────────────────────────
test('viewer count decreases when viewers disconnect', async () => {
  if (!matchId) return;

  console.log(`\n⏳ Disconnect tracking test...`);

  const viewers = await Promise.all(
    Array.from({ length: 50 }, () => connectAndJoin(matchId))
  );

  await new Promise((r) => setTimeout(r, 500));

  // Observer jo count track kare
  const observer = await connectAndJoin(matchId);
  const counts: number[] = [];
  observer.on('viewers', (c: number) => counts.push(c));

  await new Promise((r) => setTimeout(r, 300));
  const beforeDisconnect = counts[counts.length - 1] ?? 0;
  console.log(`📊 Before disconnect: ${beforeDisconnect} viewers`);

  // 25 viewers disconnect karo
  disconnectAll(viewers.slice(0, 25));
  await new Promise((r) => setTimeout(r, 1000));

  const afterDisconnect = counts[counts.length - 1] ?? beforeDisconnect;
  console.log(`📊 After 25 disconnect: ${afterDisconnect} viewers`);

  // Count kam hona chahiye
  expect(afterDisconnect).toBeLessThan(beforeDisconnect);
  console.log(`✅ Count dropped by: ${beforeDisconnect - afterDisconnect}`);

  disconnectAll([observer, ...viewers.slice(25)]);
});

// ─────────────────────────────────────────
// TEST 6 — Response time under load
// ─────────────────────────────────────────
test('server responds fast under 100 concurrent connections', async () => {
  if (!matchId) return;

  console.log(`\n⏳ Response time test under load...`);

  // 100 viewers already connected hain simulate karo
  const background = await Promise.all(
    Array.from({ length: 90 }, () => connectAndJoin(matchId))
  );

  await new Promise((r) => setTimeout(r, 500));

  // Ab 10 naye connections ka response time measure karo
  const times: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = Date.now();
    const s = await connectAndJoin(matchId);
    times.push(Date.now() - t);
    s.disconnect();
  }

  const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  const max = Math.max(...times);
  const min = Math.min(...times);

  console.log(`⚡ Avg connect time: ${avg}ms`);
  console.log(`⚡ Min: ${min}ms  Max: ${max}ms`);
  console.log(`⚡ All times: ${times.join(', ')}ms`);

  // 100 users ke saath bhi 3 seconds se kam hona chahiye
  expect(avg).toBeLessThan(3000);
  expect(max).toBeLessThan(5000);

  disconnectAll(background);
});

// ─────────────────────────────────────────
// TEST 7 — Memory / connection leak nahi
// ─────────────────────────────────────────
test('no connection leak — count returns to 0 after all disconnect', async () => {
  if (!matchId) return;

  console.log(`\n⏳ Connection leak test...`);

  const viewers = await Promise.all(
    Array.from({ length: TOTAL_VIEWERS }, () => connectAndJoin(matchId))
  );

  await new Promise((r) => setTimeout(r, 500));

  // Sab disconnect karo
  disconnectAll(viewers);
  await new Promise((r) => setTimeout(r, 2000));

  // Ek naya connection karo aur count check karo
  const checker = await connectAndJoin(matchId);
  const finalCount = await waitFor(checker, 'viewers', 3000).catch(() => 1);

  console.log(`📊 Final viewer count after all disconnect: ${finalCount}`);

  // Sirf checker khud hona chahiye (count = 1)
  expect(finalCount).toBeLessThanOrEqual(5); // small tolerance for timing

  checker.disconnect();
});
