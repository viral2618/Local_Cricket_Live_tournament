# Gullycast — Free-Tier EC2 Docker Blue-Green & Dev Control Plan

> Saved roadmap for running Gullycast on AWS Free-Tier EC2 (`t2.micro` / `t3.micro`, 1 GB RAM) with **zero-downtime Blue-Green deploys, health checks, 1-click rollback, logs, and Auto-Protect Mode** controlled from `/dev` — at **$0 extra cost**.

---

## 1. Reality Check (Free-Tier EC2 Limits)

- **Specs:** `t2.micro` / `t3.micro` has **1 GB RAM** and **1–2 burstable vCPUs**.
- **Do NOT install Kubernetes (`k8s` / `k3s`)** on 1 GB RAM — K8s alone consumes ~600 MB–1 GB RAM.
- **Do NOT auto-spawn a 2nd live traffic replica on the same 1 GB EC2 when CPU/RAM spikes** — total memory/CPU stays the same, so extra containers increase OOM crash risk.
- **Do NOT run `npm run build` / `docker build` on EC2** — build images inside **GitHub Actions (free tier)** and push to **GHCR (`ghcr.io`)**. EC2 only runs `docker pull`.
- **Important Gullycast constraint (from `SCALING-PLAN.md`):** Socket.IO live scores & chat history are currently in-memory (`packages/api/src/index.ts`). Until `@socket.io/redis-adapter` + Redis state migration is completed, run **1 active traffic container at a time** (with a 2nd slot strictly for Blue-Green health checks & rollback).

---

## 2. Target Architecture ($0/month)

```text
Internet
   │
   ▼
Cloudflare (Free DNS + SSL + Static Cache + DDoS Protection)
   │
   ▼
EC2 Free-Tier (2 GB Swap Enabled)
   ├── Nginx / Caddy Reverse Proxy (~20 MB RAM, port 80/443)
   │       ├── Active upstream -> gullycast-api-blue  (127.0.0.1:4001)
   │       └── Standby / test  -> gullycast-api-green (127.0.0.1:4002)
   │
   ├── Docker Container: gullycast-api-blue  (--memory=450m)
   ├── Docker Container: gullycast-api-green (--memory=450m, only during deploy/check)
   │
   └── Host Control Agent (localhost-only + HMAC secret token)
           └── Exposes allowlisted actions only:
               status | health | logs | deploy | rollback | restart
```

---

## 3. EC2 One-Time Preparation

1. **Create a 2 GB Swap File** (prevents OOM while Blue & Green overlap during deploy):
   ```bash
   sudo fallocate -l 2G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
2. **Install Docker + Compose + Nginx** on Ubuntu EC2.
3. **Create a Docker bridge network** and run API containers bound strictly to `127.0.0.1:4001` (`blue`) and `127.0.0.1:4002` (`green`).
4. **Nginx upstream config** (`/etc/nginx/conf.d/gullycast-upstream.conf`):
   ```nginx
   upstream gullycast_api {
     server 127.0.0.1:4001; # switched to 4002 during blue -> green cutover
   }
   ```
5. **Keep `/var/run/docker.sock` out of the main API container.** Only the tiny localhost host agent touches Docker with a strict allowlist + shared secret token.

---

## 4. CI/CD Pipeline (GitHub Actions → GHCR)

1. Push to `main` triggers GitHub Actions workflow.
2. GitHub Actions builds the API Docker image and pushes two tags to `ghcr.io/<owner>/gullycast-api`:
   - `sha-<short-commit>` (immutable tag for rollback!)
   - `latest`
3. Keep the **last 3–5 stable image tags** cached for instant rollback.

---

## 5. Blue-Green Deploy & Rollback Flow

### Deploy (`blue` live → `green` new)
1. Pull new image tag (`sha-xxxxx`).
2. Start `gullycast-api-green` on `127.0.0.1:4002` with `--memory=450m --restart=unless-stopped`.
3. Poll `http://127.0.0.1:4002/api/health` for up to 30 seconds (verify HTTP 200, DB ready, Socket ready, heap sane).
4. **If unhealthy:** collect last 50 log lines, stop/remove `green`, keep `blue` untouched (0 downtime).
5. **If healthy:** update `/etc/nginx/conf.d/gullycast-upstream.conf` to `127.0.0.1:4002` → `sudo nginx -t && sudo nginx -s reload`.
6. Wait 10s drain window, then stop old `blue` (keep its image tag recorded as `previousTag`).

### 1-Click Rollback
1. Start previous stable tag (`previousTag`) on the inactive port.
2. Pass `/api/health` check.
3. Flip Nginx upstream back + reload (< 5 seconds).

---

## 6. Auto-Protect Mode (Free-Tier "Auto-Scaling")

Instead of crashing a 1 GB EC2 by spawning extra containers under load, enable **Auto-Protect Mode** when RAM > 82% or CPU > 85% for 60s:
- Pause non-essential heavy background jobs (`yt-dlp` / ffmpeg reel compiles).
- Extend short read-cache TTLs on `/api/matches`, `/api/turfs`, `/api/growth/*`.
- Slightly relax polling cadence on clients via adaptive headers.
- Auto-restart the active container if `/api/health` fails 3 consecutive probes.
- Send alert to `/dev` Console + Push/Email.

---

## 7. `/dev` Panel — "Infra & Containers" Tab

Strictly gated behind existing Developer Email + Passcode + Super Admin auth (plus Audit Log entry for every action):

- **Active Slot Card:** `blue` / `green`, active image tag, uptime, restart count.
- **Health & Load Gauges:** RAM %, Swap %, CPU %, `/api/health` response ms, active sockets.
- **Deploy / Switch Panel:** Check candidate image tag → test `/api/health` → switch traffic.
- **Rollback List:** Last 3–5 stable tags with one-click **Rollback** button + confirmation modal.
- **Live Logs Viewer:** Last 100 container log lines (stdout/stderr) with quick filter.
- **Auto-Protect Toggle:** Automatic load-shedding switch + current status.

---

## 8. True Horizontal Auto-Scaling (Phase 3 — 5k–10k+ Concurrent Users)

Only move here once a single EC2 instance is consistently saturated:
1. Enable **Upstash Redis** (free/low-cost tier) + `@socket.io/redis-adapter`.
2. Move in-memory `matchScores` & chat history out of Node memory into Redis (TTL 24h).
3. Put `packages/web` on **Vercel / Cloudflare Pages** ($0) so EC2 serves API + Socket traffic only.
4. Add a **2nd EC2 / worker node** behind Cloudflare Load Balancer or Railway/Fly.io auto-scaling.
5. Move heavy `yt-dlp` / ffmpeg reel compilation onto a dedicated BullMQ worker container (`--cpus=0.5 --memory=300m`).

---

## 9. Phased Execution Checklist

- [ ] **Phase 1 ($0, ~1 day):** Add `Dockerfile`, `docker-compose.yml`, GitHub Actions → GHCR workflow, EC2 2 GB swap, Nginx blue-green upstream script.
- [ ] **Phase 2 ($0, ~1 day):** Build tiny locked-down localhost host agent + add **Containers / Rollback** tab inside `/dev`.
- [ ] **Phase 3 (at 5k–10k+ users):** Upstash Redis Socket.IO adapter + multi-node load balancer + dedicated reel worker.
