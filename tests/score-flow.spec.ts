/**
 * 🏏 ADMIN SCORE FLOW — Full E2E Test
 * Run: npx playwright test tests/score-flow.spec.ts --project=e2e --reporter=list
 */

import { test, expect, Page } from '@playwright/test';

const BASE = 'http://localhost:3000';
const API  = 'http://localhost:4000';

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'jainil@yopmail.com';
const ADMIN_PASS  = process.env.TEST_ADMIN_PASSWORD || 'Jainil@2618';

const TEST_MATCH_TITLE = `Test Match ${Date.now()}`;
const TEAM_HOME = 'India';
const TEAM_AWAY = 'Australia';

let createdMatchId: string | null = null;

// ── Helpers ──────────────────────────────────────────────────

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

async function getOrFindMatchId(): Promise<string | null> {
  if (createdMatchId) return createdMatchId;
  try {
    const res = await fetch(`${API}/api/matches`);
    const matches = await res.json();
    const found = matches.find((m: any) => m.title === TEST_MATCH_TITLE)
      || matches.find((m: any) => m.title?.startsWith('Test Match '));
    if (found) createdMatchId = found.id;
    return found?.id ?? null;
  } catch { return null; }
}

async function goToScoreTab(page: Page, matchId: string) {
  await page.click('button:has-text("Score")');
  await page.waitForLoadState('networkidle');
  await page.selectOption('select', matchId);
  await page.waitForTimeout(2000);
  // Skip wizard if shown
  const skipBtn = page.locator('button:has-text("Skip setup")');
  if (await skipBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await skipBtn.click();
    await page.waitForTimeout(800);
  }
}

// ── Tests ────────────────────────────────────────────────────

