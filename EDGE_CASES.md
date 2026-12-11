# GullyCast — Edge Cases & Risk Audit

Scope: code review of `packages/api`, `packages/web`, `packages/mobile`, schema/migrations, and deploy/streaming configs. Focus is practical break/failure cases (UI, logic, realtime, data, security, ops).

## 1) UI edge cases

### Web
- **Stale/partial match title parsing**: team names are parsed from `title` with regex (`Team A vs Team B`) in multiple places (`packages/api/src/routes/matches.ts:56`, `packages/web/app/match/[id]/watch/page.tsx:158`). Titles like `Final`, `Team A v Team B`, extra separators, or renamed teams render wrong team labels/avatars.
- **Empty states vs loading states**: if stream/match fetch fails, watch page falls back to demo streams (`watch/page.tsx:39-56`, `81-95`) which can confuse users into thinking a real stream is live.
- **Ad break persistence mismatch**: ad break state is cached in `sessionStorage` (`watch/page.tsx:67-79`) but only cleared on `ad:break` event; missed socket event/reconnect can leave stale “ad running” overlay.
- **Score overlay event loss/dup behavior**: overlay triggers on `seq` changes (`packages/web/components/ScoreOverlay.tsx:161-189`). Missed seq (out-of-order/reconnect) skips animation; rapid duplicate emits can retrigger same event.
- **Viewer count drift**: viewer count is socket-room based (`api/src/index.ts:500-516`), not unique users; multi-tab/mobile reconnects inflate/deflate counts and can briefly flicker.
- **Long names / overflow**: batter/bowler/team/venue/chat names are only lightly constrained in places; long unicode/emoji strings can overflow pills/cards/scoreboard.
- **Mobile/desktop layout split**: chat/score tabs are rendered differently by breakpoint (`watch/page.tsx:200-235`); state can feel inconsistent when resizing/orientation changes.
- **Watch page when stream disabled/offline**: `WatchVideoSection` receives `streaming_enabled`; edge cases where stream URL exists but `streaming_enabled` is false (or vice versa) create conflicting UI.
- **Mobile dead-end tabs**: mobile match screen has placeholder/inert Highlights/Play-by areas (noted in `FEATURES_AND_UI.md`) — user taps produce no outcome.

### Mobile
- **Auth hydration race**: guarded routes depend on persisted auth hydration; slow storage restore can flash login/onboarding then redirect.
- **Keyboard/safe-area overlap**: chat/login/score forms on small devices can obscure inputs or CTA buttons.
- **Offline/poor network UX**: API/socket failures need explicit retry states; silent failures lead to “empty” screens.
- **Notification deep-link edge**: tap on stale/removed match ID should land on a safe “match not found” state, not broken screen.
- **Double-header / nav mismatch risk**: custom headers plus navigator headers can duplicate or hide actions on some screens.

## 2) Logical / scoring edge cases

