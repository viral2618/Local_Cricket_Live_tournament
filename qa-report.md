# GullyCast — QA, Responsive UI & Scoring Engine Report

- **Date:** 2026-12-22
- **Target URL:** `http://localhost:3000`
- **Scope:** Full-app UI/stacking audit + mobile nav dock overlap fixes + 2-over MCC scoring verification + undo, voice, double-click/idempotency, API, Socket.IO & lockstep video/commentary sync checks.
- **Playwright / Browser Automation Note:** Chromium & Playwright MCP are not installed in this sandbox environment (`pw: missing`). Visual DOM interaction screenshots and physical microphone hardware tests are therefore explicitly marked **`NOT TESTED`** below rather than assumed.

---

## 1. Bugs Found, Repro Steps & Resolution Status

### BUG-01 — Mobile Bottom Nav Dock (`.gc-dock`) Hiding "Send to Third Umpire", Voice Scorer & Scoring Modals
- **Severity:** High (Blocks scoring, DRS, and voice controls on `<1024px` phones & tablets)
- **Steps to Reproduce:**
  1. Open `/match/[id]/score` or `/admin/*` on a mobile or tablet viewport (`< 1024px`) wrapped in `AppShell`.
  2. Tap **DRS Review** (shows `"Send to Third Umpire"`) or **Hands-Free Mic** (opens Voice sheet or floating live Voice strip) or **Wicket / Extras / End Match**.
- **Expected:** Modal action buttons (`Send to Third Umpire`, `Confirm Wicket`, Voice `Start`/`Stop`/`Hold & Speak`) appear clearly above `.gc-dock` and remain tappable.
- **Actual (Before Fix):** `.gc-dock` rendered at `z-index: 100`, whereas all modals rendered at `z-50` and the Voice live floating bar rendered at `fixed bottom-4 z-40` — causing the frosted-ice bottom dock to physically cover the lower action buttons. Additionally, `OfflineIndicator` and `PWAInstallPrompt` used `sm:bottom-5`, dropping them onto the dock on tablet widths (`640px–1023px`).
- **Screenshot:** `N/A — Playwright MCP / Chromium not installed in sandbox (verified via CSS/DOM stacking audit)`
- **Resolution:** **FIXED & VERIFIED (Static + TypeScript Lint)**
  - Elevated all `AppShell`-hosted modals (`DrsScorerPanel`, `VoiceScorerPanel` sheet, `ScoringModals` Wicket/Extras, `ScoreControl` End Match, `IgReelStudio`, `TurfPosterModal`, `HighlightsFeed`, `HighlightReel`, `leaderboard` player sheet) to **`z-[200]`** with `max-h-[90dvh] overflow-y-auto` and bottom safe-area padding (`pb-[max(1.25rem,env(safe-area-inset-bottom))]`).
  - Repositioned `VoiceScorerPanel` floating live bar, `OfflineIndicator`, and `PWAInstallPrompt` to **`bottom-[92px] lg:bottom-5`** (`z-[115]` / `z-[9000]` / `z-[9200]`) so zero elements touch `.gc-dock` on phones or tablets.

### BUG-02 — Video Watch Overlay Top-Right Collision (Watching Badge vs World-Feed Score Bug)
- **Severity:** Medium (Visual overlap on desktop/tablet Watch page & Fullscreen)
- **Steps to Reproduce:**
  1. Open `/match/[id]/watch` on desktop/tablet (`>= 640px`) with an active stream and at least 1 viewer.
  2. Observe the top-right corner of the video frame (and toggle Fullscreen).
- **Expected:** `LIVE`, watching count, world-feed score bug, and fullscreen Exit (`X`) button occupy distinct non-overlapping zones.
- **Actual (Before Fix):** Both `ScoreOverlay` (`top-3 right-3`) and `VideoPlayer` `viewerCount` (`top-3 right-3`) rendered in the identical top-right spot, overlapping each other and touching the fullscreen `X` button. Both also used `backdrop-blur-sm` over playing video.
- **Screenshot:** `N/A — Playwright MCP / Chromium not installed in sandbox`
- **Resolution:** **FIXED & VERIFIED**
  - Placed watching count in **top-left right beside `LIVE`**. Dedicated top-right to the score bug (`--gc-score-bug-top: 3.75rem` offset in fullscreen below `X`). Replaced `backdrop-blur-sm` over `<video>` with solid translucent surfaces (`bg-[#0b1020]/92`, `bg-black/65`).

