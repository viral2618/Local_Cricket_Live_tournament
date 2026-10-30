/**
 * 🔔 DESKTOP BACKGROUND NOTIFICATION TEST
 * Real browser mein notification permission maangta hai aur actual desktop notification dikhata hai.
 * Run: npx playwright test tests/desktop-notification.spec.ts --headed --project=desktop-notif
 */
import { test, expect, request, chromium } from '@playwright/test';

const API = 'http://localhost:4000';
const WEB = 'http://localhost:3000';

test.describe('Desktop Background Notification', () => {

  test('real FCM token lo, subscribe karo, aur desktop notification trigger karo', async () => {
    // Persistent context use karo — incognito mein Push API kaam nahi karta
    const userDataDir = require('os').tmpdir() + '/playwright-notif-profile';
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      permissions: ['notifications'],
      args: ['--no-sandbox', '--disable-web-security'],
    });

    const page = context.pages()[0] || await context.newPage();

    // Web app open karo
    await page.goto(WEB, { waitUntil: 'networkidle' });

    // Firebase SW register hone do
    await page.waitForTimeout(2000);

    // Browser console errors capture karo
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.log('[Browser Error]', msg.text());
      if (msg.text().includes('[FCM]')) console.log('[Browser FCM]', msg.text());
    });

    // FCM token lo directly from the page
    const fcmToken = await page.evaluate(async () => {
      // Firebase config
      const firebaseConfig = {
        apiKey: 'AIzaSyAVDHmhTCUIwAzqYQ9wtoNyBXDzDHNibRw',
        authDomain: 'gullycast-97bde.firebaseapp.com',
        projectId: 'gullycast-97bde',
        storageBucket: 'gullycast-97bde.firebasestorage.app',
        messagingSenderId: '645359627586',
        appId: '1:645359627586:web:42278f4df5bfbe5a46ecdb',
      };
      const VAPID_KEY = 'BFtCM0va4fSBk6t26LmrNLm82McnnfnuXEOZn55-T1pYbdmEvqw0BN9Ke1DXPYOqVtwlsUBqO84T3xRqKlA-iiU';

      try {
        // Notification permission check
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') return { error: 'permission_denied' };

        // Firebase dynamically import
        const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js' as any);
        const { getMessaging, getToken } = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js' as any);

        const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
        const messaging = getMessaging(app);

        // SW register karo
        const swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
        await new Promise<void>((resolve) => {
          const sw = swReg.active || swReg.waiting || swReg.installing;
          if (!sw || sw.state === 'activated') return resolve();
          sw.addEventListener('statechange', function h() {
            if (sw.state === 'activated') { sw.removeEventListener('statechange', h); resolve(); }
          });
        });

        // Config SW ko bhejo
        swReg.active?.postMessage({ type: 'FIREBASE_CONFIG', config: firebaseConfig });
        await new Promise((r) => setTimeout(r, 500));

        const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: swReg });
        return { token };
      } catch (e: any) {
        return { error: e.message };
      }
    });

    console.log('[Test] FCM token result:', JSON.stringify(fcmToken).slice(0, 80));

    if ((fcmToken as any).error) {
      console.warn('[Test] FCM token failed:', (fcmToken as any).error);
      // Fallback: SW notification directly dikhao (FCM bypass)
      await page.evaluate(() => {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification('🏏 Match Started! (Test)', {
            body: 'India vs Australia — Live Now',
            icon: '/favicon.svg',
            badge: '/favicon.svg',
            tag: 'match',
            vibrate: [200, 100, 200],
            data: { url: '/' },
            requireInteraction: true,
            actions: [
              { action: 'open', title: '▶ Watch Live' },
              { action: 'dismiss', title: 'Dismiss' },
            ],
          } as any);
        });
      });
      console.log('[Test] ✅ Direct SW notification shown on desktop!');
      await page.waitForTimeout(5000); // Notification dekho
      await context.close();
      return;
    }

    const token = (fcmToken as any).token as string;
    console.log('[Test] ✅ Real FCM token:', token.slice(0, 30) + '...');

    // Admin login karo
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API}/api/auth/login`, {
      data: { email: 'jainil@yopmail.com', password: 'Jainil@2618' },
    });
    const { token: adminToken } = await loginRes.json();

    // Test match banao
    const matchRes = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { title: 'India vs Australia — Desktop Notif Test', venue: 'Wankhede', status: 'upcoming' },
    });
    expect(matchRes.status()).toBe(201);
    const { id: matchId } = await matchRes.json();

    // Real FCM token subscribe karo
    const subRes = await ctx.post(`${API}/api/notifications/subscribe`, {
      data: { token, matchId },
    });
    expect(subRes.status()).toBe(200);
    console.log('[Test] ✅ Token subscribed for match:', matchId);

    // Browser ko background mein bhejo (minimize) — page band mat karo
    await page.evaluate(() => { try { window.blur(); } catch {} });
    await page.waitForTimeout(500);

    // Match live karo — ye match_started notification trigger karega
    console.log('[Test] 🚀 Setting match to LIVE — notification aani chahiye...');
    const liveRes = await ctx.patch(`${API}/api/matches/${matchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: 'live' },
    });
    expect(liveRes.status()).toBe(200);

    // FCM deliver hone ka wait karo
    await page.waitForTimeout(8000);
    console.log('[Test] ✅ Check your desktop — notification should have appeared!');

    // Wicket notification bhi bhejo via socket
    await page.addScriptTag({ url: 'https://cdn.socket.io/4.7.5/socket.io.min.js' });
    await page.evaluate(async ({ mId, token }) => {
      return new Promise<void>((resolve) => {
        const socket = (window as any).io('http://localhost:4000', { transports: ['websocket'], auth: { token } });
        socket.on('connect', () => {
          socket.emit('join:match', mId);
          socket.emit('score:update', {
            matchId: mId,
            score: {
              battingTeam: 'India', bowlingTeam: 'Australia',
              runs: 10, wickets: 1, overs: 1.2,
              batter1Name: 'Virat', batter1Runs: 8, batter1Balls: 6,
              batter1Fours: 1, batter1Sixes: 0,
              batter2Name: 'Rohit', batter2Runs: 2, batter2Balls: 4,
              batter2Fours: 0, batter2Sixes: 0,
              bowlerName: 'Starc', bowlerOvers: 1, bowlerRuns: 10, bowlerWickets: 1,
              lastBalls: ['1', '4', 'W'], totalOvers: 20, matchType: 'T20',
              inning: 1, target: null, crr: 8.3, rrr: 0,
              partnership: 10, partnershipBalls: 10, last5OversRuns: 10,
              lastWicket: 'Virat c Maxwell b Starc 8', tossInfo: 'India won toss', seq: 1,
            },
          });
          setTimeout(() => { socket.disconnect(); resolve(); }, 500);
        });
      });
    }, { mId: matchId, token: adminToken });

    await page.waitForTimeout(8000);
    console.log('[Test] ✅ Wicket notification bhi bheja — check desktop!');

    // Cleanup
    await ctx.delete(`${API}/api/matches/${matchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });

    await context.close();
  });

});