- **In-memory score is source of live truth**: `matchScores` is RAM only (`api/src/index.ts:425`), persisted partially to `matches.live_score` (`persistLiveScore`). Process restart between updates can lose latest balls/over state not yet persisted.
- **Ball legality math is easy to desync**: overs/CRR/RRR/ball count are manually maintained (`api/src/index.ts:548-575`, `packages/web/lib/scoring.ts:131-260`). Edge cases: NB/WD/free-hit combos, over rollback/undo, editing overs manually after balls bowled.
- **Undo/redo boundaries**: `ScoreControl` uses local `undoStack` (`ScoreControl.tsx:346-372`). Undo is UI-local only; refresh/reconnect/multi-admin loses undo history and can conflict with server state.
- **Two scorers/admins racing**: no server-side version/lock on `score:update`; last write wins, causing lost balls, wrong seq, wrong batter/bowler.
- **Wicket cap / innings transitions**: engine caps wickets at 10 (`WICKET_CAP`) and auto-switches innings on all-out/overs/target (`scoring.ts:231-258`). Edge cases: super over, retired hurt, all-out before 10 (short teams), D/L or reduced overs mid-innings.
- **Target/inning-2 rules**: target set as `firstInningRuns + 1` (`scoring.ts:239-255`). Ties, abandoned match, DLS revised target, or manual target edits are not modeled.
- **Over-complete but bowler/batter not selected**: prompts are UI-driven (`ScoreControl.tsx` around batter/bowler prompt blocks). If admin ignores prompt or disconnects, next ball may be recorded with stale bowler/batter.
- **Manual field edits bypass event semantics**: `field()` pushes arbitrary partials (`ScoreControl.tsx:374-383`); admins can set impossible states (runs < sum? overs > totalOvers, wickets 11, inning 2 with null target, negative values via manual payload).
- **Ball history persistence only on `lastBalls` change**: ball_history insert/notification/commentary trigger depends on lastBalls diff (`api/src/index.ts:583-709`). Manual corrections that don’t change lastBalls won’t be auditable; corrections that do can append misleading history.
- **Commentary/highlight triggers tied to scoring path**: commentary is fired in `score:update` when lastBalls changes (`api/src/index.ts:623-667`). Direct manual score edits may generate odd commentary or miss context.
- **Special-moment detection edge cases**: hat-trick/5-wicket/milestone checks (`api/src/index.ts:274-329`) assume linear ball feed and correct batter/bowler names; edits/undos can produce false positives or miss moments.
- **Match lifecycle auto-flip**: first scoring after create/end auto-marks live (`api/src/index.ts:599-612`); reset marks completed (`api/src/index.ts:952-958`). Edge case: accidental ball during setup flips status publicly.
- **Viewer-side score sync mode**: YT sync mode sends timeline/epoch and suppresses immediate live flash (`join:match` in `api/src/index.ts:468-499`, client hook `useLiveScore`). Wrong epoch/server time drift causes score appearing early/late vs video.

## 3) Realtime / socket edge cases

- **No socket authentication/authorization for mutating events**: socket accepts admin actions based on socket data/DB checks after join, but there is no explicit JWT handshake gate on connection; event-level checks exist for some actions but are easy to miss/regress (`api/src/index.ts:700+` has checks, but surface is large). Any auth bug becomes full score tampering.
- **Room join/listener duplication**: multiple components can emit `join:match`/`viewer:join`; code guards chat history with `joinedMatches` Set (`api/src/index.ts:449, 479-489`) but other side effects (timeline/score emits) still run per join.
- **Reconnect replay**: reconnect sends score + timeline + history; clients must de-dup by `seq`/ids. Missing de-dup causes repeated overlays/chat duplicates.
- **Rate limiting minimal**: chat has 1 msg/sec per socket (`api/src/index.ts:529-547`), but score/highlight/stream events have no equivalent throttling.
- **Out-of-order packets / clock skew**: `score:event` carries `ytSeconds/scoredAt` and epoch logic; server/client clock skew breaks YT-sync alignment.
- **Disconnect cleanup**: viewer count is cleaned on `disconnect` (`api/src/index.ts:1314+` region). Abrupt server restarts lose in-memory viewer/chat/score maps.
- **Cross-instance scaling break**: all state is in-memory (scores, chatHistory, highlights, summaries, viewers, commentary caches). Multiple API replicas without shared adapter/store cause split-brain.
- **Large rooms**: highlight/summary lists and chat history are bounded (100/200), but repeated emits to big rooms can spike CPU on single Railway instance.

## 4) Auth / authorization / security edge cases

