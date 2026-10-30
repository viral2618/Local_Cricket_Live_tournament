# GullyCast Admin Flow — AS-IS Audit + Proposed Flow (For Review)

Status: DRAFT v1 — review required before any implementation.
Scope: organiser side (match create → stream → score → highlights → end match) and what users see after.

---

## 1. AS-IS Flow (what actually happens today)

### Step 1 — Create match
- Admin page → Matches tab → form: Team Home name, Team Away name, optional title/venue/date, status defaults `live`.
- `POST /api/matches` inserts `{title: "A vs B", venue, match_date, status: 'live', created_by}`.
- **Teams are not real entities.** `team_home`/`team_away` are parsed from the title with regex `^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)` in every route that reads matches (`matches.ts:44-47,60-63,75-76`). Squad/logo columns attach to the match row, not a team row.
- Logo upload → Cloudinary temp folder → renamed on match PATCH.
- If status `live` → `enqueueNotification(match_started)` fires immediately at creation time (before toss, before stream).

### Step 2 — Add stream
- Streams tab → select match, camera name, optional rtmp key, paste "HLS URL" (in practice the YouTube watch/live URL).
- `POST /api/streams` → `streams` row `{match_id, camera_name, rtmp_key, hls_url, is_active: true}`.
- Viewers: watch page `GET /api/streams/:matchId` → VideoPlayer resolves YouTube URL server-side via `GET /api/streams/yt-proxy` (ytdl-core, picks HLS manifest first).
- `GET /api/streams/health` exists (simple HTTP probe) but is not wired into any auto-status loop in the pages I audited.

### Step 3 — Score the match (Score tab)
- AdminScoreTab: choose match → AI commentator toggle (socket `commentary:toggle`) → ScoreControl console.
- Fresh-match wizard inside ScoreControl (_two wizards, one admin page_):
  1. Toss (winner + bat/bowl) — skipped per-toss into DB-less state.
  2. Playing XI textareas (comma separated) — saved via `PATCH /api/matches/:id/squad`; skip button exists. If squads already saved in DB, this step is skipped.
  3. Openers + opening bowler select (separate screen for innings 1 and 2).
- Ball buttons (0/1/2/3/4/6/W/WD/NB, Box-Cricket free-hit variants) → socket `score:update` with full score object:
  - Server merges, auto-computes CRR/RRR, diffs `lastBalls`, and **only the newly appended ball** is persisted to `ball_history`; `seq`++ drives live UI animations.
  - Wicket → FCM notification (all wickets; special moments like hat-trick/5-fer/milestones via `detectSpecialMoment`).
- There is an older second path `socket score:ball` in `index.ts:507` that adds one ball server-side. ScoreControl does NOT use it (legacy/dead).

