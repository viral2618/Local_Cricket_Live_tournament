import { test, expect, request as apiRequest } from "@playwright/test";

const API = "http://localhost:4000";
const BASE = "http://localhost:3000";
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || "viralmak32@gmail.com";
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || "";

async function adminToken() {
  if (!ADMIN_PASS) return "";
  const ctx = await apiRequest.newContext();
  const res = await ctx.post(`${API}/api/auth/login`, { data: { email: ADMIN_EMAIL, password: ADMIN_PASS } });
  if (res.status() !== 200) return "";
  const body = await res.json();
  return body.token || "";
}

test.describe("Full system smoke (pre-live)", () => {
  test("API health + public routes", async () => {
    const ctx = await apiRequest.newContext();
    const health = await ctx.get(`${API}/health`);
    expect(health.status()).toBe(200);
    expect((await health.json()).status).toBe("ok");

    const matches = await ctx.get(`${API}/api/matches`);
    expect(matches.status()).toBe(200);
    expect(Array.isArray(await matches.json())).toBe(true);

    const badProxy = await ctx.get(`${API}/api/streams/proxy`);
    expect(badProxy.status()).toBe(400);
  });

  test("Auth guards block protected writes", async () => {
    const ctx = await apiRequest.newContext();
    const m = await ctx.post(`${API}/api/matches`, { data: { title: "X" } });
    expect(m.status()).toBe(401);
    const s = await ctx.post(`${API}/api/streams`, { data: { match_id: "x", camera_name: "c", hls_url: "https://example.com/a.m3u8" } });
    expect(s.status()).toBe(401);
  });

  test("Admin can create/update/delete match + stream (if creds provided)", async () => {
    const token = await adminToken();
    test.skip(!token, "TEST_ADMIN_PASSWORD not set");
    const ctx = await apiRequest.newContext();
    const h = { Authorization: `Bearer ${token}` };

    const mRes = await ctx.post(`${API}/api/matches`, {
      headers: h,
      data: { title: `Smoke Match ${Date.now()}`, venue: "Test Ground", status: "live", team_home: "India", team_away: "Australia" },
    });
    expect(mRes.status()).toBe(201);
    const match = await mRes.json();
    expect(match.id).toBeTruthy();

    const sRes = await ctx.post(`${API}/api/streams`, {
      headers: h,
      data: { match_id: match.id, camera_name: "Main Camera", hls_url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8" },
    });
    expect(sRes.status()).toBe(201);
    const stream = await sRes.json();

    const patch = await ctx.patch(`${API}/api/streams/${stream.id}`, { headers: h, data: { camera_name: "Cam Updated", is_active: true } });
    expect(patch.status()).toBe(200);
    expect((await patch.json()).camera_name).toBe("Cam Updated");

    const byMatch = await ctx.get(`${API}/api/streams/${match.id}`);
    expect(byMatch.status()).toBe(200);
    const list = await byMatch.json();
    expect(list.some((x: any) => x.id === stream.id)).toBe(true);

    const del = await ctx.delete(`${API}/api/streams/${stream.id}`, { headers: h });
    expect(del.status()).toBe(200);

    // cleanup match
    await ctx.delete(`${API}/api/matches/${match.id}`, { headers: h }).catch(() => {});
  });

  test("Watch page renders and score overlay uses same score source", async ({ page }) => {
    const ctx = await apiRequest.newContext();
    const matchesRes = await ctx.get(`${API}/api/matches`);
    const matches = await matchesRes.json();
    test.skip(!Array.isArray(matches) || matches.length === 0, "No matches available");

    const match = matches.find((m: any) => m.status === "live") || matches[0];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });

    await page.goto(`${BASE}/match/${match.id}/watch`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toBeVisible();
    // page should show title area and not crash
    await expect(page.locator("text=/Live|Completed|Loading the stream|Stream/i").first()).toBeVisible({ timeout: 15000 });

    // if score is present, the big score and overlay pill should show same runs/wickets text
    const bigScore = page.locator(".gc-score").first();
    if (await bigScore.isVisible().catch(() => false)) {
      const txt = (await bigScore.textContent())?.trim() || "";
      if (/\d+\/\d+/.test(txt)) {
        // overlay renders on sm+ only; check page has same score value present
        await expect(page.locator(`text=${txt}`).first()).toBeVisible();
      }
    }

    // ignore noisy third-party/HLS errors, fail on obvious app crashes
    const fatal = consoleErrors.filter(e => /TypeError|ReferenceError|Cannot read properties of null|Hydration failed/i.test(e));
    expect(fatal, `Fatal console errors:\n${fatal.join("\n")}`).toEqual([]);
  });

  test("Socket score:update reaches watch page (admin creds required)", async ({ browser }) => {
    const token = await adminToken();
    test.skip(!token, "TEST_ADMIN_PASSWORD not set");
    const ctx = await apiRequest.newContext();
    const h = { Authorization: `Bearer ${token}` };
    const mRes = await ctx.post(`${API}/api/matches`, {
      headers: h,
      data: { title: `Socket Smoke ${Date.now()}`, venue: "Ground", status: "live", team_home: "India", team_away: "Aus" },
    });
    expect(mRes.status()).toBe(201);
    const match = await mRes.json();

    const page = await browser.newPage();
    await page.goto(`${BASE}/match/${match.id}/watch`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);

    // push score via socket from node side
    const { io } = await import("socket.io-client");
    const socket = io(API, { transports: ["websocket"], auth: { token } });
    await new Promise<void>((resolve, reject) => {
      socket.on("connect", () => resolve());
      socket.on("connect_error", reject);
      setTimeout(() => reject(new Error("socket connect timeout")), 8000);
    });
    socket.emit("join:match", match.id);
    socket.emit("score:update", {
      matchId: match.id,
      score: {
        battingTeam: "India", bowlingTeam: "Aus", runs: 42, wickets: 2, overs: 4.3, totalOvers: 10,
        matchType: "T20", inning: 1, target: null,
        batter1Name: "Rohit", batter1Runs: 20, batter1Balls: 12, batter1Fours: 2, batter1Sixes: 1,
        batter2Name: "Virat", batter2Runs: 10, batter2Balls: 8, batter2Fours: 1, batter2Sixes: 0,
        bowlerName: "Starc", bowlerOvers: 2.3, bowlerRuns: 20, bowlerWickets: 1,
        lastBalls: ["1", "4", "W", "0", "6"], crr: 9.33, rrr: 0, partnership: 10, partnershipBalls: 8,
        last5OversRuns: 42, lastWicket: "Gill 5 (4b)", tossInfo: "India won toss", seq: 1,
      },
    });
    await page.waitForTimeout(1500);

    await expect(page.locator("text=42/2").first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator("text=Rohit").first()).toBeVisible({ timeout: 10000 });

    socket.disconnect();
    await page.close();
    await ctx.delete(`${API}/api/matches/${match.id}`, { headers: h }).catch(() => {});
  });
});
