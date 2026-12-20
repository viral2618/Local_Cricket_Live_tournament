import { expect, test, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';

const MATCH_ID = '11111111-1111-4111-8111-111111111111';
const YT_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const SILENT_MP3 = Buffer.from(
  'SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==',
  'base64',
);

function buildScore(runs: number, wickets: number, overs: number, lastBalls: string[], seq: number) {
  return {
    battingTeam: 'Mumbai Strikers',
    bowlingTeam: 'Delhi Capitals',
    runs,
    wickets,
    overs,
    totalOvers: 20,
    matchType: 'T20',
    inning: 1,
    target: null,
    batter1Name: 'Aarav',
    batter1Runs: runs,
    batter1Balls: seq,
    batter1Fours: lastBalls.filter((b) => b === '4').length,
    batter1Sixes: lastBalls.filter((b) => b === '6').length,
    batter2Name: 'Rohan',
    batter2Runs: 0,
    batter2Balls: 0,
    batter2Fours: 0,
    batter2Sixes: 0,
    bowlerName: 'Vikram',
    bowlerOvers: overs,
    bowlerRuns: runs,
    bowlerWickets: wickets,
    lastBalls,
    crr: overs > 0 ? Number((runs / overs).toFixed(2)) : 0,
    rrr: 0,
    partnership: runs,
    partnershipBalls: seq,
    last5OversRuns: runs,
    lastWicket: wickets > 0 ? 'Aarav b Vikram 11(4)' : '',
    tossInfo: 'Mumbai Strikers won toss',
    seq,
  };
}

interface Viewer {
  name: string;
  context: BrowserContext;
  page: Page;
  setPlayhead: (s: number) => Promise<void>;
  push: (ev: string, data: unknown) => void;
  audioUrls: string[];
  timeReports: unknown[];
}

async function createViewer(browser: any, name: string, initialSec: number): Promise<Viewer> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const audioUrls: string[] = [];
  const timeReports: unknown[] = [];
  const sockets = new Set<WebSocketRoute>();

  await context.addInitScript(() => {
    localStorage.setItem('gc_trial_start', String(Date.now()));
    HTMLMediaElement.prototype.play = () => Promise.resolve();
  });

  await context.route(`**/api/streams/${MATCH_ID}*`, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 's1', match_id: MATCH_ID, camera_name: 'Main Cam', rtmp_key: 'yt1', hls_url: YT_URL, is_active: true }]),
    }),
  );
  await context.route(`**/api/matches/${MATCH_ID}*`, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: MATCH_ID,
        title: 'Mumbai Strikers vs Delhi Capitals',
        venue: 'Azad Maidan',
        status: 'live',
        streaming_enabled: true,
        // Future score on DB response to catch spoiler flashes
        live_score: buildScore(11, 1, 0.4, ['1', '4', '6', 'W'], 4),
      }),
    }),
  );
  await context.route('**/commentary/*/audio.mp3*', (r) => {
    audioUrls.push(r.request().url());
    return r.fulfill({ status: 200, contentType: 'audio/mpeg', body: SILENT_MP3 });
  });
  await context.route(/youtube\.com\/embed\//, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html><body style="background:#000;margin:0"><script>
        window.__t=${initialSec};
        function send(){window.parent.postMessage(JSON.stringify({event:'infoDelivery',info:{currentTime:window.__t}}),'*');}
        window.addEventListener('message',function(e){try{var d=typeof e.data==='string'?JSON.parse(e.data):e.data;if(d&&(d.event==='listening'||d.func==='getCurrentTime'))send();}catch(_){}});
        setTimeout(send,60);
      </script></body></html>`,
    }),
  );

  const page = await context.newPage();
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    sockets.add(ws);
    ws.onClose(() => sockets.delete(ws));
    ws.onMessage((raw) => {
      const m = typeof raw === 'string' ? raw : raw.toString();
      if (m === '2') return ws.send('3');
      if (m.startsWith('40')) return ws.send('40{"sid":"s"}');
      if (!m.startsWith('42')) return;
      try {
        const [ev] = JSON.parse(m.slice(2));
        if (ev === 'stream:time:report') timeReports.push(m);
        if (ev === 'commentary:state:get') {
          ws.send('42' + JSON.stringify(['commentary:state', { enabled: true, voice: 'en-IN-PrabhatNeural', voices: { 'en-IN-PrabhatNeural': { label: 'Indian English', lang: 'en-IN' } } }]));
        }
        if (ev === 'join:match') {
          ws.send('42' + JSON.stringify(['score:sync-mode', { matchId: MATCH_ID, mode: 'yt' }]));
          ws.send('42' + JSON.stringify(['stream:epoch', { streamUrl: YT_URL, epochMs: Date.now() - 80000 }]));
          ws.send('42' + JSON.stringify(['score:timeline', {
            matchId: MATCH_ID,
            epochMs: Date.now() - 80000,
            events: [
              { ytSeconds: 0, scoredAt: Date.now() - 80000, score: buildScore(0, 0, 0, [], 0) },
              { ytSeconds: 20, scoredAt: Date.now() - 60000, score: buildScore(1, 0, 0.1, ['1'], 1) },
            ],
          }]));
          ws.send('42' + JSON.stringify(['commentary:timeline', {
            matchId: MATCH_ID,
            epochMs: Date.now() - 80000,
            events: [{ id: 'c1', ytSeconds: 20, seq: 1, scoredAt: Date.now() - 60000, text: 'Ball 1 single.', audioUrl: `/commentary/${MATCH_ID}/audio.mp3?clip=c1`, matchId: MATCH_ID }],
          }]));
        }
      } catch {}
    });
    ws.send('0{"sid":"eio","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}');
  });

  await page.goto(`/match/${MATCH_ID}/watch`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('iframe[src*="youtube.com/embed"]')).toBeVisible({ timeout: 20000 });
  await expect.poll(() => Boolean(page.frames().find((fr) => fr.url().includes('youtube.com/embed'))), { timeout: 10000 }).toBe(true);

  const setPlayhead = async (sec: number) => {
    const f = page.frames().find((fr) => fr.url().includes('youtube.com/embed'));
    expect(f, `${name} iframe missing`).toBeTruthy();
    await f!.evaluate((t) => {
      (window as any).__t = t;
      window.parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: t } }), '*');
    }, sec);
  };
  const push = (ev: string, data: unknown) => {
    const msg = '42' + JSON.stringify([ev, data]);
    sockets.forEach((ws) => { try { ws.send(msg); } catch {} });
  };

  return { name, context, page, setPlayhead, push, audioUrls, timeReports };
}

test('4-viewer YouTube drift sync (0s, 5s, 10s, 60s behind live)', async ({ browser }) => {
  const [v0, v5, v10, v60] = await Promise.all([
    createViewer(browser, 'Live-0s', 80),
    createViewer(browser, 'Lag-5s', 75),
    createViewer(browser, 'Lag-10s', 70),
    createViewer(browser, 'Lag-60s', 20),
  ]);
  const all = [v0, v5, v10, v60];
  try {
    for (const v of all) {
      await v.setPlayhead(v === v0 ? 80 : v === v5 ? 75 : v === v10 ? 70 : 20);
      await expect(v.page.getByTestId('live-score')).toContainText('1/0', { timeout: 10000 });
    }

    const balls = [
      { yt: 72, score: buildScore(5, 0, 0.2, ['1', '4'], 2), id: 'c2', text: 'Ball 2 four!' },
      { yt: 77, score: buildScore(11, 0, 0.3, ['1', '4', '6'], 3), id: 'c3', text: 'Ball 3 six!' },
      { yt: 80, score: buildScore(11, 1, 0.4, ['1', '4', '6', 'W'], 4), id: 'c4', text: 'Ball 4 wicket!' },
    ];
    for (const b of balls) {
      for (const v of all) {
        v.push('score:event', { matchId: MATCH_ID, ytSeconds: b.yt, scoredAt: Date.now(), score: b.score });
        v.push('commentary:audio', { id: b.id, matchId: MATCH_ID, ytSeconds: b.yt, seq: b.score.seq, scoredAt: Date.now(), text: b.text, audioUrl: `/commentary/${MATCH_ID}/audio.mp3?clip=${b.id}` });
      }
    }

    // Immediate score isolation checks across all 4 drift windows
    await expect(v0.page.getByTestId('live-score')).toContainText('11/1');
    await expect(v5.page.getByTestId('live-score')).toContainText('5/0');
    await expect(v10.page.getByTestId('live-score')).toContainText('1/0');
    await expect(v60.page.getByTestId('live-score')).toContainText('1/0');

    // Commentary spoiler check
    await expect(v60.page.getByText('Ball 4 wicket!')).not.toBeVisible();
    await expect(v10.page.getByText('Ball 2 four!')).not.toBeVisible();

    // Catch-up for 60s lagging viewer
    await v60.setPlayhead(73);
    await expect(v60.page.getByTestId('live-score')).toContainText('5/0');
    await v60.setPlayhead(78);
    await expect(v60.page.getByTestId('live-score')).toContainText('11/0');
    await v60.setPlayhead(81);
    await expect(v60.page.getByTestId('live-score')).toContainText('11/1');

    // Rewind check before ball 1
    await v60.setPlayhead(5);
    await expect(v60.page.getByTestId('live-score')).toContainText('0/0');

    // No viewer may emit stream:time:report
    for (const v of all) expect(v.timeReports, `${v.name} emitted stream:time:report`).toHaveLength(0);
  } finally {
    await Promise.all(all.map((v) => v.context.close()));
  }
});
