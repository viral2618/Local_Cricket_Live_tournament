# GullyCast — UI Redesign Plan & Tracker

> Last updated: Oct 29, 2026 (completion pass)
> Goal: har page GullyCast design system pe — warm charcoal + cream, Anton mastheads,
> glass panels, stagger animations, broadcast-bug overlays. Ek hi duniya, ek hi feel.

---

## Design System Cheat Sheet (har redesign mein use karo)

| Token / Pattern | Use |
|---|---|
| `--gc-bg`, `--gc-surface`, `--gc-sunken`, `--gc-raised` | backgrounds (kabhi `#151210`, `zinc-*` hardcoded mat likho) |
| `--gc-text`, `--gc-text-2`, `--gc-text-3` | text hierarchy |
| `--gc-border`, `--gc-border-strong` | hairline borders (warm, cream-tinted) |
| `--gc-brand` (Leather Red `#c2462f`), `--gc-ochre`, `--gc-live`, `--gc-green` | accents |
| `*-tint` variants (`--gc-brand-tint`, `--gc-live-tint`, `--gc-green-tint`) | soft washes |
| `gc-glass` + `border-[var(--gc-glass-line)]` | floating glass panels |
| `font-gc-display` (Anton/Barlow) | mastheads, numerals, pins, wordmark |
| `gc-h1/gc-h2/gc-h3`, `gc-score` | display text classes |
| `animate-float-up` + stagger (`style={{ animationDelay: i*55ms }}`) | list entrances |
| Watermark `<Watermark />` | pages pe diagonal GullyCast texture (map pages skip) |
| `SectionHead` + `pulse` prop | section titles with live ping dot |
| Broadcast bug overlay | dark pill + cream Anton text, page corner pe |

**Rules:**
- AppShell har main page pe (navbar + Spotlight search + mobile tab bar)
- `localStorage`-dependent UI sirf mount ke baad (hydration)
- Map pages: negative margin trick se tab bar ke NEECHE map chalao
- MapLibre: `.maplibregl-map` apni CSS se `position:relative` deta hai — container `h-full` use karo, `absolute inset-0` NAHI
- MapLibre style setters (`addSource`, `addLayer`, `setProjection`, `setSky`) sirf `map.on('load')` ke BAAD — warna "Style is not done loading" throw

---

## ✅ DONE (verified, GullyCast theme pe)

- [x] `/home` — hero, FixtureList (bell animation, countdown chips, micro-v chips), TurfCard, HighlightsGrid posters, watermark
- [x] `/matches` — Anton masthead + summary chips, sticky glass filter bar, staggered grids, footer hairline
- [x] `/turfs` (Nearby) — MapLibre + OpenFreeMap Liberty, Apple Maps globe zoom-out, glass bottom-sheet panel, turf photos, location retry, route errors, pins with initials + selection sync
- [x] `/alerts` — real derived alerts (live/start, <48h remind, results), read state, no dummy data
- [x] `/profile` — genuine data only (email-derived name, real stats, PWA install, real logout, theme + prefs persistence)
- [x] `/not-found` — themed
- [x] Layout shell — AppShell navbar/tab bar/Spotlight, TrialBanner, theme before-paint script (+ `suppressHydrationWarning`), preconnect to tile server
- [x] `Ui.tsx` — MatchCard (diagonal logo split), Chip/Segmented, SectionHead, TeamDisc
- [x] Bigger Wordmark everywhere (sm 23px, md 28px, lg 42px)
- [x] Watch chrome Step 1 — WatchNavbar (glass + Anton title), CommentaryOverlay (broadcast bug bar, brand badge, gc-live-dot), VideoPlayer (brand/ochre spinner + gradients, token quality menu + camera bar), HighlightsNavbar (glass + ochre/live/green), AdBanner + AdSliderPreview (ochre accents, cream labels)
- [x] `ScoreBar.tsx` — verified ALREADY themed in code (tokens ke saath likha hua hai)
- [x] Step 2 scorer migration — ScoreControl.tsx (120 old tokens → 0: token ball dicts slate/green/live/ochre/rust/plum, glass-field inputs, gc-h3 modal titles, Anton live-preview score, green/red/blue→slate semantic buttons) · ScoreHistory.tsx (token innings banners green/slate tint, token ball chips) · LiveChat.tsx + WatchVideoSection.tsx — verify kiya, ALREADY fully themed (koi kaam nahi)
- [x] `HighlightsScoreboard` / `HighlightsFeed` / `SummaryHighlightsFeed` — snapshot-poster style done (0 old tokens, verified)
- [x] `SummaryHeroCard.tsx` — Anton masthead done (verified 0 old tokens)
- [x] `MatchReport.tsx` — token pass done (verified 0 old tokens)
- [x] `/match/[id]/summary` page — tokens + Watermark + token spinner (completion pass)
- [x] `/match/[id]/highlights` page — Anton masthead, token banner/stats/spinner, ochre reel CTA, Watermark (completion pass)

