# 🧪 CricketLive — Test Guide

## Setup (ek baar karo)

```bash
# Project root mein
npm install
npx playwright install chromium
```

## Tests Run Karne Se Pehle

`.env` file banao project root mein (ya set karo):
```
TEST_ADMIN_EMAIL=viralmak32@gmail.com
TEST_ADMIN_PASSWORD=Admin@1234
```

## Commands

```bash
# Sirf API tests (backend)
npm run test:api

# Sirf Frontend/E2E tests
npm run test:app

# Dono saath
npm run test

# Visual UI mode (recommended — sab kuch dikh ta hai)
npm run test:ui

# Last run ka HTML report dekho
npm run test:report
```

## Test Cases List

### API Tests (`tests/api.spec.ts`) — 18 tests
| # | Test | Kya check karta hai |
|---|------|---------------------|
| 1 | API health check | Server chal raha hai |
| 2 | Auth: weak password | Validation kaam kar rahi hai |
| 3 | Auth: wrong credentials | 401 return hota hai |
| 4 | Auth: admin login | Token milta hai |
| 5 | Matches: GET all | Array return hota hai |
| 6 | Matches: POST without auth | 401 return hota hai |
| 7 | Matches: POST with admin | Match banta hai |
| 8 | Matches: GET by ID | Match milta hai |
| 9 | Matches: GET non-existent | 404 return hota hai |
| 10 | Streams: GET by matchId | Array return hota hai |
| 11 | Streams: POST without auth | 401 return hota hai |
| 12 | Streams: POST with admin | Stream banta hai |
| 13 | Streams: PATCH hls_url | URL update hoti hai |
| 14 | Streams: PATCH is_active | Toggle kaam karta hai |
| 15 | Streams: DELETE | Stream delete hoti hai |
| 16 | Proxy: missing url | 400 return hota hai |
| 17 | Proxy: public HLS URL | Stream proxy hoti hai |
| 18 | Proxy: CORS header | `*` header set hota hai |
| 19 | Health: live stream | ok:true return hota hai |
| 20 | Health: dead URL | ok:false return hota hai |

### Frontend Tests (`tests/app.spec.ts`) — 20 tests
| # | Test | Kya check karta hai |
|---|------|---------------------|
| 1 | Login page loads | Page render hota hai |
| 2 | Empty form validation | Required fields |
| 3 | Wrong credentials error | Error message dikhta hai |
| 4 | Unauthenticated redirect | /login pe redirect |
| 5 | Home page loads | CricketLive dikhta hai |
| 6 | Navbar visible | Logo aur nav |
| 7 | Admin button visible | Role-based UI |
| 8 | Logout works | Session clear hoti hai |
| 9 | Matches section renders | Content dikhta hai |
| 10 | Admin panel loads | Dashboard dikhta hai |
| 11 | All 4 tabs visible | Matches/Streams/Score/Setup |
| 12 | Create match form | Form fields visible |
| 13 | Empty title validation | Required validation |
| 14 | Streams tab form | Camera/HLS fields |
| 15 | Stream Setup tab | Phone IP input |
| 16 | IP generates URLs | RTSP/MJPEG URLs auto-generate |
| 17 | Score tab | Match selector |
| 18 | Watch page loads | Video player visible |
| 19 | LIVE badge shows | Stream playing state |
| 20 | Live chat visible | Chat input dikhta hai |
| 21 | Back button works | Home pe navigate |
| 22 | Proxy from browser | CORS header check |
| 23 | Local IP proxied | 192.168.x.x → proxy URL |
| 24 | Socket connects | WebSocket connection |

## Notes
- Tests automatically API + Web server start karte hain agar nahi chal rahe
- `reuseExistingServer: true` — agar already chal raha hai toh reuse karta hai
- Failed tests ka screenshot `test-results/` mein milega
