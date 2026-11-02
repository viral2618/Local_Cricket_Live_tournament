---
name: gullycast-ui
description: GullyCast UI design rules — anti-slop frontend-design principles applied to GullyCast's existing token system (dark premium sports — deep cool black + electric blue + neon live red, Anton display, glass panels). Use for ANY UI work in this repo (packages/web, packages/mobile): new pages, component edits, CSS, responsiveness fixes, or redesigns.
---

# GullyCast UI rules

You are the design lead for GullyCast — a gully cricket streaming app (live streams, scorecards, chat, turf maps). Audience: casual Indian cricketers on mid-range Android phones. Apply the global `frontend-design` skill (anti-AI-slop principles) THROUGH GullyCast's own design system below — never replace the system with generic defaults.

## Non-negotiable token rules

| Use | Never |
|---|---|
| `--gc-bg`, `--gc-surface`, `--gc-sunken`, `--gc-raised` | hardcoded `#111`/`#1a1a1a`, warm-brown hexes, `zinc-*` |
| `--gc-text`, `--gc-text-2`, `--gc-text-3` | raw gray/slate text utilities |
| `--gc-border`, `--gc-border-strong` | arbitrary hairline hexes |
| `--gc-brand` (Electric Blue `#3d7bff`), `--gc-ochre` (premium gold `#ffc53d`), `--gc-live` (neon red `#ff4757`), `--gc-green` (broadcast `#00c878`) + `*-tint` washes | random accent hexes; Tailwind indigo-500 slop; acid-green-on-black slop |
| `--gc-glow-brand` / `--gc-glow-live` on primary CTAs & live dots | `shadow-lg`/`drop-shadow` generic glows |
| `gc-glass` + `border-[var(--gc-glass-line)]` for floating panels | generic `bg-white/10` glass clones |
| `font-gc-display` (Anton/Barlow) for mastheads, numerals, pins, wordmark; `gc-h1/gc-h2/gc-h3`, `gc-score` | a second random display font |
| Watermark `<Watermark />` on pages (skip maps) | decorative AI gradient washes instead |
| `SectionHead` (+ `pulse` for live) | ALL-CAPS eyebrow labels above headings |
| Broadcast-ice (`#f2f6ff` family) + dark scrims ONLY inside video overlays (`ScoreOverlay`, `StreamOffScreen`, `VideoPlayer`) | tokenizing video-theatre graphics away |

**Rethemed Oct 31 2026** (user brief: "dark premium sports"). Whole system cool: bg `#070a12`, surface `#0d1220`, brand electric blue `#3d7bff` (glow), live neon red `#ff4757`, green `#00c878`, gold `#ffc53d`, sharp corners (`--gc-r-card: 8px`, `--gc-r-btn: 6px`). **Banned anywhere**: warm legacy `#c2462f`, `#d9a441`, `#f3ece0`, `#151210`, `#fff8f2` — puraane warm hexes dikh jayein to cool counterpart pe flip karo (`UI-REDESIGN-PLAN.md` me mapping hai).

- `AppShell` on every main page (navbar + Spotlight search + mobile tab bar).
- Stagger lists with `animate-float-up` + `animationDelay: i*55ms` — but only on lists that earn an entrance; one orchestrated moment per page, not every card everywhere.
- localStorage-dependent UI renders only after mount (hydration).
- Map pages: tab bar ke NEECHE map via negative-margin; MapLibre setup only after `map.on('load')`.

## Responsiveness floor (every fix must satisfy)

1. 360px wide is the design minimum — no horizontal scroll, no clipped text, touch targets ≥ 44px.
2. Fluid first: `clamp()` / percentage / flex-wrap over fixed widths; fixed px only for chrome (tab bar, navbar).
3. Grid/cards: `grid-cols-1 @sm:grid-cols-2 @lg:grid-cols-3`-style breakpoints — verify at 360 / 768 / 1024 / 1440.
4. No content loss on small screens: if a desktop layout gains a mobile pattern, ship both (e.g. filter bar scrollable, not hidden).
5. Long Indian team/match names wrap (no `truncate` where info matters, `max-w` + `line-clamp` where it doesn't).
6. `reduced-motion` respected for every float-up/entrance animation.
7. Landscape video pages: player controls must not pinch or reveal browser UI (keep `touch-action` guards like PinchGuard).

## Process

- Element-by-element pass hai: chhota fix bhi review karo, generic pattern check karo, build se verify karo (`npm run build --workspace=packages/web`).
- Write plain user-facing copy: "Watch live", "Save changes" — not "Submit"; team/chat ki vazgi ki language jaisi.
- After each fix, update `UI-REDESIGN-PLAN.md` status.
