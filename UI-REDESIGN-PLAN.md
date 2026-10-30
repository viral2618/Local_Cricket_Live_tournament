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
- [ ] `app/home/page.tsx` splitTitle regex ke bytes mojibake hain — DESIGN INTENTIONAL nahi, but DO NOT "fix" unless asked (known trap)
- [ ] Sprite icon warnings (maplibre "Image gate could not be loaded") — cosmetic; `map.setMissingStyleImageResolver` se silence kar sakte ho
- [ ] Turbopack stale chunks: page blank/old dikhе toh port kill + `npm run dev` restart + user hard refresh (Ctrl+Shift+R)
