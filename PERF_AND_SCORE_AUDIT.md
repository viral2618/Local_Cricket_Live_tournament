# GullyCast — Performance, Score Loading, UI & Lockstep Sync Audit

Date: 2026-12-22

## 1. Lockstep Sync Guarantee: Video + Tap/Voice Score + Commentary

All three live streams share a **single server-authoritative `ytSeconds` clock** so viewers never see the score ahead of the ball, video ahead of the score, or commentary from 10 balls ago.

| Layer | Clock / Contract | Failure Mode Prevented |
| --- | --- | --- |
| **Tap & Voice Scoring** (`applyDelivery` → `score:update`) | Both Tap buttons and Voice commands feed the exact same `score:update` socket pipeline and are stamped once on the server with integer `ytSeconds` (epoch-based). | Zero drift or mismatch between Tap and Voice scores. |
| **Live Score Overlay** (`useLiveScore.ts` + `ytSync.ts`) | Binary search (`resolveSyncedScoreAt`) uses strict `ev.ytSeconds <= t` (no early-reveal window). Server records a pre-ball `baselineEvent` at `ytSeconds - 1`. When the playhead `t` is fresh and earlier than the next ball, the hook holds the pre-ball baseline (`getEarliestTimelineScore`) instead of jumping to `latestLive`. | Zero score spoilers on delayed YouTube Live streams; no blank/spinner gap on mid-match joins. |
| **AI Commentary Audio & Ticker** (`packages/api/src/index.ts` + `useCommentary.ts` + `CommentaryOverlay.tsx`) | Server stamps commentary with `cYtSeconds = scoreEvent.ytSeconds` (the **ball** timestamp, never the TTS finish timestamp). When `t` is fresh, commentary waits silently if `resolveSyncedCommentaryAt(t)` is `null`, fires on the exact second `ev.ytSeconds <= t`, and **drops clips older than 18s** (`t - ev.ytSeconds > 18`). `CommentaryOverlay` interrupts the previous clip and deduplicates replays via `lastPlayedKeyRef`. | Never spoils commentary before the ball happens on video; never queues or plays 10-ball-old commentary after buffering or seeking. |
| **Playhead Freshness Fallback** (`isYtPlayheadFresh(matchId, 4500)`) | If the YouTube iframe pauses or stops emitting `currentTime` ticks for >4.5s, score gracefully falls back to `latestLive` and commentary only falls back if `scoredAt` age `<= 25s`. Non-YT streams (HLS/MJPEG) emit directly in real time. | Paused/blocked players never freeze the scoreboard forever and never blast stale commentary on resume. |
| **Multi-Camera Unified Timeline** (`VideoPlayer.tsx`) | Per-camera `rawTime + activeOffsetRef.current` maps every angle onto the same `ytSeconds` match clock. | Switching cameras keeps score and commentary aligned to the exact same ball. |

## 2. Root Causes Found & Fixed

### A. Fresh-Match Score Stuck on Infinite Loading Spinner
- **File:** `packages/web/hooks/useLiveScore.ts`
- **Cause:** `hydrateHttp()` and `apply()` blocked valid fresh `0/0` scores via `isMeaningfulScore()`, leaving `ScoreControl` spinning forever and Home Hero stuck on `"Picking up the live feed"`.
- **Fix:** Allow fresh `0/0` scores to commit via `allowBlank: !isMeaningfulScore(latestLive)` while still strictly preventing blank scores from overwriting real in-progress scores. Blank snapshots are never written to `localStorage`.

### B. Score & Commentary Spoiler Leak on Fresh Delayed Playhead
- **Files:** `packages/web/hooks/useLiveScore.ts`, `packages/web/hooks/useCommentary.ts`, `packages/web/lib/ytSync.ts`
- **Cause:** When the YouTube playhead `t` was fresh and earlier than a newly scored ball's `ytSeconds`, `resolveSynced*At(matchId, t)` returned `null` and both hooks fell straight through to `latestLive` / `latestLiveCommentary` — spoiling the ball before it appeared on video.
- **Fix:** Hold the pre-ball baseline score in `useLiveScore` and wait silently in `useCommentary` whenever playhead `t` is fresh and timeline is populated. Only use live fallback when playhead is unavailable/stale (and cap commentary fallback age at `25s`).

### C. Top-Right Video Overlay Collision (Score Bug vs Watching Count vs Fullscreen Exit)
- **Files:** `packages/web/components/VideoPlayer.tsx`, `packages/web/components/ScoreOverlay.tsx`
- **Cause:** `ScoreOverlay` desktop/tablet score bug (`top-3 right-3`) collided directly with the Hotstar-style `viewerCount` badge (`top-3 right-3`) and fullscreen Exit/Rotate buttons.
- **Fix:** Moved `viewerCount` to the **top-left** right beside the `LIVE` chip on YouTube (and `top-3 left-3` on non-YT). Top-right is strictly dedicated to the world-feed score bug (`ScoreOverlay`), and in fullscreen `--gc-score-bug-top: 3.75rem` nudges the score bug cleanly below the Exit button across mobile, tablet, and desktop.