### Step 4 — Highlights (YT tracker)
- ScoreControl has a "YT Highlights Tracker" card: admin manually pastes a YouTube Video ID, then presses **"Mark Stream Start Time"** (records `Date.now()` once, on the admin's device).
- Every 4/6/W click emits `highlight:add` with `ytSeconds = floor((clickTime - streamStart))` and label "SIX by <batter>".
- Server `highlight:add` inserts into `highlights` table (with empty video id allowed) and broadcasts `highlight:list`.
- Commentary (if toggled): groq `openai/gpt-oss-20b` 1–2 sentence text → msedge TTS MP3 → **only the latest MP3 is cached in memory per match**, served at `GET /commentary/:matchId/audio.mp3?voice=`; `commentaryBusy` lock drops balls that arrive while generating.

### Step 5 — End match
- "End Match" modal → custom match title → socket `score:reset`:
  1. Snapshot `{score, highlights}` → insert into `match_summaries` (multiple summaries allowed per match row) → emit `highlight:summary`.
  2. **Delete all highlights and ball_history** rows for the match.
  3. Copy video-bearing highlights to `matches.reel_clips` (latest reset overwrites).
  4. Reset in-memory score to fresh default, emit to room.
- **`score:reset` never touches `matches.status`** — the match row stays `live` with a 0/0 score until the admin manually flips status to `completed` in the Matches tab.

### Step 6 — What users see after
- Watch page: derives `matchEnded` purely from live score (inning 2 complete); after a reset it silently looks like a brand-new match.
- Highlights page: feed is now EMPTY for this match (rows deleted at reset); if `matches.status === 'completed'` or score says ended → green banner pushes to Summary page. Stats tiles fall back to highlight counts (also empty post-reset).
- Summary page: `GET /api/summaries/:matchId` + socket `highlight:summary:get` → frozen scorecard + per-summary highlight list. This is the only place past data survives.
- Home "Completed" section: one card per match row with `reel_clips` thumbnails linking to `youtube.com/watch?v=..&t=seconds`, plus a "Reel" button.
- Reel button → `POST /api/reel/compile`:
  - Uses **iframe srcdoc Embed.youtube with start/end times (clipDuration s)** per clip, sequential playback — i.e., a YouTube-embedded reel of the first clip's video, NOT a rendered/merged video.
  - "Reel" button from CompletedMatchesSection instead calls compile → it does no merging: `yt-dlp --get-url` resolves a direct googlevideo URL of the FULL stream (video-only track) and returns `{url}`; no `ytSeconds` applied, no ffmpeg anywhere.
  - Caches: `reel_cache.cloudinary_url` actually stores the **expirable googlevideo URL** and the `HighlightReel` component result is never persisted anywhere despite its schema.

---

## 2. Problems found (ranked)

### Critical
1. **Socket admin actions are unauthenticated.** `score:update`, `score:reset`, `highlight:add`, `stream:reload`, `commentary:*` accept any connected client. Match IDs are public (`GET /api/matches`). Anyone can wipe a live match with a single `score:reset` emit. (`index.ts:390-741`)
2. **Reel feature is a misnomer.** No clip extraction/merge exists: `reel/compile` returns a raw full-videostream URL without timestamps (or ReelButton path returns an embed playlist using only clip #1's video); `ffmpeg`/`fluent-ffmpeg` are declared deps but never imported; `reel_cache` stores short-lived googlevideo URLs, so cached "reels" break within hours; yt-dlp must exist as a server binary (undocumented deployment risk). (`reel.ts`)
3. **Match lifecycle has no state machine.** Create (`status defaults live` → premature "live" on home + instant match_started notification), score:reset (leaves `status 'live'`, score 0/0 → users see a ghost live match), completed (only via manual Matches-tab PATCH, which also re-fires match_started/match_ended notifications).
4. **`score:reset` is destructive.** Highlights + ball_history deleted; only a summary snapshot survives. If the admin resumes the same game after a reset (wrong tournament match), everything except the summary is gone and live history ends at reset.

### High
5. **Server restart mid-match loses everything in memory:** current score (reconstructed only partially from last-ball rows), commentary enable/voice, viewer counts. Ball history survives, aggregates don't. (`matchScores` Map is RAM-only)
6. **Highlight timestamps depend on one manual button.** "Mark stream start" unpressed → every clip `ytSeconds=0`. Missing videoId → highlights save with empty `yt_video_id` (feed shows text-only entries; they're filtered out of reel paths). No editing/backfill UI for wrong timestamps.
7. **`AdminPlaying11Tab` is dead code** — not wired into the tab bar; it also has no save-to-DB button (only "Show Squad" parses locally). Squads are actually fed through the scorer wizard. Duplicate, half-built surface.
8. **Commentary drops balls.** Single `commentaryBusy` lock: during a 4/6/W burst, only the first ball gets commentary; only one MP3 retained (late-joiners hear nothing; no moment queue).

### Medium
9. Stream health is passive: `is_active` toggling and dead-URL cleanup are fully manual; `streams/health` unused.
10. `matches/team_home|away` are UUID FK columns in DB, yet app treats names as text parsed from title — schema drift; renaming a team means editing the title string everywhere.
11. Home "Completed" contract assumes 1 match row = 1 game, while the flow actually reuses one row for many games (multiple summaries). Card count, `reel_clips` overwrite semantics are ambiguous.
12. `detectSpecialMoment` milestone check only runs for `score:ball` (dead path) not `score:update`... actually runs inside `score:update` only for wickets; six/four notifications only fire on the dead `score:ball` path → **users get no six/four notifications in the real path** (only wickets/moments on wickets).

---

## 3. Proposed flow (TO-BE)

### 3.1 Match lifecycle state machine (fixes #3, #4)
```
CREATED ── stream added + score:update ──▶ LIVE ── End Match ──▶ COMPLETED
   │                                          │  (score:reset)
   └─ status 'upcoming' at creation            └─ same match row may re-enter LIVE for the next game
      explicit "Go Live" button
```
- New matches default `upcoming`; "Go Live" is an explicit action (home shows LIVE only then; notification fires on that action, not on create).
- `score:reset` auto-sets `status: 'completed'` + fires `match_ended` notification once; every user page then navigates to Summary (watch/highlights show the completed banner immediately, highlight feed falls back to summary data).
- When the admin starts scoring again on the same row (e.g. next game of the same fixture), first `score:update` flips status back to `live` automatically.
- Decision needed: also keep it possible to run multiple games per row (today's design), or migrate to one-summary-one-results table? Recommend: keep the row-reuse model now, store games in summaries, add a "games played" counter to Completed cards.

### 3.2 Socket authentication (fixes #1)
- On connect, admin sockets send JWT; server verifies and maintains an `adminSocket` set per matchId.
- `score:update`, `score:ball`, `score:reset`, `highlight:add`, `stream:reload`, `commentary:toggle/voice`, `ad:break` required to come from an admin socket for `created_by` = that match. Viewer events (`join:match`, `chat:send` rate-limited, `viewer:join/leave`, `highlight:get`, `highlight:summary:get`) stay open.

### 3.3 Real highlight pipeline (fixes #2, #6)
- Admin pastes the full YouTube URL (input parses video id, accepts both `watch?v=` and `/live/`), validated via ytdl `getInfo` at save time.
- Stream start: keep the one-tap marker, but (a) warn if unset when a 4/6/W is scored, (b) allow ±seconds adjustment in a **clip list editor** shown in the Score tab (table of captured highlights: label, batter, seconds stepper, delete, re-order).
- Reel, redefined (choose one — needs your call):
  - Option A (cheap, keep): embed-based sequential player (already exists) — polish playlist, persist generated playlist to DB instead of nothing.
  - Option B (real reel): server job that downloads via yt-dlp, trims each clip with ffmpeg, concatenates, uploads to Cloudinary, stores URL — honest "Reel button". Background worker + cache keyed by clip set; heavy but real. `fluent-ffmpeg` deps already present.
  - Option C: drop the Completed-section Reel button until B exists (avoid promising a merged video that isn't).

### 3.4 Score durability (fixes #5)
- Persist live `MatchScore` to `matches.live_score` (jsonb) on every `score:update`; server startup seeds RAM from it; commentary enabled/voice persisted per match row.
- Reset keeps a `previous snapshot` on the row for "undo reset last game".

### 3.5 Commentary queue (fixes #8)
- Keep latest-N (say 5) audio buffers per match + short queue: a ball during busy gets queued and spoken after; UI shows a small "replay last 3 moments" list.

### 3.6 Notify parity (fix #12)
- Move six/four/special-moment notification logic into the `score:update` diff path (the real one) and delete the dead `score:ball` handler.

### 3.7 Admin console UX (fix #7)
- Remove dead AdminPlaying11Tab (squads live in the scorer wizard) or wire it in — one place only. Recommend removal.
- New Score tab layout: match picker strip → single "Match console" card with clear subsections: Stream/YT status badge (live? videoId set? start marked?), Toss/Playing XI wizard when fresh, scorer controls, clip editor, End Match.
- Stream health: periodic `streams/health` check by the server (every 60 s while match live) → auto flip `is_active`, admin sees a red/yellow/green dot per camera instead of guessing.

---

## 4. Edge cases to handle explicitly

| # | Edge case | Today | Proposed |
|---|-----------|-------|----------|
| 1 | Admin never marks stream start | all clips at ytSeconds 0 | warn per boundary ball + clip editor fix later |
| 2 | VideoId set AFTER first boundaries | text-only highlights stuck in list | backfill editor: pick text-only highlights, assign videoId + seconds |
| 3 | YT stream ends mid-innings | viewers see broken player until admin intervenes | health checker marks inactive + overlay "stream ended"; admin gets banner to re-add |
| 4 | 4/6/W before stream actually started | offset clips | start marker is a required gate for auto-capture (toggle: capture even without) |
| 5 | Server restart mid-match | score lost, ex-commentary toggle off | live_score persists; commentary state persists |
| 6 | Wedge: reset pressed after doubleheader games reused | old summaries remain (good), status stays live → ghost | status auto completed; next activity auto re-live |
| 7 | Cache expiry of googlevideo URL | broken reel links after hours | Option B uploads to Cloudinary (permanent) or embed playlist (no expiry) |
| 8 | yt-dlp missing on host | compile 500 → dead button | fallback link retained; deployment check at boot |
| 9 | Chat spam / bad words | rate limit only (1/s) | keep; not in this phase |
| 10 | Two admins scoring one match | last write wins, potential diverge | same as today; out of scope (single organiser model) |
| 11 | Match created but never played | shows live forever | created → upcoming → auto-expire badge if no score activity in 12h (display only) |
| 12 | Early End Match before game actually over | summary saved with half score; rows deleted | confirm copy already exists; add second confirm if score state isn't matchOver |

---

## 5. Suggested build order (after your decisions)

1. **P0** socket auth + score:update notification parity + delete dead `score:ball` (small, security).
2. **P1** lifecycle: default `upcoming`, Go Live button, score:reset → completed + auto-re-live, home/watch/highlights to respect it.
3. **P2** durability: live_score persistence + commentary persist + restart seeding.
4. **P3** admin console: clip editor (fix seconds, backfill videoId, delete wrong captures), YT URL input normalizer, remove AdminPlaying11Tab.
5. **P4** stream health checker + badge.
6. **P5** reel decision implementation (B if chosen; otherwise persist embed playlist).

---

## 6. Decisions needed from you

1. Teams as entities? (today: parsed from title text) — recommend *keep parsed* for v1, but rename = title edit; status quo is fragile.
2. Match lifecycle: adopt the `upcoming → live → completed` state machine with auto transitions? (recommend yes)
3. Socket auth: require JWT for admin dangerous actions? (recommend yes, P0)
4. Reel: Option A (embed playlist), B (true ffmpeg compile), or C (hide button until B)? (recommend B as goal — it matches what you sold in UI — but start with A' persisted playlist while B is built?)
5. Keep one row for many games or one row per game? (recommend keep reuse + games counter)
6. AdminPlaying11Tab: delete? (recommend delete)
7. Commentary queue size (latest-N audio): 3? 5?