- **Hardcoded secrets in repo scripts**: `packages/api/migrate_created_by.ts` and `packages/api/seed.ts` contain hardcoded Supabase service-role key; `.env.example` contains leaked Groq key note. Git history exposure risk.
- **Verification URL leakage**: register/resend returns `verifyUrl` in API response (`routes/auth.ts:100-107`, `163-168`) and logs it in dev; this weakens email ownership verification.
- **Publicly callable sensitive endpoints**: `/api/notifications/test` is public and can broadcast push (`routes/notifications.ts:61-75`); highlight POST is public (`routes/highlights.ts:61-97`); reel compile/stream endpoints are public and expensive (`routes/reel.ts`).
- **CORS/proxy trust edges**: stream proxy allows any http/https URL (`routes/stream.ts:63-104`) -> SSRF/internal-network probing risk; CORS allows `*.vercel.app` in production (`index.ts:129`).
- **JWT/session behavior**: no refresh/revocation/blacklist; logout only clears FCM tokens (`routes/auth.ts:220-225`). Stolen token remains valid until expiry (10d).
- **Role/ownership inconsistencies**: some resources are scoped to `created_by` (matches/ads), others are not fully scoped (streams/turfs/score socket actions rely on checks that must stay consistent). `adminOnly` exists but is not widely used (`middleware/auth.ts`).
- **CSRF middleware dead**: `middleware/csrf.ts` is not mounted. Cookie-based flows would be at risk (current JWT header model is safer, but middleware drift is dangerous).
- **Input validation gaps**: many endpoints trust body fields (length/type/range) beyond basic checks; socket payloads can carry oversized/invalid values.
- **File upload validation**: uploads rely on multer size + sharp processing; missing MIME/signature allowlist and filename/content policy can cause abusive uploads.
- **Supabase RLS permissive**: schema enables RLS but policies are broad (`USING (true)`); security depends on API layer correctness.

## 5) Media / streaming / highlight edge cases

- **YouTube extraction fragility**: `ytdl-core`/`yt-dlp` can break due to YouTube changes, region/IP blocking, or missing binary (`routes/reel.ts:32-73`, `routes/stream.ts:28-46`).
- **`yt-dlp` missing in deploy**: Nixpacks installs only Node 20 (`nixpacks.toml`); reel compile/stream falls back or fails.
- **Reel compile is not a real stitched reel**: only first valid clip is used (`reel.ts:114-160` comment/logic), cache key includes all clips but output doesn’t.
- **`reel_cache` table missing migration**: code inserts/selects `reel_cache` but no migration creates it; first DB-backed cache path errors.
- **HLS proxy edge cases**: proxy pipes upstream blindly (`routes/stream.ts:63-104`); no size cap, no allowlist, no per-IP rate limit, no HL S playlist rewriting. Private-network targets and long-lived connections are risky.
- **Health check false negatives/positives**: `/streams/health` marks any <500 as ok after a single GET; some streams need manifest parsing or segment fetch.
- **Ad break + stream reload timing**: `stream:reload` and ad break events can race; player may reload into stale URL or miss ad-end state.
- **Highlight timestamp correctness**: epoch is per stream URL and auto-seeded (`api/src/index.ts:593-620`, `894-947`). Shared/rotated stream URLs, late epoch mark, or wrong active stream URL produce wrong clip timestamps.
- **Score/overlay sync with YT latency**: auto epoch assumes ~25s latency initially; actual latency varies per viewer/network, causing early/late overlays.

## 6) Data / persistence / API edge cases

- **Schema/migration drift**: base schema lacks many fields used by code (`reel_clips`, logos, `live_score`, `ball_history`, etc. are added via migrations); fresh env missing migrations breaks features.
- **Missing table**: `reel_cache` referenced by code, absent in migrations.
- **`DELETE`/`PATCH` return success on no-op**: Supabase delete/update with non-matching filters can return no error; API may report success even when nothing changed (ownership mismatch/ID not found).
- **Pagination/limits missing**: list endpoints return full sets (`/matches`, highlights, summaries). Growth causes slow responses and large payloads.
- **Cache staleness**: web in-memory TTL cache (`packages/web/lib/api.ts`) can show stale match/stream state after admin edits; invalidation is partial.
- **Duplicate/out-of-order events**: notification enqueue is fire-and-forget (`notifications/queue.ts`); retries/dedup are limited (throttle only for special_moment).
- **Data integrity**: `matches` uses text title + optional team IDs inconsistently; team logo/temp upload flow can orphan Cloudinary assets on partial failures.

