# GullyCast — Scaling Plan (Phased)

> Goal: handle 10k+ users at **near-zero cost**. No Kubernetes, no premature microservices.
> Testing day: **Fri, Oct 31, 2026** — everything in Phase 0 must be done before it.

---

## Ground Reality (code audit — Oct 30, 2026)

What the audit found, so every task below maps to actual code:

| # | Finding | File | Risk at scale |
|---|---------|------|---------------|
| 1 | YT live: `/api/streams/yt-proxy` extracts HLS URL via `ytdl.getInfo()` — video bytes do **NOT** flow through our API (good!) | `packages/api/src/routes/stream.ts:53` | Railway datacenter IP can get blocked by YouTube → needs fallback + cache. Called per-client, no cache |
| 2 | `/api/streams/proxy` **pipes video bytes through API** (`upRes.pipe(res)`) for IP-Webcam MJPEG | `stream.ts:92` | Any heavy usage = API bandwidth melts. Must stay niche or go direct |
| 3 | WebRTC co-streamer invite system | `stream.ts:16` | Fine for <50 viewers (mediamtx origin). Needs viewer cap + fallback |
| 4 | Socket.IO state is **in-memory**: `matchScores` map + chat history | `packages/api/src/index.ts:394` | Can't run 2 API replicas without Redis adapter — this is THE constraint |
| 5 | Reel compile = `yt-dlp` + ffmpeg inside the API process | `routes/reel.ts` | One compile = CPU spike = API lag for everyone during a live match |
| 6 | **No global Express error handler** | — | Unknown crashes return raw HTML 500s |
| 7 | **No rate limiting** | — | One bad actor / beta tester spamming = whole app down |
| 8 | Supabase, no pooler mentioned in env | `.env.production` | Postgres connections exhaust under load |

---

## 🔴 PHASE 0 — TODAY (Oct 30): "Survive Tomorrow's Test" — ~2 hrs, $0

Do ONLY these. No new features. No infra moves.

### 0.1 Global error handler (30 min) — task done ✅/⬜
- [ ] Add 4-arg error middleware at the END of `index.ts` middleware chain (`app.use((err, req, res, next) => {...})`)
- [ ] Log `err.stack` + route; return JSON `{ error }` (never HTML)
- **How to test:** throw a test error in a dev route → response must be JSON, log shows stack in Railway console

### 0.2 Reel compile guard (30 min)
- [ ] `/api/reel/compile` must respond immediately: `202 { status: 'queued' }` — run work async, never block request
- [ ] Add max-1-concurrent-compile lock (flag in memory is fine for 1 replica)
- **How to test:** start a reel compile → match API + socket chat stays responsive while it runs

### 0.3 Socket + chat sanity under small load (30 min)
- [ ] `test:load` playwright run locally (50-100 connections)
- [ ] Fix whatever breaks (likely Node memory / event-loop during score updates)
- **How to test:** 100 sockets joined to one match, send score updates, all get `score` event < 1s

### 0.4 Deployment smoke (30 min)
- [ ] Railway deploy green, env vars match `.env.production` (`JWT_SECRET`, `SUPABASE_*`, `WEB_URL`)
- [ ] One dummy match + 5-min YT live stream + WebRTC test publish — before real test day
- [ ] Railway live-logs tab kept open during test
- **How to test:** admin panel → create match → stream connects → score/chad chat reply karte hain

### ❌ Phase 0 me kya NAHI karna
Redis, replicas, Vercel migration, K8s, naye features — sab Phase 1+ ke liye.

---

## 🟡 PHASE 1 — After Test (Week 1): "Free-tier Hardening" — $0/mo, ~2-3 days spread

Fixes based on what the test reveals + zero-cost scale prep.

### 1.1 yt-proxy: cache + embed fallback (2-3 hrs)
- [ ] Cache extracted HLS URL in memory 60s (URLs expire anyway) — 1 lookup per match, not per viewer
- [ ] If `ytdl.getInfo` fails (YT blocked the Railway IP) → client falls back to plain `<iframe>` embed
- **How to test:** `yt-proxy` response time < 200ms on repeat calls; simulate failure → frontend shows iframe player

### 1.2 MJPEG proxy safety (1 hr)
- [ ] Rate-limit `/api/streams/proxy` + only allow known IP-Webcam patterns; log who uses it
- [ ] Long-term: use the camera's built-in LAN/WAN direct URL when possible — proxy is the exception, not the rule
- **How to test:** >10 concurrent proxy viewers triggers 429; video still works for legit users

### 1.3 Rate limiting everywhere (2 hrs)
- [ ] `express-rate-limit`: login (strict), chat/send, score updates (admin only anyway), general API (300 req/5min)
- **How to test:** loop-skill script sends 500 requests to login → gets 429, others unaffected