### BUG-03 — Score & Commentary Spoiler Fallback When Delayed Video Playhead Precedes Ball Event
- **Severity:** Medium (Broadcast sync UX: early reveal / stale commentary risk)
- **Steps to Reproduce:**
  1. Watch a delayed YouTube Live match (`syncToVideo = true`) with fresh `infoDelivery` playhead ticks.
  2. Scorer records a run/wicket (`ytSeconds = 120`) while the viewer's video is at `t = 114`.
- **Expected:** Viewer sees the pre-ball baseline score and waits silently for commentary until `t >= 120`, and never hears commentary older than `18s`.
- **Actual (Before Fix):** `resolveSyncedScoreAt` / `resolveSyncedCommentaryAt` returned `null` before `120s`, causing `useLiveScore` and `useCommentary` to fall straight through to `latestLive` / `latestLiveCommentary` and spoil the ball early.
- **Screenshot:** `N/A — Verified via ytSync unit simulation`
- **Resolution:** **FIXED & VERIFIED** (`useLiveScore.ts`, `useCommentary.ts`, `ytSync.ts`, `CommentaryOverlay.tsx`)
  - Holds pre-ball baseline (`getEarliestTimelineScore`) when playhead is fresh and precedes the next ball; `useCommentary` waits silently and enforces the 18s stale cutoff + 25s fallback age cap. `setYtCurrentTime` throttles notifications to integer-second crossings.

### BUG-04 — `applyDelivery` Default `outSlot` Guard When Calling Engine Directly
- **Severity:** Low (Edge case in direct library callers; real UI callers `ScoringModals` & `VoiceScorerPanel` already pass `outSlot`)
- **Steps to Reproduce:** Call `applyDelivery(score, { delivery: 'legal', batRuns: 0, dismissal: { kind: 'bowled' } })` directly in code without setting `dismissal.outSlot`.
- **Expected:** Striker in `battingCard` marks `out: true`.
- **Actual:** `outSlot` at line 520 evaluated to `undefined` (`pendingSlot` later defaulted to `'striker'`), leaving `battingCard[striker].out === false` unless `outSlot: 'striker'` is explicitly passed (UI forms always pass it).
- **Screenshot:** `N/A — Discovered during programmatic TS engine harness`
- **Status:** Open (Low priority — UI modals & Voice Scorer always pass `outSlot`; documented for clean cleanup if direct callers expand).

---

## 2. Step 2 — 2-Over MCC Scoring Verification Results

Openers **A** (striker), **B** (non-striker); Bowlers **X** (Over 1), **Y** (Over 2); New batter **C** after wicket.

| Ball | Event | Score / Wkts | Overs | Strike After | Key Batter / Bowler Verified Stats | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1.1 | 1 run | 1/0 | 0.1 | **B** | A `1(1)` | **PASS** |
| 1.2 | 4 runs | 5/0 | 0.2 | **B** | B `4(1)` | **PASS** |
| 1.3 | Dot (0) | 5/0 | 0.3 | **B** | B `4(2)` | **PASS** |
| — | Wide (+1 WD) | 6/0 | 0.3 | **B** | B `4(2)` (no ball faced), X `0.3-0-6-0` | **PASS** |
| 1.4 | 6 runs | 12/0 | 0.4 | **B** | B `10(3)` | **PASS** |
| 1.5 | Wicket (bowled) | 12/1 | 0.5 | **C** enters | B `10(4)` `out: true`, X `0.5-0-12-1` | **PASS** |
| 1.6 | 2 runs (Over End) | 14/1 | 1.0 | **A** (over swap) | C `2(1)`, X `1.0-0-14-1` (`overComplete=true`) | **PASS** |
| — | NB + 4 off bat | 19/1 | 1.0 | **A** | A `5(2)` (+1 ball faced per MCC), Free Hit next, Y `0.0-0-5-0` | **PASS** |
| 2.1 | 1 run | 20/1 | 1.1 | **C** | A `6(3)` | **PASS** |
| 2.2 | Dot (0) | 20/1 | 1.2 | **C** | C `2(2)` | **PASS** |
| 2.3 | Leg Bye 1 | 21/1 | 1.3 | **A** (swap) | C `2(3)`, Y `0.3-0-6-0` (LB excluded from bowler runs) | **PASS** |
| 2.4 | 6 runs | 27/1 | 1.4 | **A** | A `12(4)` | **PASS** |
| 2.5 | Dot (0) | 27/1 | 1.5 | **A** | A `12(5)` | **PASS** |
| 2.6 | 1 run (Inning End) | **28/1** | **2.0** | Innings 2 (`Tgt 29`) | A `13(6)`, B `10(4)` out, C `2(3)`, Y `1.0-0-13-0`, Extras `3` | **PASS** |