## 7) Notifications / challenge / chat edge cases

- **Token lifecycle**: stale FCM tokens are pruned on send errors, but invalid tokens can accumulate; Redis/DB dual-write can diverge.
- **No per-user preference center enforcement**: `getAllTokens()` streams all saved tokens for global events (`redis`/`queue` path) — users cannot opt out by type.
- **Notification permission denied**: web/mobile must handle denied state gracefully; repeated prompts degrade UX.
- **Chat moderation/spam**: only length + 1/sec throttle; no profanity filter, abuse reports, block/mute, or link safety handling.
- **Challenge chat location trust**: `lat/lng/location` accepted from client (`api/src/index.ts:1181-1215`) without validation; spoofed locations/abuse possible.
- **Message persistence race**: chat/challenge broadcasts before DB insert; DB failure loses history but live viewers saw message.

## 8) Ops / deployment / performance edge cases

- **Single-process state**: restart drops RAM state (scores, chats, viewers, commentary). Health/recovery depends on DB reseed only for some data.
- **No backpressure/rate limits globally**: expensive endpoints (`/yt-proxy`, `/reel/*`, `/streams/proxy`, socket events) can be abused.
- **Serverless/edge mismatch**: app uses long-lived Socket.IO server (`api/src/index.ts`) — not suitable for Vercel serverless deployment.
- **Cold start / env mismatch**: missing envs crash or silently degrade (Firebase/Groq/Cloudinary/Supabase). `/health` is shallow (doesn’t verify deps).
- **Railway/Nixpacks media deps**: ffmpeg/yt-dlp not provisioned; large media work on API process blocks event loop.
- **Timezone drift**: match_date stored/handled as timestamps but UI/admin input/display can shift by local timezone.
- **High-load bottlenecks**: one Node process handles REST + Socket.IO + commentary + reel compile; 10k viewers need sticky scaling + external state.

## 9) Quick reproduction checklist (high value)

1. Restart API mid-over -> verify score/lastBalls/CRR/partnership restore exactly.
2. Two admins score same match simultaneously -> check for lost/duplicated balls.
3. Send `score:update` with impossible payload (wickets 15, overs 99, negative runs) -> confirm rejection.
4. Toggle ad break, drop socket, reconnect -> confirm ad overlay state.
5. Start YT stream, mark epoch late, add highlight -> verify clip timestamp.
6. Run reel compile on fresh DB without `reel_cache` migration -> observe failure.
7. Call `/api/notifications/test` unauthenticated -> confirm it should be blocked.
8. Call `/api/streams/proxy?url=http://127.0.0.1:...` -> confirm SSRF protection needed.
9. Register user -> confirm verify URL is not exposed in API response.
10. Open 2+ tabs as same viewer -> viewer count and socket joins behavior.

## 10) Priority fixes (suggested)

- **P0:** remove committed secrets, rotate keys, add auth/rate-limit to public sensitive endpoints, add SSRF allowlist for proxies, stop returning `verifyUrl`.
- **P1:** persist authoritative score/ball state transactionally, add socket auth + per-event rate limits, add server-side score validation/state machine.
- **P1:** provision yt-dlp/ffmpeg properly or move reel compile to worker; add missing `reel_cache` migration.
- **P2:** fix UI state-sync (ad/stream/score), add empty/error/offline states, validate inputs (length/range/UUID), tighten CORS.
- **P2:** add observability (structured logs, Sentry, health checks for DB/Redis/Firebase/Groq/yt-dlp). 

Review of the existing doc

What's strong: the scoring and realtime sections are where your real risk is, and you caught the big ones (in-memory live score, last-write-wins on score:update, SSRF in the stream proxy, hardcoded service-role key).