## 3. EC2, Network, GPU & Animation Performance Optimizations

| Area | Before | After | Impact |
| --- | --- | --- | --- |
| `ytSync` playhead notifications (`ytSync.ts`) | Fired listeners on every ~250ms `infoDelivery` tick | Fires only when `Math.floor(prev) !== Math.floor(seconds)` (or seek `> 1s`) | ~75% less subscriber/React churn with zero accuracy loss (server `ytSeconds` is integer seconds). |
| GPU blur over 60fps video (`VideoPlayer.tsx`, `ScoreOverlay.tsx`) | `backdrop-blur-md`/`sm` on score bug, viewer badge, and watermark | Solid translucent dark glass (`bg-black/65`, `bg-black/85`, `bg-[#0b1020]/92`) | Eliminates expensive per-frame GPU compositor readbacks on mid/low-end phones and tablets. |
| Socket.IO heartbeat (`packages/api/src/index.ts`) | `pingInterval: 5000, pingTimeout: 10000` | `pingInterval: 10000, pingTimeout: 15000` | 50% fewer keepalive packets, lower battery drain, fewer false disconnects on turf 4G/5G (`pagehide`/`beforeunload` still clears instantly). |
| Viewer-count fan-out (`packages/api/src/index.ts`) | Broadcast on every single join/leave | Per-match **1s coalesced** room broadcast + **0ms direct emit** to joining viewer | Prevents O(N²) broadcast storms during viral last-over spikes (10–50× less fan-out). |
| Home re-renders (`useAllLiveScores.ts`) | New object reference on every viewer update | Shallow-equality / same-value short-circuit | Prevents unnecessary `/home` re-renders when counts are unchanged. |
| Background tab timer (`useLiveScore.ts`) | 2s `freshnessTimer` ran while tab was hidden | Guarded with `if (document.hidden) return;` | Zero background wakeups when phone is locked or backgrounded. |
| RSC prefetch error (`packages/web/app/home/page.tsx`) | Dynamic `/match/:id/watch` links prefetched automatically | `prefetch={false}` on dynamic watch rows | Stops aborted WebKit/Safari `Failed to fetch RSC payload` console errors. |
| Commentary replay jitter (`CommentaryOverlay.tsx`) | Could restart identical clip audio on re-render | `lastPlayedKeyRef` deduplication | Smooth uninterrupted commentary playback. |

## 4. UI & Scope Verification

- **Watching count deduplication:** Persistent `viewerId` (`localStorage`) + reverse socket index (`socketViewerEntries`). Two tabs from one browser count as `1`.
- **Watch page video layout:** `[LIVE] [eye X watching] · Cam Label` at top-left, world-feed score bug at top-right (auto-offset below fullscreen `X`), GullyCast Live badge at bottom-right. Zero overlap on mobile, tablet, desktop, and fullscreen.
- **Home page layout:** Live matches sorted by highest watching count first (stable tie-breaker); watching count rendered inline **only** on the big Hero card — never on `"Also live"` rows or smaller cards.

## 5. Verification Results

- `packages/api` build (`tsc`): **0 errors**
- `packages/web` lint (`tsc --noEmit`): **0 errors**
- Lockstep sync simulation (`ytSync`: strict `<= t` score reveal, baseline hold before ball, exact `ytSeconds` commentary reveal, 18s stale-commentary cutoff, integer-second notify coalescing): verified via `tsx`.
- Voice parser & shared `applyDelivery` engine: **18 / 18** edge cases passed; `4, 6, WD, NB+4, 1, 0, 2, W` -> **19/1, 1.0 ov, CRR 19, overComplete=true, wicketFell=true**.
- Live routes `/health`, `/home`, `/match/:id/score`, `/match/:id/watch`: **HTTP 200**.

## 6. Watch Items / Future Scale Notes

- Keep **Voice Scorer (Web Speech API)** and **Motion/Zone lab** 100% client-side (0% EC2 CPU load).
- Do not re-add `backdrop-blur-*` directly over `<video>`/`<iframe>` elements.
- For `> 2,000` concurrent viewers on a single match across multiple EC2 nodes, migrate `matchViewers` to Redis Sets with Socket.IO Redis adapter.
- If a commentary TTS render ever takes >12s on slow upstream networks while viewers are only 8–10s behind live, consider firing a quick instant text-only commentary banner first and attaching audio when ready (current 18s stale cutoff already guarantees old audio never plays late).