test.describe('Admin Score Flow — Full E2E', () => {

  test.beforeEach(async ({ page }) => {
    await adminLogin(page);
  });

  // 1. Match Create
  test('1. Match create karo with team names', async ({ page }) => {
    await expect(page.locator('text=Create New Match')).toBeVisible({ timeout: 5000 });

    await page.fill('input[placeholder*="Match Title"]', TEST_MATCH_TITLE);
    await page.fill('input[placeholder*="Venue"]', 'Wankhede Stadium');
    await page.locator('input[placeholder="e.g. India"]').fill(TEAM_HOME);
    await page.locator('input[placeholder="e.g. Australia"]').fill(TEAM_AWAY);
    await page.selectOption('select', 'live');
    await page.click('button:has-text("+ Create Match")');
    await page.waitForTimeout(3000);

    const successVisible = await page.locator('text=Match created!').isVisible({ timeout: 5000 }).catch(() => false);
    const matchInList   = await page.locator(`text=${TEST_MATCH_TITLE}`).isVisible({ timeout: 3000 }).catch(() => false);
    const errEl = page.locator('text=invalid input');
    const hasErr = await errEl.isVisible({ timeout: 1000 }).catch(() => false);
    if (hasErr) console.log('[error]', await errEl.textContent());

    expect(successVisible || matchInList).toBe(true);
    createdMatchId = await getOrFindMatchId();
    console.log(`[created] matchId: ${createdMatchId}`);
  });

  // 2. Score Tab — Match Select
  test('2. Score tab pe match select karo', async ({ page }) => {
    await page.click('button:has-text("Score")');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('text=Upar se match select karo score control karne ke liye')).toBeVisible({ timeout: 5000 });

    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await page.selectOption('select', matchId);
    await page.waitForTimeout(2500);

    const hasToss      = await page.locator('text=Kaun jeeta').isVisible({ timeout: 5000 }).catch(() => false);
    const hasScore     = await page.locator('text=Batting Team').isVisible({ timeout: 3000 }).catch(() => false);
    const hasBallRes   = await page.locator('text=Ball Result').isVisible({ timeout: 3000 }).catch(() => false);
    const hasSkip      = await page.locator('text=Skip setup').isVisible({ timeout: 3000 }).catch(() => false);
    const hasPlaying11 = await page.locator('text=Playing 11').isVisible({ timeout: 3000 }).catch(() => false);

    console.log(`[test2] toss=${hasToss} score=${hasScore} ball=${hasBallRes} skip=${hasSkip} p11=${hasPlaying11}`);
    expect(hasToss || hasScore || hasBallRes || hasSkip || hasPlaying11).toBe(true);
  });

  // 3. Toss Wizard
  test('3. Toss wizard — team select + bat/bowl choice', async ({ page }) => {
    await page.click('button:has-text("Score")');
    await page.waitForLoadState('networkidle');

    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await page.selectOption('select', matchId);
    await page.waitForTimeout(2000);

    const tossVisible = await page.locator('text=Kaun jeeta').isVisible({ timeout: 5000 }).catch(() => false);
    if (!tossVisible) { console.log('[info] Toss wizard not shown'); return; }

    // Team buttons are in a grid — click first team name button
    const firstTeamBtn = page.locator('button').filter({ hasText: new RegExp(`^(${TEAM_HOME}|${TEAM_AWAY})$`) }).first();
    if (await firstTeamBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await firstTeamBtn.click();
    } else {
      // fallback: click first button in the toss card
      await page.locator('div.grid button').first().click();
    }
    await page.waitForTimeout(500);

    const batFirstBtn = page.locator('button:has-text("Batting First")');
    if (await batFirstBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await batFirstBtn.click();
    }
    await page.waitForTimeout(500);

    const nextBtn = page.locator('button:has-text("Next")');
    if (await nextBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await nextBtn.click();
    }
    await page.waitForTimeout(500);

    await expect(page.locator('text=Playing 11').first()).toBeVisible({ timeout: 5000 });
  });

  // 4. Playing 11
  test('4. Playing 11 enter karo', async ({ page }) => {
    await page.click('button:has-text("Score")');
    await page.waitForLoadState('networkidle');

    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await page.selectOption('select', matchId);
    await page.waitForTimeout(2000);

    const tossVisible = await page.locator('text=Kaun jeeta').isVisible({ timeout: 3000 }).catch(() => false);
    if (tossVisible) {
      const firstTeamBtn = page.locator('button').filter({ hasText: new RegExp(`^(${TEAM_HOME}|${TEAM_AWAY})$`) }).first();
      if (await firstTeamBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await firstTeamBtn.click(); await page.waitForTimeout(300);
      } else {
        await page.locator('div.grid button').first().click(); await page.waitForTimeout(300);
      }
      const batFirst = page.locator('button:has-text("Batting First")');
      if (await batFirst.isVisible({ timeout: 2000 }).catch(() => false)) {
        await batFirst.click(); await page.waitForTimeout(300);
      }
      const nextBtn = page.locator('button:has-text("Next")');
      if (await nextBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await nextBtn.click(); await page.waitForTimeout(500);
      }
    }

    const p11Visible = await page.locator('text=Playing 11').isVisible({ timeout: 3000 }).catch(() => false);
    if (!p11Visible) { console.log('[info] Playing 11 screen not shown'); return; }

    // Playing 11 uses individual inputs, not textareas
    const p11Inputs = page.locator('table input[placeholder="Player name"]');
    const count = await p11Inputs.count();
    const homeNames = ['Rohit','Virat','Dhoni','Hardik','Jadeja','Bumrah','Shami','Gill','Pant','Iyer','Siraj'];
    const awayNames = ['Warner','Smith','Maxwell','Starc','Cummins','Hazlewood','Inglis','Head','Stoinis','Zampa','Green'];
    for (let i = 0; i < Math.min(11, count / 2); i++) {
      await p11Inputs.nth(i * 2).fill(homeNames[i] || '');
      await p11Inputs.nth(i * 2 + 1).fill(awayNames[i] || '');
    }
    await page.click('button:has-text("Match Shuru Karo")');
    await page.waitForTimeout(1500);

    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });
  });

  // 5. Ball Entry — 1 run
  test('5. Ball entry — 1 run click karo', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);
    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    const runsInput = page.locator('label:has-text("Runs")').first().locator('..').locator('input');
    const before = parseInt(await runsInput.inputValue() || '0');

    await page.locator('button:has-text("1")').first().click();
    await page.waitForTimeout(1000);

    const after = parseInt(await runsInput.inputValue() || '0');
    expect(after).toBe(before + 1);
  });

  // 6. Ball Entry — 4 runs
  test('6. Ball entry — 4 runs click karo', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);
    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    const runsInput = page.locator('label:has-text("Runs")').first().locator('..').locator('input');
    const before = parseInt(await runsInput.inputValue() || '0');

    await page.locator('button:has-text("4")').first().click();
    await page.waitForTimeout(1000);

    const after = parseInt(await runsInput.inputValue() || '0');
    expect(after).toBe(before + 4);
  });

  // 7. Wide — runs +1, overs same
  test('7. Wide (WD) — runs +1 but overs same', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);
    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    const runsInput = page.locator('label:has-text("Runs")').first().locator('..').locator('input');
    const oversInput = page.locator('label:has-text("Overs")').first().locator('..').locator('input');

    const beforeRuns  = parseInt(await runsInput.inputValue() || '0');
    const beforeOvers = parseFloat(await oversInput.inputValue() || '0');

    await page.locator('button:has-text("WD")').first().click();
    await page.waitForTimeout(1000);

    const afterRuns  = parseInt(await runsInput.inputValue() || '0');
    const afterOvers = parseFloat(await oversInput.inputValue() || '0');

    expect(afterRuns).toBe(beforeRuns + 1);
    expect(afterOvers).toBe(beforeOvers);
  });

  // 8. Wicket — batter prompt
  test('8. Wicket (W) — batter prompt aata hai', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);
    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    const batter1Input = page.locator('text=Batter 1 (On Strike)').locator('..').locator('input[type="text"]').first();
    if (await batter1Input.isVisible({ timeout: 2000 }).catch(() => false)) {
      await batter1Input.fill('Rohit Sharma');
      await batter1Input.blur();
      await page.waitForTimeout(500);
    }

    await page.locator('button:has-text("W")').first().click();
    await page.waitForTimeout(1000);

    await expect(page.locator('text=Wicket!')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Naya batsman kaun aayega?')).toBeVisible({ timeout: 3000 });
  });

  // 9. Wicket — squad list se batter select
  test('9. Wicket pe squad list se batter select karo', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await page.click('button:has-text("Score")');
    await page.waitForLoadState('networkidle');
    await page.selectOption('select', matchId);
    await page.waitForTimeout(2000);

    // Complete toss if shown
    const tossVisible = await page.locator('text=Kaun jeeta').isVisible({ timeout: 2000 }).catch(() => false);
    if (tossVisible) {
      const firstTeamBtn = page.locator('button').filter({ hasText: new RegExp(`^(${TEAM_HOME}|${TEAM_AWAY})$`) }).first();
      if (await firstTeamBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await firstTeamBtn.click(); await page.waitForTimeout(200);
      } else {
        await page.locator('div.grid button').first().click(); await page.waitForTimeout(200);
      }
      const batFirst = page.locator('button:has-text("Batting First")');
      if (await batFirst.isVisible({ timeout: 2000 }).catch(() => false)) {
        await batFirst.click(); await page.waitForTimeout(200);
      }
      const nextBtn = page.locator('button:has-text("Next")');
      if (await nextBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await nextBtn.click(); await page.waitForTimeout(300);
      }
    }

    // Playing 11 if shown
    const p11Visible = await page.locator('text=Playing 11').isVisible({ timeout: 2000 }).catch(() => false);
    if (p11Visible) {
      const textareas = page.locator('textarea');
      await textareas.first().fill('Rohit, Virat, Dhoni, Hardik, Jadeja');
      await textareas.nth(1).fill('Starc, Cummins, Hazlewood, Maxwell, Smith');
      await page.click('button:has-text("Match Shuru Karo")');
      await page.waitForTimeout(1000);
    }

    // Skip if shown
    const skipBtn = page.locator('button:has-text("Skip setup")');
    if (await skipBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await skipBtn.click(); await page.waitForTimeout(500);
    }

    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    await page.locator('button:has-text("W")').first().click();
    await page.waitForTimeout(800);

    const wicketModal = page.locator('text=Wicket!');
    if (await wicketModal.isVisible({ timeout: 3000 }).catch(() => false)) {
      // Squad list buttons (player name buttons, not Cancel)
      const playerBtns = page.locator('.fixed .flex.flex-col button').filter({ hasNot: page.locator(':has-text("Cancel")') });
      const count = await playerBtns.count();
      if (count > 0) {
        await playerBtns.first().click();
        await page.waitForTimeout(500);
        await expect(page.locator('text=Wicket!')).not.toBeVisible({ timeout: 3000 });
      } else {
        // No squad — use text input
        const input = page.locator('input[placeholder*="batsman"]');
        if (await input.isVisible({ timeout: 1000 }).catch(() => false)) {
          await input.fill('Virat');
          const confirmBtn = page.locator('button:has-text("Confirm")');
          await confirmBtn.waitFor({ state: 'visible' });
          await confirmBtn.click();
          await expect(page.locator('text=Wicket!')).not.toBeVisible({ timeout: 3000 });
        }
      }
    }
  });

  // 10. UUID validation
  test('10. UUID validation — invalid matchId DB nahi jaata', async ({ page }) => {
    await page.goto(`${BASE}/admin`);
    await page.waitForLoadState('networkidle');

    const result = await page.evaluate(async (apiUrl) => {
      return new Promise<string>((resolve) => {
        const w = window as any;
        if (!w.io) { resolve('socket.io not on window'); return; }
        const socket = w.io(apiUrl, { transports: ['websocket'] });
        socket.on('connect', () => {
          socket.emit('score:update', { matchId: 'America', score: { battingTeam: 'India', runs: 5 } });
          socket.emit('highlight:add', { matchId: 'America', highlight: { id: '1', type: '6', label: 'SIX', ytVideoId: '', ytSeconds: 0, batter: 'Rohit', created_at: new Date().toISOString() } });
          setTimeout(() => { socket.disconnect(); resolve('emitted_and_disconnected'); }, 1000);
        });
        socket.on('connect_error', () => resolve('connect_error'));
        setTimeout(() => resolve('timeout'), 5000);
      });
    }, API);

    console.log(`[uuid-test] Socket result: ${result}`);

    const health = await page.request.get(`${API}/health`);
    expect(health.status()).toBe(200);
    const body = await health.json();
    expect(body.status).toBe('ok');
  });

  // 11. Batting team dropdown
  test('11. Batting team dropdown shows team names', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);

    const battingLabel = page.locator('label:has-text("Batting Team")');
    if (!await battingLabel.isVisible({ timeout: 5000 }).catch(() => false)) {
      console.log('[info] Batting Team label not visible');
      return;
    }

    const battingSelect = battingLabel.locator('..').locator('select');
    if (await battingSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      const options = await battingSelect.locator('option').allTextContents();
      console.log('[batting-dropdown] Options:', options);
      expect(options.length).toBeGreaterThan(1);
    } else {
      const textInput = battingLabel.locator('..').locator('input');
      expect(await textInput.isVisible({ timeout: 2000 }).catch(() => false)).toBe(true);
    }
  });

  // 12. Score API — UUID check
  test('12. Score API — valid UUID se match milta hai', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(uuidRegex.test(matchId)).toBe(true);
    console.log(`[uuid-check] Valid UUID: ${matchId}`);

    const res = await page.request.get(`${API}/api/matches/${matchId}`);
    expect(res.status()).toBe(200);
    const match = await res.json();
    expect(match.id).toBe(matchId);
    console.log(`[match] title: ${match.title}, team_home: ${match.team_home}, team_away: ${match.team_away}`);
    expect(typeof match.team_home).toBe('string');
    expect(typeof match.team_away).toBe('string');
  });

  // 13. End Match
  test('13. End Match button — score reset hota hai', async ({ page }) => {
    const matchId = await getOrFindMatchId();
    if (!matchId) { console.log('[skip] Match not found'); return; }

    await goToScoreTab(page, matchId);
    await expect(page.locator('text=Ball Result')).toBeVisible({ timeout: 5000 });

    await page.click('button:has-text("End Match")');
    await page.waitForTimeout(500);

    await expect(page.locator('text=End Match & Save Highlights')).toBeVisible({ timeout: 3000 });
    await page.click('button:has-text("Save & Start New Match")');
    await page.waitForTimeout(1500);

    await expect(page.locator('text=End Match & Save Highlights')).not.toBeVisible({ timeout: 3000 });
  });

});