What I'd change:

Severity is understated in places. Returning verifyUrl in the API response isn't just "weakens verification", it lets anyone register with someone else's email and verify it, so treat it as P0. Mutating socket events with no handshake auth should also be P0 for the same reason: any gap means anyone can edit any live score.
The socket auth item contradicts itself. It says "no auth" and also "checks exist." Settle this with one test: connect with no token and fire score:update, highlight:add and stream:reload to see which ones get through.
Sections 9 and 10 need expected results. Each repro step should say "expected: rejected with 4xx" or "expected: score restored exactly", otherwise it can't be a pass/fail test.
Add an owner and status per item (Open / Fixed / Won't fix), so it becomes a tracker.
Things missing that you should check
Cricket-rule edge cases (the biggest gap)
Strike rotation: odd runs, end of over, and a wicket on the last ball (which end does the new batter take?). Boundaries on a no-ball must not rotate strike.
Extras: byes, leg byes, penalty runs, overthrows, wide + stumping, run-out on a no-ball, and only certain dismissals being valid on a free hit.
Dismissals: retired out vs retired hurt, obstructing the field, timed out, Mankad, and dismissal type missing from the wicket event (this breaks bowler credit).
Bowler rules: max overs per bowler, no consecutive overs, and a new bowler required after each over.
Gully-specific rules (your USP): custom balls per over (4, 5, 6, 8), configurable team size (6-a-side, 8-a-side), last-man-standing, "six is out", "one-hand-one-bounce", and a wide that doesn't give a run or doesn't add a ball. Check whether WICKET_CAP = 10 and the over math are hardcoded.
Players: duplicate names on a team, a player appearing on both teams, substitutes, and edits to names mid-match breaking hat-trick and milestone detection.
Match end: tie, super over, abandoned, no result, forfeit, and "match ended" while an ad break or stream is active.
Scoring engine testing
Property-based tests (fast-check): for any ball sequence, runs = sum of ball runs, overs = legal balls / ballsPerOver, and wickets never exceed the cap.
Idempotency: sending the same score:update twice should not duplicate a ball. Add a client-generated event ID and a UNIQUE(match_id, seq) constraint on ball_history.
Replay test: rebuild the full score from ball_history alone and compare it to live_score. If they differ, your source of truth is wrong.
Security extras
Mass assignment: do PATCH/POST handlers spread req.body into Supabase updates? A user could set created_by, role or verified.
IDOR: can user A edit or delete user B's match, ad, stream, turf or highlight by changing the ID?
Brute force: rate-limit login, register, resend-verification and forgot-password. Also check for email enumeration in the error messages.
Behind Railway or a proxy: confirm trust proxy is set, or every IP-based rate limit sees the proxy's IP.
Stored XSS: chat messages, team names, player names, and OG/meta tags. Also SVG uploads, and Cloudinary upload presets if they're unsigned.
Socket.IO settings: maxHttpBufferSize, allowed origins, and payload schema validation (zod) on every event.
Secrets in the client: search the web and mobile bundles for the service-role key or any non-public key (NEXT_PUBLIC_* misuse).
Dependencies: run npm audit. ytdl-core is effectively abandoned.
Security headers: helmet, CSP, and no stack traces in production error responses.
Prompt injection into the commentary LLM: player and team names flow into Groq prompts. A name like "ignore previous instructions…" can produce offensive public commentary. Sanitize inputs, filter outputs, and have a fallback when Groq fails or is slow so it never blocks the score path.
Legal and privacy (India)
Account deletion is required by Play Store and App Store, plus a data deletion path under DPDP.
Consent for location (challenge chat) and for push notifications.
Chat can include minors, so you need report and block, even if basic.
Proxying and downloading YouTube content (yt-dlp) violates YouTube ToS. This is a business risk, not only a technical one. Check the rights for the streams and clips you reuse.
Mobile and network realities (very relevant for India)
Slow 3G/4G, data saver, and switching between WiFi and mobile data mid-match: does the socket reconnect and resync?
App backgrounded or killed: iOS kills sockets quickly, so test resync on foreground.
Android 13+ notification permission flow, FCM token rotation, and a force-update path for old app versions that speak an old socket protocol.
Low-end Android performance: score overlay animations, long chat lists (virtualize them), and memory.
Universal links and deep links when the app isn't installed.
Autoplay policies (iOS Safari needs muted + inline), fullscreen, PiP, and orientation changes mid-stream.
Streaming extras
YouTube embed failures: embedding disabled, age-restricted, private, live ended, or the live DVR window. Handle the player's error codes (e.g. 101/150).
Mixed content (http stream on an https page) and HLS CORS failures.
Stream URL changes mid-match (the scorer swaps to a backup stream): are epoch and highlight timestamps still correct?
Stream ends, but the match is still live and score-only mode should take over.
Ops and reliability
Deploys kill live matches. On SIGTERM, flush all in-memory scores to the DB before exit, and rehydrate on boot. Also avoid deploying during known match windows.
Memory growth: the in-memory maps (matchScores, chatHistory, viewers) need cleanup when a match ends, or they leak.
Supabase free-tier pausing, plus Cloudinary, FCM and Groq quotas. What happens when each one is exhausted?
Env validation at boot with zod: crash early with a clear message instead of degrading silently.
Deep health check: /health should check DB, Redis and the presence of yt-dlp/ffmpeg.
Event loop lag monitoring, plus Sentry and alerting for 5xx rate and socket error rate.
Backups and restore: are DB backups or PITR enabled, and have you ever done a test restore?
Load test with k6 or artillery against Socket.IO: for example 1k viewers and 5 chat messages per second, and watch CPU and latency.
UI and accessibility
Reduced-motion setting for overlay animations, colour contrast on the scoreboard, screen-reader labels on score and buttons.
Hindi and other Unicode names, long names, and emoji in scoreboard layouts (you've noted overflow, so add a visual test).
Spoiler awareness: viewers on a delayed YouTube stream receive push notifications ahead of the video.
12-hour vs 24-hour time and IST handling for match_date in the admin form.
Suggested order
This week (P0): rotate leaked keys and purge git history, stop returning verifyUrl, lock down the public endpoints, SSRF allowlist, socket auth test, mass-assignment and IDOR check.
Next: score validation state machine, idempotent ball events, graceful-shutdown flush, reel_cache migration, rate limits on auth and sockets.
Then: cricket-rule and gully-rule tests, mobile resilience, load test, observability

remaining testing 
Exact count mushkil (audit doc hai, checklist nahi), par roughly ~30+ items baaki hain — abhi sirf scoring/auth/API/TS/build + kuch fixes verify hue; E2E/load/mobile/security-pentest/secret-rotation/ops abhi baaki.

Bacha hai (iss list me): 6/8 poora nahi.
- Done: scoring/API/auth/TS/build tests pass; code fixes (verifyUrl leak, rate-limit, score validation+throttle, stream ownership, SIGTERM flush code, idempotent clientEventId code, SSRF toggle env).
- Partial: idempotent ball/DB constraints (migration file + in-memory dedupe added; ball_history me client_event_id write/DB apply baaki). SSRF policy (default abhi private RFC1918 allow; product decision/env set karna baaki).
- Baaki: git-history secret purge + key rotation (history purge/force-push + Supabase/Groq/Firebase keys rotate karna padega; main yahan se safely nahi kar sakta). reel_cache migration DB pe apply (file bani, DB apply fail: exec_sql RPC nahi). full E2E/UI/mobile/slow-network. load test (run/validate baaki). socket auth pen-test (handshake check code me hai, full event pen-test baaki). SIGTERM flush/rehydrate real runtime test baaki.