---

## ✅ DONE — Completion pass (Oct 29, 2026)

- [x] P2 Admin — **full redesign pass #2**: `app/admin/page.tsx` Watermark + Anton masthead (title/sub/tab ke saath switch hota hai) + `Organiser desk` badge + tab content `animate-fade-in` switch · `AdminTabs` sticky glass strip (navbar ke neeche top-14, mobile pe horizontal scroll, ochre pill active, teal-up old segmented replaced) · `AdminCard` float-up entrance + hover borderline + action slot · `AdminStreamsTab` stream cards 45ms stagger · `AdminOtherTabs` score-tab match list + ads list stagger · token pass complete (`AdminShared`, `AdminMatchesTab` semantic STATUS_STYLE live/upcoming/completed + slate stream toggle) — logic untouched
- [x] P3 Chat — `ChallengeChat.tsx` full token pass (brand/live challenge bubbles, green chat bubbles, slate location, glass composer + sunken bottom bar, token toggles) + `app/chat/page.tsx` header (brand live pill) — 0 legacy
- [x] P4 Auth — `app/verify-email/page.tsx` (token surfaces, green success / maroon fail states, token input) · `app/auth/complete/page.tsx` (token surface) · `app/login/page.tsx` verified already done
- [x] Shared — `NotificationBell.tsx` (glass surface dropdown, token TYPE_META colors ochre/slate/live/green/plum, live badge) · `NotificationToast.tsx` (raised surface + tinted borders per event, token accents) · `CompletedMatchesSection.tsx` (token card gradients, slate/ochre logo discs, plum reel hover, token TYPE_CFG) — 0 legacy
- [x] Video-overlays verified INTENTIONAL: `ScoreOverlay.tsx` / `StreamOffScreen.tsx` / `VideoPlayer.tsx` black scrims + broadcast-cream hexes (`#f3ece0` family = token values) are video-theatre graphics — DO NOT tokenize away
- [x] Landing `/` review pass — remaining hits are palette-hex SVG art + Google brand SVG + `themeColor` meta; header/alerts/profile/home leftovers same (ArtStation poster overlays) — INTENTIONAL
- [x] Cleanup — `leaflet` + `@types/leaflet` uninstalled (0 imports); `packages/api/check-db.mjs` DELETED (hardcoded Supabase service key); verified `public/maplibre-gl-worker.js` matches maplibre-gl 6.16.0 dist worker (same size)
- [x] Build verification — `npm run build` (web) passes clean: all 18 routes compiled; TurfMap GeoJSON `Feature` literals fixed with `properties: {}` after @types/geojson collapsed to strict maplibre types
- [x] `UI-REDESIGN-PLAN.md` checkboxes synced (this file)
- [x] Global animated page loader — `components/PageLoader.tsx` in root layout: Anton GULLYCAST wordmark + 3 bouncing balls (live/ochre/green) + ochre→live sweeping bar; first load ~1.15s, har navigation ~520ms, reduced-motion 300ms; `gc-loader*` keyframes globals.css mein
- [x] `.no-scrollbar` utility added to globals.css (matches filter bar bhi isko use kar raha tha, previously undefined)

⚠️ REMINDER: Supabase SERVICE key was exposed via check-db.mjs in git history — ROTATE it in the Supabase dashboard (key may still leak from old commits).

---

## 🔴 P1 — Watch Experience (core product, sabse pehle) — ✅ COMPLETE