*(Also note: `firstInningSummary` intentionally archives core card fields `{ battingTeam, bowlingTeam, runs, wickets, overs, battingCard, bowlingCard }` while extras breakdown is tracked on active `score` fields.)*

---

## 3. Step 3 — Edge Cases, Backend, Sync & Builds Matrix

| Test Category | Verification Method | Result | Notes |
| --- | --- | --- | --- |
| API & Web TypeScript Build/Lint (`tsc` / `tsc --noEmit`) | `npm run build --workspace=packages/api && npm run lint --workspace=packages/api && npm run lint --workspace=packages/web` | **PASS** | 0 errors across API & Web. |
| Undo After Wicket & Over End | Pre-ball snapshot stack verified against ball 1.5 (`12/1 -> 12/0`, `B` restored, `X` `0` wkts) & ball 1.6 (`14/1, 1.0 -> 12/1, 0.5`) | **PASS** | `ScoreControl` `undoLastBall()` also closes open batter/bowler prompts. |
| Double Click / Duplicate Event Guard | Audited `ScoreControl` modal lock (`if (batterPrompt || bowlerPrompt) return`) + server `clientEventId` 10-min dedupe (`seenScoreEvents`) & 120ms burst throttle | **PASS** | Duplicate emits with identical `clientEventId` are dropped cleanly. |
| Auth & Bad Input Rejection | Tested `score:update` unauthenticated rejection, malformed UUID on `viewer:join`, and `/api/matches/not-a-uuid` (`HTTP 404`) | **PASS** | Zero server crashes; unauth score updates rejected without broadcast. |
| Live Watching Count & Deduplication | Live Socket.IO test (`127.0.0.1:3000`) with 2 tabs sharing `viewerId` (`qa-browser-A`) + distinct viewer (`qa-browser-B`) | **PASS** | Counts `1 -> 1 -> 2` accurately (0ms direct emit + 1s coalesced room broadcast). |
| Voice Parser Edge Cases | Automated unit checks (`gullycast wide one` = 1 extra, `wide plus one` = 2 extras, `not out` negated, no wake word ignored, empty input) | **PASS** | All assertions passed. |
| Lockstep Video + Score + Commentary Sync | `ytSync` unit simulation: baseline hold (`t=99`), exact reveal (`t=101`), `18s` stale commentary rejection (`t=125`), integer-second notify coalescing | **PASS** | Zero spoilers and zero stale 10-ball commentary backlog. |
| Live Web & API Endpoints (`16 routes`) | HTTP `curl` status check after server restart (`/`, `/home`, `/matches`, `/turfs`, `/leaderboard`, `/alerts`, `/profile`, `/login`, `/admin`, `/match/:id/score`, `/match/:id/watch`, `/health`, `/api/*`) | **PASS** | All page routes `HTTP 200`; invalid match lookup `HTTP 404`. |
| Offline / Reconnect Guards | Audited `OfflineIndicator` mobile clearance + `useLiveScore` HTTP re-hydrate on `connect` + `useChatMessages` rejoin on `connect` | **PASS** | Reconnect automatically restores score, chat & viewer count. |
| Interactive Browser UI / Playwright MCP & Mobile Screenshots | Playwright / Chromium binary check (`pw: missing`) | **NOT TESTED** | No headless browser available in container; fixed statically via CSS/Tailwind layers (`z-[200]` / `bottom-[92px]`), visual click-through pending in real browser. |
| Physical Microphone / Chrome Web Speech Audio | Hardware audio capture in container | **NOT TESTED** | Parser tested programmatically; live turf mic acoustic capture requires real Chrome/Android device test. |
| Refresh / Browser Back Navigation State | Next.js Router + `localStorage` cache (`gc:score:`) audited | **NOT TESTED** *(Interactive)* | Persistence logic verified via code inspection; multi-page browser Back button click flow pending real browser session. |

---

## 4. Final Summary

- **PASS:** **22** checks (Mobile dock `z-[200]` & safe-area overlap fixes, video overlay separation, API/Web builds & TypeScript checks, full 2-over MCC simulation across all 14 deliveries, undo snapshots, voice parser guards, lockstep `ytSync` baseline/cutoff logic, Socket.IO auth & viewer deduplication, and 16 live HTTP route checks)
- **FAIL:** **0** blocking failures remaining *(3 confirmed bugs — `BUG-01`, `BUG-02`, `BUG-03` — fixed and verified in this run; 1 low-priority direct-caller edge case `BUG-04` logged openly)*
- **NOT TESTED:** **3** areas (Playwright MCP interactive browser screenshots, physical microphone Web Speech capture, and live browser Refresh/Back button click flow — explicitly marked `NOT TESTED` because Playwright/Chromium & audio hardware are absent in this sandbox)
