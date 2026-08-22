# 🚀 ENV DEPLOYMENT GUIDE — Kahan kya dalna hai

> **Rule yaad rakhna:**
> - **Railway** = API backend (`packages/api`) ke saare vars (SECRET wale bhi)
> - **Vercel** = Web frontend (`packages/web`) ke sirf `NEXT_PUBLIC_*` vars
>
> Files project mein already hain:
> - Railway → `packages/api/.env.production`
> - Vercel  → `packages/web/.env.production`

---

## 🚂 RAILWAY (API backend) — yeh sab Railway pe jayengi

**Kahan:** Railway dashboard → tumhara API service → **Variables** tab → Raw Editor mein paste

| Variable | Kahan se milegi |
|---|---|
| `NODE_ENV` | Khud set karo → `production` |
| `PORT` | `4000` (Railway khud bhi inject karta hai) |
| `WEB_URL` | Tumhare Vercel app ka prod URL |
| `EXTRA_ORIGINS` | Extra CORS origins (optional) |
| `SUPABASE_URL` | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_KEY` | Supabase → Settings → API → `service_role` key ⚠️ SECRET |
| `SUPABASE_ANON_KEY` | Supabase → Settings → API → `anon` key |
| `JWT_SECRET` | Random 64-char secret (command neeche di hai) |
| `REDIS_URL` | Railway Redis plugin / Upstash / Redis Cloud |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase Console → Service Accounts → private key JSON (ek line mein) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary Dashboard |
| `CLOUDINARY_API_KEY` | Cloudinary Dashboard |
| `CLOUDINARY_API_SECRET` | Cloudinary Dashboard ⚠️ SECRET |
| `GROQ_API_KEY` | console.groq.com (purani key LEAKED thi — rotate karo!) |

---

## ▲ VERCEL (Web frontend) — yeh sab Vercel pe jayengi

**Kahan:** Vercel dashboard → web project → **Settings → Environment Variables**
(Root Directory = `packages/web` set hona chahiye)

| Variable | Kahan se milegi |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Tumhara prod domain |
| `NEXT_PUBLIC_WEB_URL` | Same prod domain |
| `NEXT_PUBLIC_API_URL` | Railwpenrouteservice.org (optional) |

---

## 📱 EXPO (Mobile app) — bonus

| Variable | Kahan se milegi |
|---|---|
| `EXPO_PUBLIC_API_URL` | Railway API URL — `app.json` / EAS secrets mein |

---

## 🔑 JWT_SECRET generate karne ka command

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

## ⚠️ IMPORTANT YAAD RAKHNA

1. `NEXT_PUBLIC_*` vars **build time** pe client bundle mein bake hote hain — change karne ke baad **redeploy** karna padega.
2. `SUPABASE_SERVICE_KEY`, `CLOUDINARY_API_SECRET`, `JWT_SECRET` — **sirf Railway** pe, frontend pe kabhi nahi.
3. Dono `.env.production` files `.gitignore` mein covered hain — commit mat karna.
4. Values paste karne ke baad dono platforms pe **redeploy** zaroori hai.
ay API ka URL (e.g. `https://xxx.up.railway.app`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → `anon` key (service key KABHI nahi!) |
| `NEXT_PUBLIC_EMAILJS_SERVICE_ID` | EmailJS Dashboard |
| `NEXT_PUBLIC_EMAILJS_TEMPLATE_ID` | EmailJS Dashboard |
| `NEXT_PUBLIC_EMAILJS_PUBLIC_KEY` | EmailJS → Account → API Keys |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase → Project Settings → General → Web App config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Same jagah |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Same jagah |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Same jagah |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Same jagah |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Same jagah |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Firebase → Cloud Messaging → Web Push certificates |
| `NEXT_PUBLIC_GA_ID` | Google Analytics (optional) |
| `NEXT_PUBLIC_ADSENSE_ID` | Google AdSense (optional) |
| `NEXT_PUBLIC_ORS_KEY` | o