### 1.4 Supabase connection sanity (1 hr)
- [ ] Enable Supabase pooler (PgBouncer, transaction mode) in `.env.production` URL — `:6543` connection string
- **How to test:** 200 concurrent API-hammer requests → no `too many connections` error

### 1.5 Error monitoring (free)
- [ ] Better Stack / UptimeRobot free tier: uptime check on `/api/health`-style endpoint + Railway alert on crash
- **How to test:** kill API manually → you get an alert in < 2 min

---

## 🟢 PHASE 2 — Real 10k+ Traffic (Week 2-4): "The Build-out" — $0-40/mo

The one architectural rule here: **Socket.IO is in-memory, so either stay 1 replica, or do the full Redis split. Half-way = bugs.**

### Option A (Recommended first): Stay 1 replica, make it bigger (2 hrs, +$5-10/mo)
- [ ] Upgrade Railway instance size (2-4 GB RAM) — 1 instance handles ~5-10k socket connections comfortably
- **How to test:** `test:load` with 5k+ joins, p95 latency of score delivery

### Option B: Multi-replica split (2-3 days, only when >10k concurrent)
1. [ ] `@socket.io/redis-adapter` + `@socket.io/redis-emitter` via **Upstash Redis** (free tier is enough for adapter)
2. [ ] Move `matchScores` map + chat history from memory → Redis (TTL 24h)
3. [ ] Railway: enable sticky sessions, scale to 2-3 API replicas
4. [ ] `loadChatHistory` refactor: read from Redis, not `Map`
- **How to test:** POST a score via replica A → viewer connected to replica B receives event; restart one replica → viewers survive

### 2.2 Heavy jobs → first & only justified "microservice" (1-2 days, $0-10/mo)
- [ ] Extract reel/highlight compile into a **separate worker service** on Railway (same Docker image, different entrypoint) OR a standalone Node script
- [ ] Queue = BullMQ on Upstash; API endpoint only enqueues; worker processes (max 1 at a time, Railway optimized container)
- **How to test:** enqueue 3 compiles simultaneously → API never lags; worker processes them serially; Cloudinary upload succeeds

### 2.3 Web frontend → Vercel (2 hrs, $0)
- [ ] `packages/web` deploy on Vercel (or Cloudflare Pages), point API URL via env
- [ ] Railway now hosts only the API
- **How to test:** web loads < 1s from Lighthouse; API preview = your `packages/api` still on Railway

### 2.4 WebRTC quotas (1 day, $0)
- [ ] Final scale rule for WebRTC/mediamtx: cap concurrent WHEP viewers (e.g., 50) → Graceful UI fallback to YT embed when full
- [ ] Optional later: Cloudflare Realtime (free tier) as SFU behind the same UI
- **How to test:** open 51st viewer → UI shows YouTube fallback automatically

### 2.5 CDN + security polish
- [ ] Whole app behind Cloudflare free tier (DNS + DDoS + caching `/assets`)
- [ ] `helmet` headers on API
- **How to test:** DDoS-style burst script → Cloudflare absorbs it, API never spikes

---

## 🔵 PHASE 3 — 50k+ / Viral (Only if Phase 2 saturates — most teams never reach here)

Optional items. None required for 10k users:

- [ ] **Supabase Pro** ($25/mo) when auth MAU crosses 50k / DB > 500MB
- [ ] Postgres read replica for score-heavy reads (Supabase has built-in)
- [ ] Multi-region: sticky API in 1 region is fine for India-centric traffic (Railway Mumbai)
- [ ] Move mediamtx to a dedicated bandwidth-optimized box (Fly.io machines) if WebRTC demand grows
- [ ] **Kubernetes: ONLY** if > 5 services, needs autoscale-at-scale, Multi-cloud, or you're hiring DevOps. Until then, Docker + Railway + 2-3 replicas does more with less pain.

---

## Total Cost Curve

| Traffic | Setup | Monthly Cost |
|---------|-------|-------------|
| 0-1k users | Railway 1x + Supabase free | ~$5 |
| 1k-5k | Phase 0+1, Railway bigger box | ~$10 |
| 5k-15k | Phase 2B + worker + Supabase Pro | ~$25-40 |
| 50k+ | Phase 3 gradually | ~$60-100 max |

---

## What We Decided AGAINST (and why — don't reopen 😄)

- ❌ **Kubernetes now** — Railway already does orchestration for a 1-API app; break-even is ~20+ services / 10k+ concurrent sustained
- ❌ **Full microservices now** — single Postgres + in-memory realtime is your fastlane; only the compile worker (Phase 2.2) is justified extraction
- ❌ **Traffic split Render vs Railway for the same service** — no global LB across platforms, WebSocket sticky routing breaks. Extra platform = extra ops for zero benefit. Use Railway replicas instead.
- ❌ **Proxying YouTube video through the API** — bandwidth + ToS ban. Client plays HLS/iframe direct always.