**Pages:** `/match/[id]/watch` · `/match/[id]/summary` · `/match/[id]/highlights`

**Files:**
- ✅ `components/WatchNavbar.tsx` — glass sticky top bar (back button, match title Anton, live badge) DONE
- ✅ `components/WatchVideoSection.tsx` — verified fully themed in code (DONE, Plan entry outdated tha)
- ✅ `components/ScoreControl.tsx` (1161 lines) — DONE: full token + display-font migration, logic untouched
- ✅ `components/LiveChat.tsx` — verified fully themed (DONE)
- ✅ `components/CommentaryOverlay.tsx` — DONE: broadcast bug style (brand bug + sunken bar)
- ✅ `components/ScoreBar.tsx` — DONE (already themed)
- ✅ `components/ScoreHistory.tsx` — DONE: token innings banners + ball chips
- ✅ `components/HighlightsScoreboard.tsx` / `HighlightsFeed.tsx` / `SummaryHighlightsFeed.tsx` — snapshot-poster style DONE (verif: 0 old tokens)
- ✅ `components/SummaryHeroCard.tsx` — Anton masthead DONE
- ✅ `components/MatchReport.tsx` — tokens DONE

**Needed:**
- ✅ Token migration — ✓ (watch flow theatre blacks/whites intentional)
- ✅ Watch page: full-bleed dark theatre layout ✓
- ✅ Summary/Highlights: Watermark + Anton masthead + stagger ✓ (completion pass)
- ✅ Score bugs: cream-on-dark broadcast style ✓ (ScoreOverlay/StreamOffScreen verified intentional)
- ✅ Mobile safe-area ✓

## 🟠 P2 — Admin / Organiser (`/admin`) — ✅ COMPLETE (completion pass)

- ✅ `components/AdminShared.tsx` — glass bar + ochre badge + segmented tabs + token alerts/inputs
- ✅ `components/AdminOtherTabs.tsx` — full token pass
- ✅ `components/AdminMatchesTab.tsx` — full token pass
- ✅ `components/AdminStreamsTab.tsx` — full token pass (pehle plan mein listed hi nahi tha, caught in sweep)
- ✅ `app/admin/page.tsx` — bg tokens
- ✅ Notices: `--gc-green-tint` / `--gc-live/maroon-ink` patterns

## 🟡 P3 — Chat (`/chat`) — ✅ COMPLETE (completion pass)

- ✅ `app/chat/page.tsx` — brand live pill header
- ✅ `components/ChallengeChat.tsx` — tokens, glass composer, brand/green bubbles, slate location

## 🟢 P4 — Auth Flow polish — ✅ COMPLETE (completion pass)

- ✅ `app/login/page.tsx` — verified themed
- ✅ `app/verify-email/page.tsx` — token pass, success/fail tint states
- ✅ `app/auth/complete/page.tsx` — token pass

## ⚪ P5 — Landing (`/`) — ✅ REVIEWED (completion pass)

- ✅ `app/page.tsx` — palette-hex poster overlays + Google SVG + REC badge intentionally raw; system-consistent

---

## Shared Components — Audit

| Component | State |
|---|---|
| NotificationBell.tsx | ✅ done (glass dropdown, token colors) |
| NotificationToast.tsx | ✅ done (raised + tinted borders) |
| CompletedMatchesSection.tsx | ✅ done (token cards) |
| AdBanner.tsx / AdSliderPreview.tsx | ✅ themed (ochre glow blobs, token labels/pips) |
| TrialBanner.tsx | ✅ themed |
| AppManual.tsx | ✅ themed (md wordmark) |
| AppShell / Ui / Photo / Watermark / Icon / TurfMap | ✅ done |
| ScoreOverlay / StreamOffScreen / VideoPlayer overlays | ✅ intentional broadcast hexes (jaisa hai waisa sahi) |
| HeroMatchBanner / LiveMatchesSection / UpcomingMatchesSection | ⚪ dead code (koi import nahi) — migrate karne ki zaroorat nahi; chaho to delete |

---

## Cleanup (UI ke saath karte waqt)

