# Gullycast — Features & UI Design System

> Complete product, feature and design reference.
> Last updated: October 2026

---

## Table of Contents

1. [What is Gullycast (Product Overview)](#1-what-is-gullycast-product-overview)
2. [Architecture](#2-architecture)
3. [Feature Catalogue](#3-feature-catalogue)
4. [UI / Design System](#4-ui--design-system)
5. [Screen-by-Screen Breakdown](#5-screen-by-screen-breakdown)
6. [Realtime Event Map](#6-realtime-event-map)
7. [REST API Reference](#7-rest-api-reference)
8. [Database Schema](#8-database-schema)
9. [Streaming Pipeline](#9-streaming-pipeline)
10. [AI Commentary & TTS](#10-ai-commentary--tts)
11. [Notifications](#11-notifications)
12. [Deployment](#12-deployment)
13. [Known Gaps & Technical Debt](#13-known-gaps--technical-debt)
14. [Security Issues Found](#14-security-issues-found)

---

## 1. What is Gullycast (Product Overview)

**Gullycast** is a **live street-cricket streaming platform**. It lets anyone broadcast a
local cricket match — phone camera → RTMP → HLS → 10,000 viewers — and turns it into a
real broadcast product: ball-by-ball scoring, AI voice commentary, auto-generated
highlight reels, live chat, push alerts and a post-match Excel scorecard.

### The problem it solves

Organising a local gully-cricket stream today means a laptop, an encoder, an RTMP
key, and a WhatsApp group where someone has to manually message every ball. Nobody
has a scoreboard, nobody has commentary, and nobody can re-watch the good moments.

Gullycast turns a phone camera into a broadcast channel:

- **Camera in** — an iPhone/Android on a tripod streaming RTSP/RTMP, relayed by
  MediaMTX to HLS (or a YouTube RTMP key as a fallback).
- **Broadcast out** — a PWA on any device, plus a native Expo app for iOS/Android.
- **The production layer** — an admin score console drives the scorecard, which in
  turn drives the AI commentator, the highlight detector, and the auto-generated
  highlight reel.

### Who it serves

| Persona | What they use |
|---|---|
| **Organiser / Admin** | Admin dashboard — create matches, plug in stream URLs, run the score console, manage ad breaks, upload team logos |
| **Viewer** | Web PWA or mobile app — watch live, see the score, chat, get pushed for sixes/wickets |
| **Player / team** | Playing XI, toss, squad management, live scorecard, match report download |

### The three product differentiators

1. **Zero-setup live video.** One HLS URL per camera. Multi-camera switching, stream
   health probing, and LAN→public proxying so a phone on a LAN hotspot is watchable
   from anywhere (optionally via a Cloudflare tunnel).
2. **AI that does the commentary.** Every ball event is turned into a 1–2 sentence
   IPL-style call by `openai/gpt-oss-20b`, spoken in one of six Indian English/Hindi
   neural voices, and pushed to every viewer as an audio overlay.
3. **Automatic highlights.** Score console events auto-flag moments (sixes, fours,
   wickets, hat-tricks, milestones, T20 halfway), stamp them with the YouTube stream
   timestamp, and compile them into a downloadable reel.

### Tagline

> **"Apni gaon ka cricket, apna broadcast."**

---

## 2. Architecture

npm-workspaces monorepo, three packages, one Supabase Postgres database.

```
Gully cast/
├── packages/
│   ├── api/      Express 4 + Socket.io + Supabase + Redis + Firebase Admin
│   ├── web/      Next.js 16 (App Router) + Tailwind v4  → Vercel
│   └── mobile/   Expo SDK 54 + expo-router + React Native  → EAS
├── mediamtx.yml      RTMP/RTSP → HLS relay
├── start-stream.bat  Windows one-click stream bootstrap (Hinglish)
├── railway.json      API deploy
└── .env.prod.example Three-surface env contract
```

| Layer | Tech | Notes |
|---|---|---|
| **Database** | Supabase (Postgres) | 14 tables, RLS enabled on 7, all authz in the API layer |
| **Realtime** | Socket.io | Rooms `match:{id}` and `challenge:global` |
| **Cache / fanout** | Redis (ioredis) | Push-token sets, throttles. In-memory fallback if absent |
| **Push** | Firebase Cloud Messaging | web + android + apns payloads |
| **Media** | Cloudinary + sharp | team logos, ad images (WebP) |
| **LLM** | Groq SDK | `openai/gpt-oss-20b` |
| **TTS** | msedge-tts → Google Translate fallback | 6 neural voices |
| **Auth** | JWT (HS256) + Supabase OAuth PKCE | roles: `viewer` / `admin` |
| **Email** | EmailJS (frontend) | verification mail |
| **Video** | MediaMTX → HLS / YouTube RTMP | hls.js in web, expo-video + WebView in mobile |
| **Maps** | Leaflet + OpenStreetMap + OpenRouteService | turf discovery + directions |

### Deployment topology

```
iPhone ──RTSP/RTMP──► MediaMTX ──HLS──► /api/streams/proxy ──► Browser PWA
   │                       │                                          ▲
   │                       └──► Cloudflare Tunnel (optional)         │
   │                                                                  │
   └──via YouTube RTMP key (admin pastes URL) ────────────────────────┘

Admin console ──Socket.io score:ball──► API ──► Groq (commentary) ──► Edge TTS
                                                        │
Viewer PWA ◄──commentary:audio (mp3 + text)────────────┘
                          │
                          └──► FCM push (sixes, fours, wickets, milestones)
```

---

## 3. Feature Catalogue

### 3.1 Authentication & Accounts

| Feature | Details |
|---|---|
| Email + password signup | Zod-validated, bcrypt cost 12, roles `viewer` (default) / `admin` |
| Email verification | 32-byte hex token, 24h expiry, resend with anti-enumeration response |
| Login rate limiting | 5 attempts / 15 min per email, in-memory |
| Constant-time login | Compares against a dummy bcrypt hash when the user doesn't exist |
| Google OAuth | Supabase PKCE (cookie-based, `@supabase/ssr`) → token exchange → app JWT |
| Dual-persona auth UI | Login screen has a **User / Admin** toggle; admin shows a warning banner + badge |
| Password strength meter | 3-segment live bar (red / yellow / green) |
| Email verification screen | 5-state machine: idle → verifying → success / error / resent |
| JWT session | HS256, 10-day TTL, issuer `cricket-live`, persisted to localStorage (Zustand) |
| Route guards | Hydration-gated `isAuthenticated()` + `isAdmin()`; admin tabs hidden when unauthorised |
| FCM token cleanup on logout | Removes all push tokens from Redis + Supabase |

### 3.2 Match Management

| Feature | Details |
|---|---|
| Match CRUD | Create / edit / delete matches (scoped to `created_by`) |
| Title parsing | `A vs B` titles auto-split into home/away teams via regex |
| Match status lifecycle | `scheduled` → `live` → `completed`, with a 3-way status switcher in admin |
| Auto teams | Teams auto-created when a match is created |
| Team logos | Upload → sharp resize 200×200 WebP → Cloudinary temp → rename to permanent on save |
| Playing XI | Comma-separated squad entry per side, saved as JSONB, rendered in a comparison table |
| Toss | Toss wizard — winner + decision, stored and shown in the scorecard |
| Match types | T20, ODI, Test, **Box Cricket** (free-hit variants `FH-0`…`FH-6`) |
| Total overs | Preset pills: 5 / 10 / 15 / 20 / 25 / 50 |
| Streaming on/off | Per-match `streaming_enabled` flag → `StreamOffScreen` ambient scoreboard |
| Sitemap | `/sitemap.xml` emits every match's `/watch` page, revalidated hourly |
| Match list filtering | Live / Upcoming / Completed sections + free-text search |
| Seeding | `seed.ts` ships 10 IPL matches with YouTube URLs |

### 3.3 Live Score Engine

This is the core differentiator. `ScoreControl.tsx` (1161 lines) is the operator console.

| Feature | Details |
|---|---|
| Auto ball entry | Tap a ball (0,1,2,3,4,6,W,WD,NB, Box-Cricket `FH-*`) → everything derives |
| Overs maths | `overs = floor(balls/6) + (balls%6)/10` to 1 dp — cricket-correct |
| Strike rotation | Auto-rotates strike at over end and on odd runs |
| Bowler change | Over-complete modal with bowler selection |
| Batters | Two-card batsman display with runs, balls, 4s, 6s, strike rate |
| Bowler figures | Overs / maidens / runs / wickets / economy, live |
| Partnerships | Live partnership runs + balls |
| This over | Last-6 ball chips, colour-coded (0 slate, 4 blue, 6 green, W red, WD yellow, NB orange) |
| CRR / RRR | Auto-computed; RRR colour-coded (>12 red, >9 yellow, else green) |
| Innings rollover | Auto at target / 10 wickets; sets `target` for the chase |
| Target line | "Need N off M balls" + required rate |
| Last wicket | Tracked and shown |
| Multi-inning scorecard | `ScoreHistory` groups ball-by-ball by over with per-over runs/wickets |
| Ball history persistence | Every ball written to `ball_history` and replayed to late joiners |
| Live score socket | `score` event with a `seq` counter that drives overlay animations |
| Versioning | 26-field `MatchScore` model, merged partial updates |

### 3.4 Live Video & Streaming

| Feature | Details |
|---|---|
| Multi-protocol player | HLS (`.m3u8`/`.ts`), MJPEG (`<img>` + cache-buster retry), YouTube (iframe) |
| HLS tuned for live | `hls.js` with `lowLatencyMode`, 4s back buffer, live-sync 2, max latency 5 |
| Native HLS fallback | Safari / iOS plays `.m3u8` directly |
| **Low-latency relay** | MediaMTX: 1s segments, 200ms parts, 3-segment ring buffer |
| Multi-camera | Unlimited camera rows per match; in-player switcher strip |
| Camera health probe | `GET /api/streams/health?url=` — 4s timeout upstream check |
| LAN → public proxy | `/api/streams/proxy?url=` rewrites local IPs so phone-cam streams are watchable |
| YouTube extractor | `/api/streams/yt-proxy` resolves a YT URL to a direct HLS/mp4 via ytdl-core |
| Custom controls | Mute, volume slider, quality menu (AUTO/1080p/720p/480p/360p), PiP, fullscreen, "Go Live" |
| Fake live progress | Animated blue→purple live indicator bar |
| Reload broadcast | Admin emits `stream:reload` → every viewer hard-reloads its player |
| Offline state | `StreamOffScreen` — big event numerals + ambient team colours instead of black |
| Demo fallback | Two public demo HLS streams if a match has no streams |
| Mobile player | expo-video for HLS, WebView for YouTube with DOM-scrubbing JS to hide chrome |

### 3.5 Score Celebration Overlays

Full-screen, in-video, cinematic animations fired by `seq` + `lastBalls` diffing.

| Event | Web treatment | Mobile treatment |
|---|---|---|
| **SIX** | Green radial flash `rgba(34,197,94,.55)`, 28-piece confetti, 3 pulsing rings, `clamp(72px,14vw,120px)` Arial Black gradient text `#fff→#86efac→#22c55e` | 24 confetti pieces, 3 expanding rings, spring scale 2.5→0.9→1.06, `SIX! ✦ MAXIMUM ✦` |
| **WICKET / OUT** | Red radial `rgba(220,38,38,.6)`, 3 flying stumps `#d4a96a`, scanlines, `#fff→#fca5a5→#ef4444` | Flying stumps, `OUT! ✦ WICKET ✦` |
| **WIDE** | Amber radial `rgba(245,158,11,.45)`, arrow ping, `#fff→#fde68a→#f59e0b` | `WIDE ✦ +1 EXTRA ✦` |
| **WIN** | Gold radial, 50-piece fireworks, 4 pulsing gold rings, 🏆 bounce, winner name gradient — **persists, no timeout** | — |
| Corner score pill | Persistent `animate-score-pill`, hidden on mobile | — |

Durations: 2600ms web, 1800ms mobile, auto-dismiss.

### 3.6 AI Commentary

| Feature | Details |
|---|---|
| Model | `openai/gpt-oss-20b` via Groq (`temperature 0.8`, `max_tokens 200`, `reasoning_effort: low`) |
| Triggers | On `score:ball` and on `score:update` when `lastBalls` changes |
| Prompt safety | `sanitizeForPrompt()` strips everything except `[\w\s\-\.]` and truncates — **prompt-injection mitigation** |
| Context window | Last 3 balls (5-char truncated), batter, bowler, runs/wickets/overs, inning, target, CRR/RRR, team names |
| Situation awareness | Chasing branch writes "Chasing X, need Y in Z balls. RRR: A" |
| Voice | IPL-style energetic; max 2 sentences; no hashtags, no emoji; names mentioned naturally |
| Output cleanup | Strips `**bold**` / `_italic_` / `#` markdown that gpt-oss adds |
| Per-match toggle | `commentary:toggle` → `commentary:state` broadcast |
| Per-match mutex | Only one LLM call in flight per match (`commentaryBusy`) |
| Non-blocking | Wrapped in `setImmediate` so the socket handler never stalls |
| Audio caching | Text + MP3 buffer cached per match; `GET /commentary/:id/audio.mp3` |
| Live voice switching | `commentary:voice:set` re-renders audio on the fly; `?voice=` query override |
| On-screen ticker | Broadcast lower-third: solid green `AI LIVE` block, `Commentary` pill, clamped text, voice selector, pulsing mic dot |
| iOS audio unlock | Base64 silent MP3 played inside the first user gesture |

### 3.7 Highlights & Reels

| Feature | Details |
|---|---|
| Auto moment detection | `detectSpecialMoment()` — six hat-trick, 4-boundary burst, bowler hat-trick, 5-wicket haul, tail-end collapse, 50/100/150/200/250 milestones, T20 halfway |
| Auto-highlight capture | Score console stamps each 4/6/W with the live YouTube timestamp (from a "Mark Stream Start Time" ref) |
| Manual highlights | Admin can add any moment with type, label, batter |
| Highlights feed | Filterable All / Sixes / Fours / Wickets |
| **SneekPeek modal** | YouTube iframe seeked to `ytSeconds` |
| **Auto highlight reel** | Clips auto-cut into a 5/8/12/15s reel with per-clip overlays, RAF progress bar, prev/next, clip strip |
| Reel compile | MD5 cache key (`ytVideoId:ytSeconds` + duration) → `yt-dlp --get-url` → direct CDN URL cached in `reel_cache` |
| Reel download | `/api/reel/stream/:id` pipes MP4 as an attachment; `/api/reel/compile` per-clip |
| Graceful fallback | If `yt-dlp` fails, returns a YouTube URL with `&t=` timestamp + `fallback: true` |
| Match summaries | `score:reset` snapshots score + highlights into `match_summaries` (JSONB), deletes live rows |

### 3.8 Match Report & Export

| Feature | Details |
|---|---|
| Full scorecard | Two-innings scorecard with batters (SR), bowlers (economy), extras |
| Key stats grid | Top scorers, best bowler, biggest partnership, boundary count |
| Natural-language summary | Written summary block |
| **Excel export** | 4-sheet XLSX via `xlsx`: `Overview / Batting / Bowling / Last Over` |
| Multi-summary support | Several summaries per match with a selector chip row |
| Auto-advance | Selects the newest summary only if the user was already on the latest |

### 3.9 Live Chat

| Feature | Details |
|---|---|
| Per-match chat | Socket room, `chat:history` hydration, `chat:message` live |
| History pagination | `chat:page` with "↑ Purane messages", `onEndReachedThreshold 0.3` |
| Optimistic UI + dedupe | Messages appear instantly, deduped by id |
| Grouped avatars | Consecutive messages from the same author collapse to one avatar |
| Own-message styling | Right-aligned green bubble with a `rounded-tr-sm` tail |
| Deterministic colours | Username → hashed into a 7-colour palette (same algorithm across web + mobile) |
| Connection status | Live dot: "Connected" / "Connecting..." |
| Input limits | 200 chars, trimmed server-side, 1 message/sec/socket (silent drop) |
| Ring buffer | Last 200 messages in memory + persisted to `chat_messages` |

### 3.10 Challenge Arena (Geo-social)

| Feature | Details |
|---|---|
| Nearby challenges | Team name + geolocation → reverse geocoded city via Nominatim |
| Geo feed | Other nearby challenges within `NEARBY_KM = 25` using Haversine distance |
| Distance pills | Per-message "X km away" badges |
| Filter toggle | Nearby / All |
| Two message types | `chat` (green→emerald gradient) and `challenge` (orange→red with ⚔️ badge) |
| Persistence | `localStorage` for team + coords; messages stored in `challenge_messages` |
| Dedicated route | `/chat` — "Challenge Arena" |

### 3.11 Turf Discovery (Maps)

| Feature | Details |
|---|---|
| Turf map | Leaflet + OpenStreetMap tiles, teardrop `#16a34a` markers |
| User location | Blue dot `#2563eb` with a pulsing halo + dashed radar circle |
| Radius filter | 1–100 km slider (`accent-green-500`) |
| Distance sort | Haversine sort/filter on turfs |
| Turn-by-turn | Drive / Bike / Walk polylines via OpenRouteService → OSRM fallback. Mode colours: green / amber / blue |
| Turf cards | ₹/hr, opening hours, amenities, Directions + Call buttons |
| Turf admin | Create / delete turfs (name, address, lat/lng, city, phone, price, hours, amenities, image) |
| URL-state | `localStorage` for map prefs |
| Themed controls | Leaflet zoom/attribution restyled to the dark palette |

### 3.12 Advertising

| Feature | Details |
|---|---|
| Ad image uploads | Up to 10 images, 10MB → sharp → WebP 1200px → Cloudinary |
| Ad break control | Admin toggles `ad:break` → every viewer gets the slider |
| Full ad slider | 8s auto-advance + countdown ring, crossfade, `blur(28px)` backdrop copy, shimmer sweep, gold corner blobs, prev/next, dot indicators |
| Display order | `display_order` field, ads served ordered |
| Click-through | `link_url` per ad |
| Cloudinary rollback | If the DB insert fails, the Cloudinary asset is destroyed |
| Temp cleanup | 24h background job purges orphaned temp assets (max 500/run) |
| Admin preview | 4s simplified carousel for previewing before going live |

### 3.13 Notifications

| Feature | Details |
|---|---|
| Event taxonomy | `six`, `four`, `wicket`, `match_started`, `match_ended`, `upcoming_reminder`, `special_moment` |
| FCM fanout | Chunked 500/concurrent 10 `sendEachForMulticast`, paged for 1M+ tokens via SSCAN |
| Targeting | Global events → all tokens (streamed). Moment events → per-match token set only |
| Stale token reaping | `registration-token-not-registered` tokens auto-purged |
| Mobile | expo-notifications, Android channel `cricket-live` (HIGH importance, vibration pattern) |
| Mobile banner | Spring slide-down in-app toast, 4.5s auto-dismiss, tappable → deep link into the match |
| Web toast | Fixed top-right glass toast, 5s, per-type gradient templates |
| Web bell | `NotificationBell` with unread badge (`99+`), dropdown, mark-read, mark-all-read, clear (50 max, localStorage) |
| Service worker | `firebase-messaging-sw.js` with per-type vibration patterns, `requireInteraction`, notification actions |
| Deep links | Every notification payload carries `url: /match/{id}` |

### 3.14 PWA & Platform

| Feature | Details |
|---|---|
| Installable PWA | Manifest (standalone, 5 icons incl. maskable), offline-safe SW (skips FCM/Google/CDN/static chunks) |
| Install prompt | `beforeinstallprompt` capture + iOS Share→Add-to-Home-Screen instructions |
| First-run manual | 10-feature modal on first visit (sessionStorage-dismissed) |
| Native apps | Expo SDK 54, iOS + Android via EAS, custom SVG-generated icon set |
| Custom 404 | Animated floating cricket ball SVG, ambient blobs, grid overlay, cricket joke |
| Analytics | Vercel Analytics + Speed Insights, conditional GA + AdSense |
| Onboarding | Mobile splash/marketing screen with animated entrance + 3 feature rows |
| SEO | Metadata template `%s \| Gullycast`, OG/Twitter cards, JSON-LD `WebSite` schema, robots + sitemap |
| SEO routing | `robots.txt` disallows `/admin`, `/auth/`, `/verify-email` |
| Realtime recovery | `pageshow` (bfcache), `visibilitychange`, `online` listeners force socket reconnect |

---

## 4. UI / Design System

### 4.1 Design principles

1. **Dark-only, always.** Both apps hardcode dark. Mobile sets `userInterfaceStyle: "dark"` in `app.json`; web has zero `dark:` variants and hardcodes `:root { --background: #07070e }`.
2. **Sport-broadcast energy.** Saturated accents, glows, gradient text, big display type for moments. The UI should feel like a live TV graphic package, not a SaaS dashboard.
3. **Green = brand, Red = live, Yellow = upcoming/admin, Blue = away team / info.**
4. **Motion is the product.** Every ball gets an animation. Nothing important changes state silently.
5. **Glass over borders.** `bg-white/[0.0X]` + `backdrop-blur` hairline borders instead of hard separators.
6. **Ambient depth.** Nearly every page floats 2–3 huge `blur-[80–140px]` coloured blobs behind the content at 4–7% opacity.
7. **Subtle grid texture.** `opacity-[0.025]` 40px linear-gradient grid over hero surfaces.

### 4.2 Colour palette — Web

**Base surfaces**

| Token | Hex | Used in |
|---|---|---|
| App base | `#0b0c14` | `AppShell`, home |
| Deepest | `#07070e` | `:root`, 404, PWA background |
| Watch pages | `#08080f` | watch / highlights / summary / stream-off |
| Alternate base | `#09090f` | login, chat, turfs, admin |
| Sidebar / panels | `#0e0f1a` | `AppShell` aside, notification dropdown |
| Chat panel | `#111118` | `LiveChat` |
| Score surfaces | `#0d1117`, `zinc-950`, `zinc-900` | `ScoreBar`, `ScoreHistory`, `ScoreControl` |
| PWA theme | `#22c55e` | manifest theme_color |
| Viewport theme | `#0D1B2A` | `viewport.themeColor` |

**Surface gradients (multi-stop, the house style)**

| Gradient | Used in |
|---|---|
| `#0f1923 → #0a0f1a → #0d1520` | HeroMatchBanner, HighlightsScoreboard |
| `#111827 → #0c1220 → #0a0f1c` | LiveMatchesSection |
| `#0f1117 → #0b0e18` | UpcomingMatchesSection |
| `#0e1016 → #0b0d14` | CompletedMatchesSection |
| `#0d1f12 → #0a0a14 → #0d1220` | SummaryHeroCard (green-tinted) |
| `#08080f → #0a0a14` | Watch page background |
| `#071a0f → #050f0a → #0a0a0f` | Login **user** panel (green-tinted) |
| `#1a1200 → #110e00 → #0a0a0f` | Login **admin** panel (amber-tinted) |

**Semantic accents**

| Role | Ramp |
|---|---|
| Primary green (brand) | `#22c55e` `#16a34a` `#15803d` `#166534` `#34d399` `#4ade80` `#10b981` `#86efac` |
| Red (live / wicket / danger) | `#ef4444` `#dc2626` `#f87171` `#fca5a5` |
| Yellow (upcoming / admin) | `#fbbf24` `#eab308` `#f59e0b` `#facc15` `#fde68a` |
| Orange (challenge / pause) | `#fb923c` `#f97316` `#d97706` |
| Blue (four / away team) | `#3b82f6` `#2563eb` `#1e40af` `#60a5fa` |
| Indigo (watch tab pills) | `#6366f1` `#8b5cf6` `#a78bfa` |
| Purple (Box Cricket free hit) | `#a855f7` `#8b5cf6` |
| Pink / cyan | `#ec4899` `#06b6d4` |

**Text (zinc scale, used everywhere)**

`#ededed` → `#e4e4e7` → `#d4d4d8` → `#a1a1aa` → `#8e8e93` → `#71717a` → `#52525b` → `#3f3f46` → `#27272a` → `#18181b`

**Team slot colours (consistent)**

| Slot | Gradient | Text |
|---|---|---|
| Home | `from-blue-500/15-20 to-blue-900/10` | `text-blue-300` |
| Away | `from-orange-500/15-20 to-red-900/10` | `text-orange-300` |

### 4.3 Colour palette — Mobile

Three coexisting scales (a known inconsistency — see §13).

**Slate (primary — tabs, match, score, profile, admin)**

```
#080f1e  app bg
#0b1525  header gradient end
#0f172a  surface / card
#1e293b  elevated surface + borders
#334155  muted / disabled
#475569  secondary text
#64748b  label text
#94a3b8  stat text
#e2e8f0  body text
#f1f5f9  heading
#f8fafc  primary heading
```

**Zinc (auth screens + LiveChat)**

```
#0a0a0f  auth bg
#111118  chat bg
#18181b  input / segment bg
#27272a  input border / unfilled strength bar
#3f3f46  disabled text
#52525b  placeholder
#71717a  subtitle
#a1a1aa  label
#e4e4e7  message text
```

**Onboarding (`app/index.tsx`)**

```
#0a0a0a  bg
#1a0a0a  mid-gradient stop
#dc2626  red glow circle (8% alpha, 300px)
#e8f542  lime CTA  ← the only lime in the app
```

**Mobile accents** — same semantic set as web, plus green800/900 washes
(`#166534` `#052e16` `#0f2a1a` `#0a1a10` `#002d0a`) for dark tinted surfaces.

**Status tokens (duplicated in 2 files)**

```ts
live:      { color: '#ef4444', bg: '#3f0808', label: 'LIVE' }        // border '#ef444440'
upcoming:  { color: '#f59e0b', bg: '#3f2008', label: 'UPCOMING' }    // border '#f59e0b40'
completed: { color: '#64748b', bg: '#1e293b', label: 'DONE' }        // border '#64748b40'
```

**Team avatar hash palette** (used in home feed, admin, chat)

`['#22c55e','#3b82f6','#f59e0b','#ec4899','#8b5cf6','#06b6d4','#f97316','#10b981']`

Selected by string hash — so the same team name always gets the same colour.

**Brand / logo**

```
#0f172a → #1e1b4b   background gradient
#facc15 → #f97316   lightning bolt gradient
#22c55e             rings + "Live" wordmark
#ffffff             "Cric" wordmark
font: Arial Black 900
```

### 4.4 Ball-chip colour map

Used in 7 web files + 1 mobile file — the single most-repeated visual token.

| Ball | Colour |
|---|---|
| `0` (dot) | zinc / slate-600 |
| `1` `2` `3` | zinc-600 |
| `4` | `bg-blue-500` · web `#2563eb` |
| `6` | `bg-green-500` · web `#22c55e` |
| `W` | `bg-red-500` · web `#dc2626` |
| `WD` | `bg-yellow-500 text-black` |
| `NB` | `bg-orange-500` |
| `FH-*` (Box Cricket) | purple ramp |

Mobile equivalent (`BALL_COLORS` in `ScoreCard.tsx`): `W '#dc2626'`, `6 '#7c3aed'`, `4 '#2563eb'`, `0 '#475569'`, default `'#166534'`.

### 4.5 Typography

| Platform | Font | Notes |
|---|---|---|
| Web body | **Geist** + **Geist Mono** via `next/font/google` | Bound to `--font-geist-sans` / `--font-geist-mono`. `body` override to `Arial, Helvetica, sans-serif` |
| Web display | `Arial Black, Arial, sans-serif` | All overlay numerals, `clamp(72px, 14vw, 120px)` |
| Web logos | `Arial Black, Impact` | Logo SVGs |
| Web mono | Geist Mono (`font-mono`) | Admin URL inputs, match ids |
| Mobile | System font, weight-only | `expo-font` is installed but **no `useFonts()` call exists** |

**Type scale (web)**

| Role | Size | Weight | Notes |
|---|---|---|---|
| Hero score | `clamp(36px, 9vw, 56px)` | 900 | `SummaryHeroCard` |
| SIX / WICKET slam | `clamp(72px, 14vw, 120px)` | 900 | gradient-clipped text |
| Stream-off numeral | `clamp(90px, 18vw, 140px)` | 900 | Arial Black + text-shadow glow |
| Section heading | 18–24px | 700–800 | |
| Body | 14px | 400–500 | |
| Label | 12px | 500–600 | |
| Micro / status | **10px** | 900 | `tracking-widest` uppercase — the house style for badges |

**Type scale (mobile)**

| Role | Size | Weight |
|---|---|---|
| Onboarding headline | 48px / `letterSpacing -1` | 900 |
| Home header | 26px | 900 |
| Sub-header | 22px | 800 |
| Card title | 15–16px | 700–800 |
| Body | 13–14px | 400–600 |
| Label | 12–11px | 500–700 |
| Status pill | 10–11px | 700–900, `letterSpacing 0.8–1.5` |

**Two-tone wordmark**

```tsx
<Text style={{ color: '#ffffff' }}>Gully</Text>
<Text style={{ color: '#22c55e' }}>cast</Text>
```

**Letter-spacing as a device** — heavily used on uppercase micro-type:
`0.2 / 0.3 / 0.5 / 0.8 / 1 / 1.5 / 2 / 5`. Display sizes go negative (`-0.5`, `-1`).

### 4.6 Spacing, radii, layout

| Token set | Web | Mobile |
|---|---|---|
| Method | Tailwind v4 utilities + CSS vars | Hardcoded px + `gap:` + `sp()` scaler |
| Custom breakpoint | `xs: 480px` (`@theme inline`) | `isTablet = width >= 768` (computed, unused) |
| Responsive scaler | — | `const sp = n => Math.round((SW / 390) * n)` |
| Page gutter | Tailwind `px-4 / px-6` | `sp(16)`; headers `sp(20)`; auth `24` |
| Sidebar | `200px` (lg) / `220px` | — |
| Topbar | `56px` sticky | `56px` header + safe-area inset |
| Radii | `rounded-lg/xl/2xl/3xl` | `4, 8, 10, 12, 14, 16, 18, 20, 22, 24, 36, 50` |

**Mobile card pattern** (the dominant one):

```ts
{
  backgroundColor: '#0f172a',
  borderWidth: 1,
  borderColor: '#1e293b',
  borderRadius: sp(18),
  padding: sp(16),
}
```

"Live" cards add `borderColor: '#ef444428'` plus a 3px `liveAccent` bar absolutely pinned to the left edge with matching corner radii.

### 4.7 Gradients

| Usage | Gradient |
|---|---|
| Primary button (web) | `from-green-500 to-emerald-500` (hover shifts lighter) |
| Admin button | `from-yellow-500 to-amber-500` |
| 2nd-inning button | `from-blue-500 to-indigo-500` |
| Challenge button | `from-orange-500 to-red-500` |
| Watch Live CTA (web hero) | `linear-gradient(135deg,#16a34a,#15803d 60%,#166534)` + hover `#22c55e→#16a34a` + shimmer sweep |
| Watch tab pills (mobile) | `linear-gradient(135deg,#6366f1,#8b5cf6)` + `0 0 14px rgba(99,102,241,.55)` |
| LIVE chip (web nav) | `linear-gradient(135deg,#ef4444,#dc2626)` + `0 0 10px rgba(239,68,68,.5)` |
| Mobile "Watch Live" | `['#dc2626','#991b1b']` |
| Mobile headers | `['#080f1e','#0b1525']` |
| Mobile team avatar discs | `[teamColor+'35', teamColor+'12']` |
| Mobile onboarding | `['#0a0a0a','#1a0a0a','#0a0a0a']` + bottom fade |
| Reel CTA (summary) | `linear-gradient(135deg,#15803d,#166534)` |
| Manual CTA | `linear-gradient(135deg,#22c55e,#10b981)` |
| Overlay text (SIX) | `#fff → #86efac → #22c55e` |
| Overlay text (WICKET) | `#fff → #fca5a5 → #ef4444` |
| Overlay text (WIDE) | `#fff → #fde68a → #f59e0b` |
| Overlay text (WIN) | `#fff → #fde68a → #f59e0b` |

### 4.8 Glassmorphism

**Web** — CSS classes:

```css
.glass      { /* translucent white fill + hairline border */ }
.glass-dark { /* darker variant */ }
.card-premium
.noise::after /* SVG feTurbulence fractal noise at opacity 0.03 */
```

Plus ~35 inline `backdrop-blur-*` usages:

| Element | Blur |
|---|---|
| Sticky topbar (`bg-[#0b0c14]/80`) | `backdrop-blur-xl` |
| `WatchNavbar` | `blur(24px)` + `WebkitBackdropFilter` |
| Mobile tab bar | `blur(20px)` |
| Score pill / toasts / player buttons | `backdrop-blur-md` |
| AppManual modal | `blur(8px)` backdrop |
| Ad banner backdrop | `blur(28px)` |
| Ambient blobs | `blur-[80px]` … `blur-[140px]` |

**Mobile** — mostly faked with low-alpha white:

| Element | Treatment |
|---|---|
| Verify-email card | `rgba(255,255,255,0.05)` fill + `rgba(255,255,255,0.08/0.1)` border, `borderRadius 20` |
| Auth alerts | tinted glass: error `rgba(239,68,68,0.1/0.2)`, info `rgba(34,197,94,0.1/0.2)`, admin warn `rgba(234,179,8,0.08/0.2)` |
| Chat bubbles | incoming `rgba(255,255,255,0.08)`, input `rgba(255,255,255,0.06)` |
| **Tab bar** | **Real blur** — `BlurView intensity={80} tint="dark"` (iOS only; Android = `#0a1020ee`) |
| Player chrome | `rgba(0,0,0,0.6)` LIVE badge, `rgba(0,0,0,0.80)` camera bar |

Web white-alpha ramp in use: `0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.1` for fills; `0.04–0.1` for borders.

### 4.9 Animation system

**Web** — all hand-rolled CSS keyframes in `globals.css` (337 lines). No framer-motion, no GSAP.

Utility classes:

| Class | Timing |
|---|---|
| `.animate-float-up` | `0.6s cubic-bezier(0.16,1,0.3,1)` |
| `.animate-fade-in` | opacity |
| `.animate-slide-left` / `-right` | transform |
| `.animate-scale-in` | `cubic-bezier(0.34,1.56,0.64,1)` — springy overshoot |
| `.animate-glow-pulse` / `-red` | box-shadow |
| `.animate-shimmer` | sweep |
| `.animate-ticker` | 25s marquee (feature ticker on home footer) |
| `.animate-live-ring` | ping ring |
| `.animate-gradient-x` | gradient shift |
| `.animate-score-pill` | score strip pulse |
| `.animate-tab-in` / `-slide` | tab transitions |
| `.animate-glow-indigo` | mobile tab pill glow |
| `.delay-100` … `.delay-700` | stagger |

**Cricket event keyframes**

| Event | Keyframes |
|---|---|
| SIX | `six-bg-flash`, `six-text-slam`, `six-sub-rise`, `six-ring-pulse`, `confetti-fall` |
| WICKET | `wicket-bg-flash`, `wicket-text-drop`, `wicket-shake`, `stump-fly`, `wicket-sub-rise` |
| WIDE | `wide-bg-flash`, `wide-text-slide`, `wide-arrow-ping`, `wide-sub-rise` |
| WIN | `win-bg-flash`, `win-trophy-bounce`, `win-name-rise`, `win-result-rise`, `win-ring-pulse`, `win-spark` |
| Misc | `float-up`, `slide-in-left/right`, `glow-pulse(-red)`, `border-spin`, `card-hover-glow`, `ticker-scroll`, `number-count`, `live-ring`, `hero-bg-shift`, `navbar-glow`, `score-strip-pulse` |

Some components ship inline `<style jsx global>` blocks with their own keyframes (`not-found` float, `StreamOffScreen` `iplFlash / iplNumPop / iplSubRise / iplSwoosh / pulseDot`, `AdBanner` `adShimmer`).

**Entrance stagger pattern**

```tsx
className="opacity-0 animate-float-up"
style={{ animationDelay: `${i * 80}ms`, animationFillMode: 'forwards' }}
```

**Mobile** — RN `Animated` API only, `useNativeDriver: true` everywhere. Six techniques:

1. Entrance fade/slide — `Animated.parallel([timing(fade,700), timing(slideUp,600)])`
2. Press feedback — `Animated.spring(scale, { toValue: 0.96 | 0.975, speed: 60 })` on `onPressIn/Out`
3. Infinite pulse — `Animated.loop(Animated.sequence([timing(ring,0.15,750), timing(ring,1,750)]))` (`PulseDot`)
4. Carousel auto-advance — `setInterval(4000)` + dot indicators animate width `5 → 16`
5. Notification toast — `Animated.spring(translateY, { tension: 80, friction: 10 })`
6. Celebration choreography — confetti `translateY/translateX/rotate` with staggered delays, expanding rings, flying stumps, spring text scale, sequenced show → hold (900ms) → hide (280ms)

### 4.10 Components & patterns

| Pattern | Where | Spec |
|---|---|---|
| **Live status pill** | web, mobile | `bg-red-500/10` + `border-red-500/20` + `animate-ping` dual dot + `text-[10px] font-black tracking-widest` |
| **Status accent bar** | both | 1–3px gradient strip; hue encodes status (red live, yellow upcoming, green completed, blue 2nd inning) |
| **Accent-pinned card** | mobile | 3px left bar absolutely positioned, matching corner radii |
| **Filter chips** | both | `rounded-20` pills + count badge + per-status dot, horizontal scroll |
| **Segmented control** | both | rounded container + coloured active segment (auth mode, admin status, chat/challenge) |
| **Stat tiles** | both | number + label in a bordered surface, accent-coloured |
| **Bottom sheet** | mobile | RN `Modal` `animationType="slide"` `transparent` `statusBarTranslucent` + `rgba(0,0,0,0.75)` backdrop + 36×4 `borderRadius 2` grab handle + `paddingBottom: insets.bottom + 16` |
| **Ambient blobs** | web | `fixed inset-0 pointer-events-none` + 2–3 `rounded-full` divs at 4–7% opacity, `blur-[80–140px]` |
| **Grid texture** | web | `opacity-[0.025]`, `linear-gradient(#fff 1px,transparent 1px)` ×2, `backgroundSize: 40px 40px` |
| **Loading / empty** | both | `ActivityIndicator` (green/red) + branded empty-state blocks — icon in a gradient rounded square, headline, hint. Pull-to-refresh with `tintColor #22c55e` |
| **Skeleton** | web | `SkeletonCard` with `animate-shimmer` on the home feed |
| **Toggle** | web | iOS-style `w-14 h-7 rounded-full` + `w-5 h-5` white knob sliding `left-1 → left-8` |
| **Toast** | both | web: fixed top-right `z-[9999] backdrop-blur-md`, 5s. mobile: top slide-down, `shadowOpacity 0.5`, `elevation 10`, 4.5s |
| **Safe areas** | mobile | `useSafeAreaInsets()` on tabs/lists/tab bar; `KeyboardAvoidingView` in login + chat (`offset 90`) |

### 4.11 Iconography

| Platform | Library | Style |
|---|---|---|
| **Web** | **None** — 100% hand-written inline SVG | Lucide-style 24×24, `strokeWidth 2`, `strokeLinecap/Linejoin: round` |
| **Mobile** | `@expo/vector-icons` → **Ionicons only** | Outlined + filled variants |

Both platforms mix in **emoji as icons** — 🏏 💥 🔥 🎯 🏆 ⏰ 👤 🎉 📧 🛡 ⚔️ ✦ ◀ ▶ and 11 country flags.

Neither app uses lucide, react-icons, FontAwesome, MaterialIcons, react-native-svg, or any icon font. `CricketLogo.tsx` is a pure inline SVG batsman silhouette with 13 gradient defs (jersey `#3b82f6→#2563eb→#1e40af`, bat `#fbbf24→#d4a84b→#92400e`, ball `#ef4444→#991b1b`, stumps `#fef3c7→#d4a373`).

### 4.12 Brand assets

`packages/mobile/assets/icon.svg` is the source of truth. `generate-assets.js` (Node + sharp) renders it to:

| Output | Size | Purpose |
|---|---|---|
| `icon.png` | 1024 | Android icon |
| `icon-ios.png` | 1024 | iOS icon |
| `adaptive-icon.png` | 1024 | Android adaptive foreground |
| `splash.png` | 1284×2778 | Splash screen |
| `favicon.png` | 48 | Favicon |

Web also ships `gullycast-logo.svg` (dark pill `#07070e → #0b0c14`) and `gullycast-logo-admin.svg` (amber variant).

---

## 5. Screen-by-Screen Breakdown

### 5.1 Web routes

| Route | Screen | Purpose |
|---|---|---|
| `/` | **Home** | Auth-guarded. Searchable match feed split into Live / Upcoming / Completed. Multi-match live scores via `useAllLiveScores`. Hero banner, feature ticker, AppManual, PWA prompt. |
| `/login` | **Login / Signup** | User/Admin tabs, split layout (marketing panel with gradient + blobs + grid ‖ form). Password strength meter, Google OAuth, EmailJS verification. |
| `/verify-email` | **Verify** | 5-state machine, resend form. |
| `/auth/callback` | **OAuth route handler** | Supabase PKCE exchange → app JWT → redirect `/auth/complete`. |
| `/auth/complete` | **OAuth landing** | Consumes `?token=&user=`, calls `setAuth`, redirects `/`. |
| `/chat` | **Challenge Arena** | Full-page geo-social. Orange LIVE pill header, `max-w-2xl` centred column. |
| `/turfs` | **Turf Map** | Full-screen Leaflet, dynamic import `ssr:false`, count badge, error + retry. |
| `/match/[id]/watch` | **Player** | Main watch page. Video + `ScoreOverlay` + `ScoreBar` + 4 tabs (score/chat/history/report) + right-rail chat (320px / xl:360px). |
| `/match/[id]/highlights` | **Highlights** | Filterable moment feed, live scoreboard, gold "Watch Highlight Reel" button, full-screen reel player. |
| `/match/[id]/summary` | **Summary** | Post-match report, multi-match selector, reel download, 4s/6s/W stat cards. |
| `/admin` | **Admin** | 5 tabs: Matches, Streams, Score, Setup, Advertise. |
| 404 | **Not Found** | Floating cricket ball SVG, gradient 404, blobs, grid, joke footer. |

### 5.2 Mobile routes

| Route | Screen | Purpose |
|---|---|---|
| `/` | **Onboarding** | Animated marketing screen: "Daily Cricket Thrills", 3 feature rows, lime Continue CTA. Routes to tabs or login. |
| `/(auth)/login` | **Login + Signup** | Dual-mode (login/signup) × dual-persona (User/Admin). Password strength, eye toggle, role gate, admin warning banner. |
| `/(auth)/verify-email` | **Verify** | 5-state machine, 72px circular icon well per state. |
| `/(tabs)` | **Home feed** | Gradient "Gully**cast**" header, live count, LIVE pill, hero carousel, 4 stat tiles (Live/Upcoming/Done/Total), filter chips, `FlatList` of match cards, pull-to-refresh. |
| `/(tabs)/admin` | **Admin** | Match CRUD, 4 stat cards, 3-way status switcher, create/edit bottom sheet. Hinglish copy. Hidden for non-admins. |
| `/(tabs)/profile` | **Profile** | Avatar ring with initial, role badge, grouped info card, admin shortcut, logout with confirm, version footer. |
| `/match/[id]` | **Live match** | Custom top bar → `VideoPlayer` → viewer bar → 4-tab strip (Live / Match Feed / Highlights / Play-by). |

### 5.3 Web component library (36 files)

**Shell** — `AppShell` (sidebar + topbar + search + bell), `WatchNavbar`, `HighlightsNavbar`, `SummaryHeroCard` (exports `SummaryNavbar` too), `WatchVideoSection` (orchestrator below the video), `WatchChatSection`.

**Live score** — `ScoreBar`, `ScoreOverlay` (338 lines, the celebration engine), `StreamOffScreen`, `ScoreHistory`, `MatchReport`, `ScoreControl` (1161 lines, the operator console), `HighlightsScoreboard`.

**Video** — `VideoPlayer` (521 lines), `AdBanner`, `AdSliderPreview`.

**Chat** — `LiveChat`, `ChallengeChat` (438 lines).

**AI** — `CommentaryOverlay`.

**Highlights** — `HighlightsFeed`, `HighlightReel` (382 lines).

**Admin** — `AdminShared` (exports `AdminNavbar`, `AdminTabs`, `AdminAlerts`, `AdminCard`, `inputCls`, `selectCls`), `AdminMatchesTab`, `AdminStreamsTab`, `AdminOtherTabs` (exports `AdminScoreTab`, `AdminSetupTab`, `AdminPlaying11Tab`, `AdminAdsTab`).

**Match list** — `LiveMatchesSection`, `UpcomingMatchesSection`, `CompletedMatchesSection`.

**Platform** — `NotificationBell`, `NotificationToast`, `PWAInstallPrompt`, `AppManual`, `TurfMap`, `CricketLogo`.

### 5.4 Mobile component library (5 files)

| File | Lines | Purpose |
|---|---|---|
| `VideoPlayer.tsx` | 258 | Dual-engine player — expo-video (HLS) or WebView (YouTube with DOM scrubbing). Exports `Stream { key, label, hls_url }`. |
| `ScoreOverlay.tsx` | 338 | Celebration overlay — confetti, rings, flying stumps, spring text. |
| `ScoreCard.tsx` | 152 | Screenshot-style scorecard table with this-over chips and CRR/RRR pills. |
| `LiveChat.tsx` | 274 | Realtime chat with history pagination and avatar grouping. |
| `NotificationBanner.tsx` | 126 | Global in-app push toast with 6 per-type emoji templates. |

Larger screens define local sub-components inline (`HeroBanner`, `LiveScoreRow`, `StatsRow`, `MatchCard`, `PulseDot`).

### 5.5 Custom tab bar (mobile)

Fully hand-rolled `CustomTabBar`:
- iOS `BlurView intensity={80} tint="dark"`, Android solid `#0a1020ee`
- Active pill + active dot, per-tab accent colours
- **Hides the `admin` route when `!isAdmin()`**
- `paddingBottom: insets.bottom || 8`
- Auth guard redirects to `/(auth)/login` after hydration

### 5.6 Admin dashboard (web)

Five tabs, `max-w-4xl` single column of `AdminCard`s, **yellow/amber themed** (vs. the green public theme).

| Tab | Contents |
|---|---|
| **Matches** | Create form (title auto-derived `"A vs B"`, venue, datetime, status, team names + logo pickers), match list with status select, Stream ON/OFF toggle, `+ Stream`, delete, per-match logo upload |
| **Streams** | Add-stream form (match, camera name, URL), `StreamCard` list with Activate/Deactivate, orange Reload (`stream:reload`), delete, inline editable URL with HLS/▶YouTube type badge |
| **Score** | Match picker with logos, **AI Commentator toggle** (`commentary:toggle`), then the full `ScoreControl` console |
| **Setup** | 4-step iPhone → OBS → YouTube → App broadcasting guide, Camo + NDI instructions |
| **Advertise** | Match select, ad-break toggle (`ad:break`), `AdSliderPreview`, multi-image dropzone (max 10), per-slot title/link, bulk upload, ad list with ON/OFF + delete |

Shared: `inputCls` / `selectCls` with `focus:ring-yellow-500/40`; `AdminAlerts` green success / red error toasts; `AdminNavbar` with the amber logo and ADMIN pill.

### 5.7 ScoreControl — the operator console

Multi-step wizard → main console:

1. **Toss** — winner + decision
2. **Playing 11** — comma-separated squads → `PATCH /api/matches/:id/squad`
3. **1st innings** — opener + bowler select
4. **2nd innings** — opener + bowler select
5. **Main console** — ball pad, full field editor, modals

**Ball pads:** `0 1 2 3 4 6 W WD NB` + `BOX_BALLS` free-hit variants `FH-0`…`FH-6` in purple.

**Field editor:** teams, runs/wickets/overs, total-overs pills (5/10/15/20/25/50), match type (T20/ODI/Test/Box Cricket), inning, target, toss info, both batters (dropdown from squad or free text), bowler, last wicket.

**Modals:** New Batter (wicket), Bowler Change (over complete), End Match & Save Highlights.

**Emits:** `score:update`, `highlight:add` (with auto YT timestamp), `score:reset`.

---

## 6. Realtime Event Map

### Client → Server

| Event | Payload | Notes |
|---|---|---|
| `join:match` | `{ matchId }` | Joins room, emits `score`, then `chat:history` **once per socket per match** (`joinedMatches` Set), then `score:history` from `ball_history` so late joiners see full history |
| `viewer:join` | `{ matchId }` | Separate from `join:match`; auto-removes from previous match; broadcasts `viewers` |
| `viewer:leave` | `{ matchId }` | Broadcasts `viewers` |
| `chat:send` | `{ matchId, message, username }` | 1 msg/sec/socket (silent drop); username → 30 chars, message → 200; ring buffer max 200; broadcast then async DB insert |
| `score:update` | `{ matchId, score: Partial<MatchScore> }` | UUID validated. Merges, bumps `seq` when `lastBalls` changes, auto CRR/RRR. Emits `score`, persists ball, triggers commentary + wicket notification |
| `score:ball` | `{ matchId, ball }` | Full auto-score: appends to `lastBalls` (last 5), `runMap`, overs `floor(b/6)+(b%6)/10`, wickets capped 10, CRR recompute. Emits `score`, persists, triggers commentary + notifications |
| `score:reset` | `{ matchId, matchTitle? }` | UUID validated. Snapshots score + highlights into `match_summaries` (JSONB), emits summary events, deletes `highlights` + `ball_history`, writes `reel_clips` onto the match |
| `highlight:add` | `{ matchId, highlight }` | UUID validated. Inserts, falls back to in-memory id, emits `highlight:list` |
| `highlight:get` | `{ matchId }` | Always re-reads DB (avoids stale cache after reset) |
| `highlight:summary:get` | `{ matchId }` | In-memory fast path, DB fallback after restart |
| `commentary:toggle` | `{ matchId, enabled }` | Emits `commentary:state` to socket + room |
| `commentary:state:get` | `{ matchId }` | Emits `{ enabled, voice, voices }` |
| `commentary:voice:set` | `{ matchId, voice }` | Validated against `TTS_VOICES` |
| `stream:reload` | `{ matchId }` | Forces every viewer to reload the player |
| `ad:break` | `{ matchId, isActive }` | Loads active ads ordered by `display_order`, emits `{ isActive, ads }` |
| `challenge:join` | — | Joins `challenge:global`, emits last 100 messages |
| `challenge:send` | `{ username, teamName, location, lat, lng, message, type }` | Broadcast immediately then persist async |

### Server → Client

`score` · `score:history` · `viewers` · `chat:message` · `chat:history` · `commentary:audio` · `commentary:state` · `highlight:list` · `highlight:summary` · `highlight:summary:list` · `stream:reload` · `ad:break` · `challenge:message` · `challenge:history`

**Rooms:** `match:{matchId}`, `challenge:global`
**Transport:** `['websocket','polling']`, pingTimeout 20s, pingInterval 10s

### Socket connection strategy

Both apps use a **ref-counted shared socket map** so multiple components (score bar + overlay + hero row + chat) share one connection:

```ts
Map<matchId, { socket, refs }>
// acquire → refs++, emit join:match
// release → refs--, 300ms deferred teardown (avoid thrash), disconnect at 0
```

Reconnect recovery listens for `pageshow` (bfcache `persisted`), `visibilitychange`, and `online`, then force-`connect()`.

---

## 7. REST API Reference

### Auth — `/api/auth`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/register` | public | Signup. bcrypt 12, verification token (24h). Returns `{ user, verifyUrl }` ⚠️ |
| POST | `/login` | public | Rate-limited 5/15min. Constant-time compare. 403 `EMAIL_NOT_VERIFIED` if unverified. Issues HS256 JWT (10d) |
| GET | `/verify-email?token=` | public | Consumes token, sets `email_verified` |
| POST | `/resend-verification` | public | Regenerates token. Always returns success (anti-enumeration) ⚠️ also returns `verifyUrl` |
| POST | `/oauth/google` | public | Verifies a Supabase access token via the anon client, upserts into `users` with `oauth_provider='google'`, signs own JWT |
| POST | `/logout` | auth | Wipes all FCM tokens for the user from Redis + Supabase |

### Matches — `/api/matches`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/` | public | All matches, newest first. Parses teams out of `title` |
| GET | `/mine` | admin | Scoped to `created_by` |
| GET | `/:id` | public | Single match + squads |
| PATCH | `/:id/squad` | admin | Playing XI as JSONB |
| POST | `/upload-team-logo` | admin | multer 5MB → sharp 200×200 WebP → Cloudinary temp |
| POST | `/` | admin | Create. **If `live`, fires `match_started` push** |
| PATCH | `/:id` | admin | Partial update; migrates temp logos; fires started/ended pushes |
| DELETE | `/:id` | admin | Scoped to `created_by` |

### Streams — `/api/streams`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/yt-proxy?url=` | public | ytdl-core resolves a YT URL to direct HLS/mp4 |
| GET | `/health?url=` | public | Upstream probe, 4s timeout |
| GET | `/proxy?url=` | public | CORS proxy for phone-cam MJPEG/HLS. Forwards chunked encoding, `Access-Control-Allow-Origin: *` |
| GET | `/:matchId` | public | Active streams only |
| POST | `/` | admin | Create; keys default to slugified camera name |
| PATCH | `/:id` | admin | Toggle active / edit URL |
| DELETE | `/:id` | admin | Delete |

### Highlights / Summaries / Reel

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/highlights/:matchId` | none | Ordered, snake→camel mapped |
| POST | `/api/highlights/:matchId` | **none** ⚠️ | Insert highlight |
| GET | `/api/summaries/:matchId` | none | All summaries, oldest→newest |
| POST | `/api/reel/compile` | **none** ⚠️ | MD5 cache → `yt-dlp --get-url` → cached direct URL. Falls back to YT `&t=` |
| GET | `/api/reel/stream/:ytVideoId` | **none** ⚠️ | Pipes MP4 as attachment |

### Advertisements — `/api/advertisements`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/upload-temp` | admin | multer 10MB → sharp WebP 1200px → Cloudinary temp |
| POST | `/` | admin | Confirm; renames temp→permanent; destroys asset if insert fails |
| GET | `/` | public | Active ads ordered by `display_order` |
| GET | `/all` | admin | Own ads incl. inactive |
| PATCH | `/:id` | admin | Edit; scoped to `created_by` |
| DELETE | `/:id` | admin | Destroys asset then deletes row |

### Turfs / Notifications

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/turfs` | public | Active turfs by name |
| POST | `/api/turfs` | admin | Requires name, address, lat, lng |
| DELETE | `/api/turfs/:id` | admin | Hard delete |
| POST | `/api/notifications/subscribe` | optional | Saves FCM token to Redis set (`matchId` or `all`) + Supabase. Wrapped in `withTimeout(400ms)` so a Redis outage can't block |
| POST | `/api/notifications/unsubscribe` | optional | Mirror |
| GET | `/api/notifications/debug?matchId=` | none | `{ matchTokenCount }` |
| POST | `/api/notifications/test` | none ⚠️ | Broadcast push to all tokens |
| GET | `/api/commentary/:matchId/audio.mp3?voice=` | none | Cached MP3; re-renders if `?voice=` differs from server voice |
| GET | `/health` | none | `{ status, timestamp }` |

### Web-side caching (`lib/api.ts`)

In-memory TTL cache for unauthenticated GETs only:

| Path | TTL |
|---|---|
| `/api/matches` | 10s |
| `/api/matches/:id` | 15s |
| `/api/highlights/:id` | 5s |
| `/api/streams/:id` | 8s |

`invalidateCache(prefix)` is exported for mutation paths.

---

## 8. Database Schema

Supabase Postgres. Base `schema.sql` + 16 `migration_*.sql` files.

| Table | Key columns |
|---|---|
| `users` | `id`, `email` UNIQUE, `password_hash` (default `''` for OAuth), `role` (`viewer`/`admin`), `email_verified`, `verification_token` + `_expires`, `oauth_provider`, `created_at` |
| `teams` | `id`, `name`, `short_name`, `logo_url` |
| `players` | `id`, `team_id`→teams, `name`, `role`, `jersey_number` |
| `matches` | `id`, `title`, `team_home`/`team_away`→teams (UUID), `match_date`, `venue`, `status`, `toss_winner`, `toss_decision`, `streaming_enabled`, `created_by`→users, `home_squad`/`away_squad` (JSONB), `reel_clips` (JSONB), `team_logo_home`/`_away` + `_public_id` |
| `streams` | `id`, `match_id`→matches **CASCADE**, `camera_name`, `rtmp_key`, `hls_url`, `is_active`, `stream_key` |
| `innings` | `id`, `match_id`, `batting_team`, `innings_number`, `total_runs/wickets`, `total_overs DECIMAL(4,1)`, `extras` |
| `deliveries` | `id`, `innings_id`, `over_number`, `ball_number`, `batsman_id`, `bowler_id`, `runs_scored`, `is_wicket`, `wicket_type`, `is_wide`, `is_noball`, `is_boundary`, `is_six`, `commentary TEXT` |
| `ball_history` | `id`, `match_id` CASCADE, `inning`, `over_label`, `ball TEXT`, `bowler_name`, `batter1_name/runs`, `batter2_name/runs`, `created_at` |
| `chat_messages` | `id`, `match_id` CASCADE, `username` (default `Guest`), `message`, `created_at`. Index `(match_id, created_at DESC)` |
| `highlights` | `id`, `match_id` CASCADE, `type VARCHAR(2)` CHECK IN `('4','6','W')`, `label`, `yt_video_id`, `yt_seconds`, `batter`, `created_at` |
| `match_summaries` | `id`, `match_id` CASCADE, `match_title`, `score` JSONB, `highlights` JSONB, `created_at` |
| `challenge_messages` | `id`, `username`, `team_name`, `location`, `lat`, `lng`, `message`, `type` (`chat`/`challenge`), `created_at`. Index `created_at DESC` |
| `advertisements` | `id`, `title`, `image_url`, `cloudinary_public_id`, `link_url`, `is_active`, `display_order`, `created_by`→**public.users**, `created_at` |
| `turfs` | `id`, `name`, `address`, `city`, `phone`, `price_per_hour`, `opening_time`, `closing_time`, `amenities TEXT[]`, `lat DECIMAL(10,8)`, `lng DECIMAL(11,11)`, `image_url`, `is_active`, `created_at` |
| `fcm_tokens` | `id`, `user_id`→users CASCADE, `token`, `match_id TEXT` default `'all'`, `created_at`, `UNIQUE(user_id, token)` |
| `reel_cache` | ⚠️ **no migration exists** — used by `routes/reel.ts` |

**RLS** is enabled on `matches`, `deliveries`, `users`, `advertisements`, `highlights`, `match_summaries`, `turfs`. Policies are permissive (`USING (true)`). Per `schema.sql`: *"Only admins can write (enforced at API layer via JWT)"* — all authorization lives in Express, not Postgres.

---

## 9. Streaming Pipeline

### MediaMTX config (`mediamtx.yml`)

Header: *"CricketLive — MediaMTX Config / Phone Camera → HLS → 10k Users."*

| Setting | Value | Why |
|---|---|---|
| `hlsAddress` | `:8888` | HLS output → `http://localhost:8888/cam1/index.m3u8` |
| `hlsAlwaysRemux` | yes | |
| `hlsSegmentCount` | 3 | Short ring buffer |
| `hlsSegmentDuration` | **1s** | Aggressive low latency |
| `hlsPartDuration` | **200ms** | CMAF low-latency parts |
| `rtspAddress` | `:8554` | Phone RTSP ingest |
| `api` / `apiAddress` | yes / `:9997` | Control API |
| `paths` | `cam1`, `cam2`, `cam3` | `sourceOnDemand: yes` |

Paths (rewritten at runtime by `start-stream.bat`):
```yaml
cam1: rtsp://192.168.1.100:8080/h264_ulaw.sdp
cam2: rtsp://192.168.1.101:8080/h264_usaw.sdp
cam3: rtsp://192.168.1.102:8080/h264_ulaw.sdp
```

### `start-stream.bat` — one-click bootstrap (Hinglish)

1. Checks for `mediamtx.exe`; if missing, prints the download URL, **opens the browser**, exits
2. Prompts for the phone IP
3. Rewrites `mediamtx.yml` via PowerShell regex: `-replace '192\.168\.\d+\.\d+', '%PHONE_IP%'`
4. Launches `mediamtx.exe mediamtx.yml` in a new console titled "MediaMTX - Stream Server"
5. Prints the three HLS URLs
6. Optional **Cloudflare Tunnel** (y/n): checks for `cloudflared`, runs `cloudflared tunnel --url http://localhost:8888` → public `https://xxxx.trycloudflare.com`
7. Points at `http://localhost:3000/admin`

### Low-latency chain

| Stage | Latency strategy |
|---|---|
| Phone → MediaMTX | RTSP over LAN, `sourceOnDemand` |
| MediaMTX → HLS | 1s segments, 200ms parts |
| Browser | `hls.js` `lowLatencyMode: true`, `liveSyncDurationCount: 2`, `liveMaxLatencyDurationCount: 5`, 4s back buffer |
| LAN → internet | `/api/streams/proxy` or Cloudflare Tunnel |
| Mobile | expo-video native HLS |

---

## 10. AI Commentary & TTS

### LLM

| Aspect | Value |
|---|---|
| Provider | **Groq** (`groq-sdk`) |
| Model | **`openai/gpt-oss-20b`** |
| `temperature` | 0.8 |
| `max_tokens` | 200 |
| `reasoning_effort` | `low` |

### Prompt design

**System framing:**
> "You are an energetic IPL-style cricket commentator"

**Rules given to the model:**
- Energetic for 4/6/W; brief for dots/singles
- Mention batter/bowler names naturally
- **No hashtags, no emojis, plain text only**
- **Max 2 sentences**

**Context assembled per call:**

```ts
sanitizeForPrompt(value, maxLen = 50)   // strips /[^\w\s\-\.]/g, then truncates
```

Ball → prose mapping:

| Code | Prose |
|---|---|
| `0` | `dot ball — no run` |
| `4` | `FOUR — boundary!` |
| `6` | `SIX — maximum!` |
| `W` | `WICKET!` |
| `WD` / `NB` | wide / no-ball phrasing |

Situation branch:
- 2nd innings with target → `"Chasing {target}, need {n} more in {balls} balls. RRR: {rrr}"`
- 1st innings → `"First innings, CRR: {crr}"`

Only the **last 3 balls** are included, each sanitized to 5 chars.

`sanitizeForPrompt` is explicitly labelled a **CWE-94 prompt-injection mitigation** — user-controllable strings (batter names, etc.) can never inject instructions.

**Post-processing:** `.replace(/[*_#`]/g, '')` — gpt-oss tends to wrap output in `**bold**`.

### Pipeline

```
score:ball / score:update (lastBalls changed)
  → commentaryEnabled.get(matchId)?
  → commentaryBusy mutex held for this match
  → setImmediate (never blocks the socket handler)
  → generateCommentary()  [Groq]
  → textToSpeech(text, voice)  [Edge TTS → Google fallback]
  → commentaryTextCache[matchId] = text
  → commentaryAudioCache[matchId] = mp3 Buffer
  → io.to('match:'+id).emit('commentary:audio', {
       text, audioUrl: '/commentary/{id}/audio.mp3?t={Date.now()}', matchId })
```

Log output is sanitised via `slog()`, which strips `\r\n` (CWE-117 log-injection mitigation).

### TTS

| Provider | Role |
|---|---|
| **`msedge-tts`** (Microsoft Edge neural) | Primary. WSS-based, 24kHz 48kbit mono MP3 |
| **Google Translate TTS** | HTTP fallback. Spoofed Chrome UA + Referer, `AbortSignal.timeout(10000)`, text chunked to ≤190 chars with 150ms gaps, total cap 1200 chars |

**Voices (`TTS_VOICES`)**

| Key | Language |
|---|---|
| `en-IN-PrabhatNeural` ⭐ | Indian English — **default** |
| `en-IN-NeerjaNeural` | Indian English (female) |
| `hi-IN-MadhurNeural` | Hindi |
| `hi-IN-SwaraNeural` | Hindi (female) |
| `en-US-GuyNeural` | US English |
| `en-GB-RyanNeural` | British English |

Voice is switchable at runtime per match (`commentary:voice:set`) and overridable per request (`?voice=` on the audio endpoint, which re-renders from the cached text if the voice differs).

**No ElevenLabs, no node-gtts, no AWS Polly.**

---

## 11. Notifications

### Event taxonomy

| Type | Icon | Message template | Targeting |
|---|---|---|---|
| `match_started` | 🏏 | "Match Started!" | Global |
| `match_ended` | 🏆 | "Match Ended!" | Global |
| `upcoming_reminder` | ⏰ | "Match in {n} mins" | Global |
| `six` | 💥 | "SIX!" | Per-match |
| `four` | 🔥 | "FOUR!" | Per-match |
| `wicket` | 🎯 | "WICKET! {batter} is out" | Per-match |
| `special_moment` | varies | hat-trick / 5-wicket / milestone | Per-match (60s throttle) |

**Targeting strategy** — global events stream every token via `SSCAN` (O(1) memory, designed for 1M+ tokens); moment events hit only the per-match token set.

### `detectSpecialMoment()` rules

| Category | Rule |
|---|---|
| SIXES | Hat-trick of sixes (last 3 balls all `6`) |
| FOURS | Boundary burst (≥3 fours in the last 5 balls) |
| WICKETS | Bowler hat-trick (last 3 all `W`), 5-wicket haul, tail-end collapse at wicket ≥ 8 |
| MILESTONES | Team crosses 50 / 100 / 150 / 200 / 250 (`prev.runs < m && curr.runs >= m`) |
| T20 halfway | Crossing 10 overs |

### FCM fanout

| Aspect | Implementation |
|---|---|
| Chunk size | 500 (FCM multicast limit) |
| Concurrency | 10 parallel `sendEachForMulticast` |
| `webpush` payload | `icon`/`badge` `/favicon.svg`, `fcmOptions.link` from `data.url` |
| `android` payload | `priority: high`, default sound |
| `apns` payload | `aps.sound`, `badge: 1` |
| Stale tokens | `messaging/registration-token-not-registered` → collected and purged |
| Big sends | `sendPushInPages(asyncGenerator)` using `SSCAN` (page 500) |

### Redis token store

```
fcm:tokens:{matchId | 'all'}   Sets, 30-day TTL
notif:throttle:{key}           SET ... EX ttl NX
```

- Lazy singleton, `maxRetriesPerRequest: null`, `enableReadyCheck: false`, TLS auto-enabled for `rediss://`
- **In-memory `Map` fallback** — always written to first, so the system works with **zero Redis**
- `saveToken` also upserts into Supabase `fcm_tokens` (`match_id = NULL` for global subs to avoid FK violations)
- `removeStaleTokens` removes only from the `all` set (avoids an expensive `KEYS` scan)
- `removeAllTokensForUser(userId)` called by `/auth/logout`

### BullMQ status

BullMQ has been **removed**. `initNotificationQueue()` is an explicit no-op kept so the `index.ts` import doesn't break. `enqueueNotification()` fires `processNotification()` and swallows errors — fire-and-forget. **Redis is now optional.** Some env files still describe `REDIS_URL` as "required for BullMQ" — stale docs.

### Mobile implementation

- `expo-notifications` with a module-scope handler (alert + sound + banner + list, no badge)
- Android channel **`cricket-live`** / "Cricket Live" — `AndroidImportance.HIGH`, vibration `[0,250,250,250]`, default sound
- Device-only guard, permission request, `getExpoPushTokenAsync()` → `POST /api/notifications/subscribe`
- `NotificationBanner` mounted globally in the root layout: spring slide-down, 4.5s auto-dismiss, queue-based (newest first), tappable → `router.push('/match/'+matchId)`

---

## 12. Deployment

### Three surfaces, split responsibilities

| Surface | Host | Holds |
|---|---|---|
| **API** | Railway (`NIXPACKS`) | All secrets: Supabase service key, JWT secret, Redis, Firebase service account, Cloudinary, Groq |
| **Web** | Vercel | `NEXT_PUBLIC_*` only (baked at build time) |
| **Mobile** | EAS | `EXPO_PUBLIC_API_URL` only |

**Core rule:** secrets never touch the frontend. `SUPABASE_SERVICE_KEY`, `CLOUDINARY_API_SECRET`, and `JWT_SECRET` must stay server-side.

### Build config

| File | Purpose |
|---|---|
| `railway.json` | NIXPACKS builder; `cd packages/api && npm install && npm run build`; start `npm start`; `restartPolicyType: ON_FAILURE` |
| `nixpacks.toml` | Phases: setup (`nodejs_20`) → install → build → start, all `cd packages/api` |
| `.env.prod.example` | 101-line env contract, split by surface, with in-file security warnings |
| `ENV_SETUP_GUIDE.md` / `.txt` | Hinglish deployment runbook, per-variable "where do I get this" tables |
| `packages/web/vercel-env.txt` | Ready-to-paste Vercel env block |
| `packages/mobile/eas.json` | EAS profiles (development / preview / production) + `EXPO_PUBLIC_API_URL` |

JWT secret generation:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

> **Reminder:** `NEXT_PUBLIC_*` vars are baked at build time — after changing one you must redeploy, not just restart.

### Security headers (API)

```
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
```
CORS allows no-origin (curl/native), `WEB_URL`, `localhost:3000/3001`, `EXTRA_ORIGINS`, any `*.vercel.app` in production, and `exp://` / `exps://` (Expo Go). Cache: GET → `public, max-age=5, stale-while-revalidate=10`; everything else → `no-store`.

---

## 13. Known Gaps & Technical Debt

### Missing functionality

| Gap | Where |
|---|---|
| `Highlights` and `Play-by` tabs are **inert placeholders** — no `onPress`, no state | mobile `app/match/[id].tsx` |
| **No AI commentary surface on mobile at all** — no `CommentaryOverlay`, no commentary socket listener | `packages/mobile` |
| `register.tsx` is an 8-line redirect stub (signup folded into login.tsx) | mobile `app/(auth)/register.tsx` |
| `reel_cache` table is referenced but **no migration creates it** — `/api/reel/compile` will throw | `packages/api` |
| **Multi-clip reel compile is not implemented** — only `validClips[0]` is processed; the rest only feed the cache key | `routes/reel.ts` |
| `flame`-score / notification / highlight system exists but has no mobile highlights feed | both |
| **No accessibility attributes** anywhere — no `accessibilityLabel`, `accessibilityRole`, or `accessibilityHint` | both |
| **No haptics** — `expo-haptics` is not a dependency | mobile |

### Architecture inconsistencies

| Issue | Detail |
|---|---|
| **No design system** | No theme/colors/tokens file on either side. ~100 hex literals duplicated across 11 mobile files |
| **Three coexisting dark themes (mobile)** | Slate `#080f1e`/`#0f172a` (tabs, match, score), zinc `#0a0a0f`/`#111118` (auth, chat), onboarding `#0a0a0a`+lime `#e8f542`. The match screen is slate but the `LiveChat` it embeds is zinc |
| **Ball-chip map duplicated 8×** | `LiveMatchesSection`, `ScoreBar`, `ScoreHistory`, `WatchVideoSection`, `HighlightsScoreboard`, `ScoreControl`, `MatchReport`, `ScoreCard` |
| **No `tailwind.config`** | Tailwind v4 CSS-first in `globals.css` (fine, but worth knowing) |
| **No component library** | No shadcn, Radix, headless UI. Only abstraction is `AdminShared.tsx` (`inputCls`, `selectCls`, `AdminCard`) |
| **Zero icon libraries on web** | Every icon is a hand-copied inline SVG |
| **`expo-font` installed but unused** | No `useFonts()` call anywhere; mobile is system-font only |
| **Two spacing systems (mobile)** | Hardcoded px vs. the `sp()` scaler (only in home + admin) |
| **Duplicated Cloudinary config** | Called in `index.ts`, `matches.ts`, `advertisements.ts` |
| **Duplicate Supabase client** | `routes/reel.ts` builds its own instead of importing `services/supabase` |
| **Duplicate API helper (mobile)** | `lib/api.ts` exports both `getStream` and `getStreams` |
| **Double header on mobile match screen** | `_layout.tsx` sets `headerShown: true` *and* the screen renders its own `s.topBar` |
| **Stale docs** | `ENV_SETUP_GUIDE.md` is corrupted — lines 45 and 84 truncated mid-sentence, and the last third of the Vercel table sits after the closing notes, breaking rendering |
| **Dead imports** | `ScrollView` + `Ionicons` in `ScoreCard.tsx`; `Platform` + `isTablet` in home; `Animated` in admin |
| **Unused dependencies** | API: `fluent-ffmpeg`, `ffmpeg-static`, `yt-dlp-wrap`, `nodemailer`, `resend`. Web: `@types/hls.js` (stale) |

### Correctness risks

| Risk | Detail |
|---|---|
| **`yt-dlp` binary missing on Railway** | `reel.ts` shells out to a system `yt-dlp`, but `nixpacks.toml` only installs `nodejs_20` → reel compile always falls back to the YouTube URL |
| **API crashes on boot without `GROQ_API_KEY`** | `GroqError: The GROQ_API_KEY environment variable is missing` |
| **Score state is in-memory** | `matchScores`, `chatHistory`, `commentaryEnabled`, `commentaryBusy`, `commentaryAudioCache`, `matchHighlights`, `matchSummaries`, `challengeHistory`, `matchViewers` are all lost on restart. The DB is the source of truth but is only written, never read back for live scores |
| **Mobile match screen** | `Highlights` / `Play-by` give users a dead end on the primary screen |
| **Mixed-language copy** | English UI with romanised-Hindi strings in mobile admin and chat (`"Saare fields fill karo"`, `"Koi message nahi abhi"`) — deliberate, but worth a decision |

---

## 14. Security Issues Found

Found while documenting the codebase. **These should be fixed before any public launch.**

### 🔴 Critical

| # | Issue | Location |
|---|---|---|
| 1 | **Hardcoded Supabase `service_role` key committed to source.** Bypasses RLS entirely and is in git history | `packages/api/migrate_created_by.ts:3-4`, `packages/api/seed.ts:3-4` |
| 2 | **Leaked Groq API key** in a committed file (already acknowledged as leaked in `.env.prod.example:56`, still not rotated) | `packages/api/.env.example:16` |
| 3 | **No auth on Socket.io.** No JWT handshake. `score:update`, `score:ball`, `score:reset`, `highlight:add`, `commentary:toggle` accept payloads from any connected client — only the `matchId` UUID shape is validated. **Any spectator can rewrite the scorecard** | `packages/api/src/index.ts` |

### 🟠 High

| # | Issue | Location |
|---|---|---|
| 4 | **Unauthenticated privileged REST endpoints**: `POST /api/highlights/:matchId` (write), `POST /api/reel/compile` (shells out to `yt-dlp`), `GET /api/reel/stream/:ytVideoId` (arbitrary YouTube proxy), `GET /api/streams/yt-proxy` (ytdl on any URL, no host allowlist), `POST /api/notifications/test` (blast push to every subscriber) | `packages/api/src/routes/` |
| 5 | **Verification token returned in the HTTP body** — defeats the purpose of email verification | `routes/auth.ts:75`, `routes/auth.ts:167` |
| 6 | **Verification URL leaked** in the resend response (same anti-enumeration goal, but the URL still ships) | `routes/auth.ts:167` |

### 🟡 Medium

| # | Issue | Location |
|---|---|---|
| 7 | **`csrfProtection` middleware is dead code** — written (OWASP custom-header pattern) but never imported or mounted | `src/middleware/csrf.ts` |
| 8 | **`adminOnly` middleware exported but never used** — every admin route duplicates an inline role check | `src/middleware/auth.ts` |
| 9 | **No ownership scoping** on `PATCH/DELETE /api/streams/:id` and `DELETE /api/turfs/:id` — any admin can modify or delete any other admin's resources (matches and ads *are* correctly scoped via `created_by`) | `routes/stream.ts`, `routes/turfs.ts` |
| 10 | **SSRF surface** — `/api/streams/proxy` and `/api/streams/health` restrict protocol but not host | `routes/stream.ts` |
| 11 | **`middleware/auth.ts` imports `supabase`** for a table that isn't in any migration (`admin_users`) | `src/middleware/auth.ts:3` |

### Recommended order of fixes

1. **Rotate the Supabase service key and the Groq key.** Purge from git history (`git filter-repo` / BFG).
2. **Add a JWT handshake to Socket.io** and validate it in every mutating handler. This is the single highest-impact fix.
3. **Mount `csrfProtection`** and start using `adminOnly`.
4. **Put auth on the 5 open endpoints**, or delete them.
5. **Stop returning `verifyUrl`** in register/resend responses.
6. **Add `created_by` scoping** to streams and turfs; add a host allowlist to the proxy routes.

---

## Appendix A — TTS voices reference

| Key | Language | Gender |
|---|---|---|
| `en-IN-PrabhatNeural` ⭐ | English (India) | Male |
| `en-IN-NeerjaNeural` | English (India) | Female |
| `hi-IN-MadhurNeural` | Hindi | Male |
| `hi-IN-SwaraNeural` | Hindi | Female |
| `en-US-GuyNeural` | English (US) | Male |
| `en-GB-RyanNeural` | English (UK) | Male |

## Appendix B — Quick file index

| Want to change… | Go to |
|---|---|
| Web colours / animations / breakpoints | `packages/web/app/globals.css` |
| Web root layout, fonts, metadata | `packages/web/app/layout.tsx` |
| Celebration animations | `packages/web/components/ScoreOverlay.tsx`, `packages/mobile/components/ScoreOverlay.tsx` |
| Score operator console | `packages/web/components/ScoreControl.tsx` |
| AI prompt | `packages/api/src/services/commentary.ts` |
| Voices list | `packages/api/src/services/tts.ts` (`TTS_VOICES`) |
| Realtime handlers | `packages/api/src/index.ts` |
| Admin dashboard | `packages/web/app/admin/page.tsx` + `components/Admin*.tsx` |
| Media relay config | `mediamtx.yml`, `start-stream.bat` |
| Brand assets | `packages/mobile/assets/icon.svg` → `generate-assets.js` |
| Env contract | `.env.prod.example`, `ENV_SETUP_GUIDE.md` |
| Database | `packages/api/schema.sql` + `migration_*.sql` |