- [x] `maplibre-gl` install ke baad **leaflet** ab unused — ✅ `npm uninstall leaflet @types/leaflet` DONE (0 imports)
- [x] `packages/api/check-db.mjs` deleted ✓ + ⚠️ Supabase service key ROTATE pending (history leak)
- [x] MapLibre worker copy verified — `public/maplibre-gl-worker.js` == maplibre-gl 6.16.0 dist worker
- [x] Build verification — `npm run build` clean pass (18 routes); TurfMap `Feature.properties: {}` fix included
- [x] `app/home/page.tsx` splitTitle regex ke bytes mojibake hain — RESOLVED Nov 5, 2026 (home redesign asked for the page; regex rewritten with unicode escapes, same matching behaviour, no raw mojibake bytes)
- [ ] Sprite icon warnings (maplibre "Image gate could not be loaded") — cosmetic; `map.setMissingStyleImageResolver` se silence kar sakte ho
- [ ] Turbopack stale chunks: page blank/old dikhе toh port kill + `npm run dev` restart + user hard refresh (Ctrl+Shift+R)

---

## Landing rebuild (Nov 4, 2026) � Phase 2 'Midnight Cricket'

- [x] app/page.tsx rewritten as composition layer (components/landing/*, 13 sections)
- [x] Scoped token system: .gc-landing + --gcl-* (graphite/ivory/crimson/ochre/turf) � app-wide --gc-* tokens untouched, 18 routes verified on build
- [x] Preserved: DemoScoreboard, camera switching, REC/cam chrome, FAQ copy, /login + /home + anchor navigation, analytics, jsonLd, PWA loader
- [x] A11y: semantic landmarks, keyboard accordion + mobile sheet (Esc/scroll-lock), focus rings, 44px targets, alt text; user zoom no longer disabled in layout viewport
- [x] Build verification: npx tsc --noEmit (exit 0) + next build (18/18 routes)
- [x] ESLint: not possible in repo (no eslint config/dependency installed)
- ?? Pending approval: manifest.json theme_color (#4f8a5b, old green) + layout themeColor (#151210, warm) should follow the landing palette (deep #08090B) � deliberately not changed in Phase 2 to avoid app-wide chrome shifts

---

## Landing cool retheme — Phase 3 'Midnight Cricket 2' (Nov 4, 2026)

> Agar dekh liye banta hai — warm editorial palette landing se hata ke skill's
> **dark premium sports** system pe flip kiya. Landing hi pehli cool page hai;
> app-wide `--gc-*` barabar warm hi hai (baaki 18 routes untouched) — cool
> migration abhi baki hai.

- [x] Scoped token system flip: `--gcl-*` → cool (bg `#070a12`/deep `#04060b`, surface `#0d1220`, ice text `#f2f6ff`, border ice-alpha; brand electric-blue `#3d7bff` + `#86a8ff` ink; live neon-red `#ff4757` + `#ff7d89` ink; ochre→gold `#ffc53d`; turf→green `#00c878`); radius sharp (frame 10 / card 8 / btn 6)
- [x] Glow tokens: `--gcl-glow-brand` (primary CTA static + hover bloomed), `--gcl-glow-live` (live dot, REC dot, bug LIVE, wicket ball, live status pill) — aur baaki sab dado pe NahiN (anti-slop restraint)
- [x] Semantic split: crimson pehle brand+live dono roles yahan bojhi thi — brand ([focus ring, eyebrows, feature num, step rule, CTA rule, FAQ hover/icon, chat "me" bubble, pins, sheet link]) vs live ([REC, LIVE dots, live status, wicket]); `--gcl-crimson*` → `--gcl-brand*` rename; live tokens diye
- [x] Manifesto classes renamed: `--crimson` → `--brand` (Hero / BrandManifesto) + naya `--live` variant (FinalCta "on air." neon live red + text-shadow glow)
- [x] Warm rgbas flipped: Organiser checkmark rings gold, adslot gold wash, ghost hover border, map grid/blocks, pin glows, nav/sheet/theatre-bar scrims (rgba(4,6,11,·))
- [x] DemoScoreboard (landing-only): warm scrims/creams → cool bug inks, chip 8px; scoped `.gc-lock` overrides: run ball cool tint, 6 = gold, W = live red glow
- [x] Scoped cool photo grade (blue wash) + cool dark scrims (bottom/soft); global warm scrims untouched (video-theatre)
- [x] Hero ambience: faint electric-blue radial floodlight behind broadcast frame + Final CTA live-red radial glow "on air." ke piche — dono static, one-per-zone, reduced-motion ke aram se safe
- [x] Pending-palette items resolved: layout `themeColor` `#151210` → `#04060b`; manifest `background_color`/`theme_color` `#4f8a5b` old green → `#04060b` (browser chrome/PWA splash fix, plan ke pending-pool ke hisab se)
- [x] Build verification: `npm run build --workspace=packages/web` clean (18/18 routes)
- 🔜 App-wide cool migration still pending (baaki routes warm `--gc-*` pe hain) — phase next.

---

## Promo film — render + publish (Nov 5, 2026) ✅

- [x] `packages/web/public/promo/index.html` — 44s self-contained product film (7 scenes: hook / cameras / score / fans / highlights / turfs / manifesto-CTA), cool Midnight tokens, deterministic `?f=<frame>` seek mode (24fps)
- [x] Seek-mode fix: `?f=0` ab frame 0 pe freeze karta hai (absent param = normal playback), aur seekState ke baad dusra pause pass jo class-toggle wale animations (typing dots, `.sent` msg) pkadta hai — otherwise nondeterministic
- [x] `render-promo.cjs` (root) — Playwright headless frame renderer (1920×1080 jpeg q95, fonts+images settle, resume-capable); dry-run + full 1056 frames rendered
- [x] Encode — `ffmpeg-static` binary (Temp mein, repo ke bahar): h264 High, yuv420p, crf 18, preset medium, `+faststart`, silent → **`packages/web/public/promo/gullycast-promo.mp4`** (44.00s, 1080p, 24fps, 3.3Mbps, 17.5 MB)
- [x] Verified: ffmpeg metadata (duration/codec/fps), 4 spot frames visually checked (hook, score bug 152/5, highlights reel, CTA), normal playback regression-tested (`.play` run hota hai, no seek freeze)
- Re-render kabhi bhi: `node render-promo.cjs` + ffmpeg-static encode command (script header mein likha hai)

---

## `/home` feed redesign — 'The Broadcast Board' (Nov 5, 2026) ✅

> User request: home page proper redesign — hero + cards, premium/broadcast feel,
> components ko sahi jagah pe. Ek hi file (`app/home/page.tsx`) mein rewrite,
> shared components reuse; App-wide `--gc-*` cool tokens untouched.

- [x] **Day strip** — real date (uppercase tracked, hairline) + real `{n} live` count badge; poll-safe (mount-gated).
- [x] **Hero = broadcast board** (full redesign):
  - full-height team-colour spines + 2px live-red top edge (sirf live pe)
  - bug strip: StatusBadge + real `matchType`/`Inn 2` chips (sirf known data pe) + venue + REAL viewers (chat socket `viewer:join`, fake 1243 hata diya)
  - matchup band: discs grow 50→88px, Anton names (adaptive clamp retained), ochre VS, team-colour washes
  - live board: batting disc+name, giant `runs/wickets` (Anton), overs, CRR/RRR chips, **chase meter** (3px hairline + brand fill + "Need X off Y"), batters at crease `runs(balls) 4×n · 6×n`, bowler `W/R · ov`, last 6 balls as real ball-code chips (`ballChipText` + `isNoBall/isFreeHit` tone reuse)
  - upcoming board: Countdown tiles (sunken chips, cool deep), already-scheduled retro "Starts"
  - actions row unchanged behaviour (watch/scorecard, view/remind)
  - score-null state: skeleton + "Picking up the live feed" (honest connecting, no fake zeros)
- [x] **Live rail** — hero duplicate hata diya: hero = live[0], rail = baaki live (`live.slice(1)`), rail sirf tab jab >1 live.
- [x] **Fixtures** — same rows/bell-pulse functionality; date tiles rounded 10px, rel-chips tabular, cool deep "v" chip.
- [x] **Highlights — REAL data ab**: hardcoded fake "R. Tambe" posters replace with real `reel_clips` (4/6/W/NB/WD, API enum) → giant Anton glyph in ball colour + type BallChip in tone + batter + label (line-clamp-2) → links `/match/[id]/highlights`; section hides when no clips. Fake "0:04" duration hata diya (ytSeconds is a seek point, not a duration).
- [x] **Turfs honest**: fake km ("1.4 km") → real address; **Directions ab real** — Google Maps `lat,lng` external link; "Call" button GAYA (phone data nahi table mein); "On map" → /turfs; price bug kohar deep cool glass; open/closed computation intact; amenity overflow `+n`.
- [x] **Challenge card honest**: fake "Four teams within 25 km" copy hataya — "Challenge Arena" CTA links `/chat`; whole card link + ochre CTA chip (no nested button-in-link).
- [x] **Fake T20 chip** — `toCard` ab sirf real `score.matchType` deta hai (live wale pe); `Ui.tsx` MatchCard: format chip + done-result line render only when data present (matches page ko iska zero pyaas hai, only honest upgrades).
- [x] Cool-palette hex sweep inside page: `rgba(4,6,11,*)`/`rgba(21,18,16,*)` warm ghosts → `rgba(7,10,18,*)` cool DEEP; `--gc-surface-2` (undefined token) → `--gc-sunken`.
- [x] Verification: `npx tsc --noEmit` (0 errors) + `next build` clean, 18/18 routes, `/home` prerendered.
- ⚠️ Note: `hero viewers` ab chat socket join karta hai (`viewer:join`) — ghar/home guest bhi viewer count mein dikhega (watch page waisa hi behaviour).

## 2026-11-05 — /home reference rebuild (dusk cricket)

User supplied a hand-made reference HTML ("dusk cricket") and asked for /home to match it exactly.
Design pass, scoped to \.gc-home\:

- **Fonts**: \packages/web/app/fonts/fonts.ts\ now loads Bricolage Grotesque (\gclDisplay\, var \--font-gcl-display\, axes opsz+wdth) + Figtree (\gclBody\). \pp/layout.tsx\ adds both variables to html. Build verified (next/font/google fetch works).
- **Scope moved**: \.gc-home\ is now passed to \<AppShell className="gc-home">\ (\components/AppShell.tsx\ gained a backward-compatible optional \className\ prop) so header + tab bar + content all read the dusk theme via \--gc-*\ token remap in \pp/globals.css\ (~line 1633+).
- **globals.css \.gc-home\ section rewritten**: dusk palette remap (dusk \#1a2140\, raised \#232c52\, hairline \#2d3865\-3, chalk \#f1eee4\, ball \#e8452c\, tape \#f3c53a\, turf \#5fc48a\), radii 16/12, non-display remaps \--font-gc-display/-anton\ -> Bricolage wdth 75-80.
- **page.tsx rebuilt to the ref**: hero = 1.5fr/1fr card (tag / "Team vs Team" / venue / giant score + "\*team\* batting" / chase sub / primary+secondary actions; right sunken panel "This over" ball chips + crease rows; upcoming runs side panel with countdown); "Also live" rows (92px tag col + score); "Starting soon" fx rows (62px when col + outline Remind pill w/ aria-pressed); "Turfs near you" 96px-pic rows (price + Directions/On-map text links); Challenge = dashed tape card + tape CTA; "Latest highlights" 4-up \gch-clip\ tiles with per-ball deep-colour pools (bold tokens); "Recently finished" 3-up \gch-done\ cards.
- Removed from /home: Watermark, viewer-count join (useChatMessages viewer room), old MatchCard live rail, team avatar clusters, StatusBadge/TeamDisc/TeamAvatar/\IconName\ usages, \DEEP\/\DEEP_LINE\.
- Kept: day strip, search (MatchCard grid restyled by token remap only), loading/empty states, Stitch, footer, AppManual, PWA, all remind pulse logic + stagger choreography, reduce-motion guards.
- **No fake content rule respected**: over chips only from \score.lastBalls\ (+1 dashed "next"), score/overs/sub from the score socket, Open/Closed computed from turf hours, countdown only from real kickoff time.

Verified: \
px tsc --noEmit\ clean; \
pm run build\ 18/18 routes, /home prerendered (Next 16.2.3, Turbopack).
Unchanged on purpose: every other route (token remap is scoped; MatchCard on /matches untouched).
