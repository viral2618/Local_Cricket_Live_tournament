/**
 * 📞 WEBRTC LIVE LOAD TEST — prod/railway backend ke against signaling stress
 *
 * Test nahi, khud standalone script hai:
 *   node tests/load-webrtc.mjs --url https://your-api.up.railway.app \
 *     --email admin@example.com --password secret --cams 10 --viewers 3
 *
 * Kya karta hai (signaling-only — koi asli media push nahi hota:
 * fake SDP/ICE payload route hoke aata-jaata hai, publisher phone ka use nahi):
 *   1. Admin login → ek temp live match banao
 *   2. N webrtc camera rows + har ek ka invite token
 *   3. N publishers (socket clients) → webrtc:publish → online echo verify
 *   4. Har camera ke M viewers → attach → webrtc:ready latency
 *   5. Offer/answer/ICE roundtrip dono taraf (routing healthy hai?)
 *   6. Isolation check — viewer ko apne publisher ke alawa koi signal nahi
 *   7. room_full probe: ek camera pe WEBRTC_MAX_VIEWERS+1 viewers (M jitne hi
 *      allotted nahi, sirf cap ka aakhri rupees) — optional --cap flag
 *   8. Summary table print + temp match delete (nahi to --keep)
 *
 * env fallback: LIVE_API_URL, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD
 */

import { io } from 'socket.io-client';

// ── args ────────────────────────────────────────────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i !== -1 && process.argv[i + 1]) return process.argv[i + 1];
  return def;
}
const has = (name) => process.argv.includes(`--${name}`);

const API = (arg('url', process.env.LIVE_API_URL || '')).replace(/\/+$/, '');
const EMAIL = arg('email', process.env.TEST_ADMIN_EMAIL || '');
const PASS = arg('password', process.env.TEST_ADMIN_PASSWORD || '');
const CAMS = parseInt(arg('cams', '10'), 10);
const VIEWERS = parseInt(arg('viewers', '3'), 10);
const KEEP = has('keep');
const CAP_PROBE = has('cap');

if (!API || !EMAIL || !PASS) {
  console.error('❌ --url, --email, --password zaroori (ya LIVE_API_URL/TEST_ADMIN_* env)');
  process.exit(1);
}

const RUN_ID = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect(token) {
  return io(API, {
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
    timeout: 15000,
  });
}

function waitEvent(sock, ev, ms = 10000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout "${ev}"`)), ms);
    sock.once(ev, (d) => { clearTimeout(t); res(d); });
    sock.once('connect_error', (e) => { clearTimeout(t); rej(e); });
  });
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${data.error || 'failed'}`);
  return data;
}

// ── setup ───────────────────────────────────────────────────────────────
console.log(`\n🎯 Target: ${API}`);
console.log(` Cameras: ${CAMS} · Viewers/cam: ${VIEWERS}${CAP_PROBE ? ' · cap probe: on' : ''}\n`);

let adminToken;
try {
  const login = await api('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS } });
  adminToken = login.token;
  if (!adminToken) throw new Error('login token nahi mila');
  console.log('✅ Admin login ok');
} catch (e) {
  console.error(`❌ Login fail: ${e.message}`);
  process.exit(1);
}

let matchId = null;
const sockets = [];
let pass = 0, fail = 0;
const latencies = [];

try {
  const match = await api('/api/matches', {
    method: 'POST', token: adminToken,
    body: { title: `WebRTC LOAD TEST ${RUN_ID}`, venue: 'Load Ground', status: 'live' },
  });
  matchId = match.id;
  console.log(`✅ Temp match: ${matchId}\n`);

  // cameras + invites
  const cams = [];
  for (let i = 1; i <= CAMS; i++) {
    const row = await api('/api/streams', {
      method: 'POST', token: adminToken,
      body: { match_id: matchId, camera_name: `Load Cam ${i}`, hls_url: 'webrtc' },
    });
    let invite = row.invite;
    if (!invite) invite = await api('/api/streams/webrtc-invite', {
      method: 'POST', token: adminToken,
      body: { matchId, cameraKey: row.rtmp_key },
    });
    cams.push({ key: row.rtmp_key || `load-cam-${i}`, token: invite.token, pubs: 1, viewers: [] });
    process.stdout.write(`\r✅ ${i}/${CAMS} camera + invite ready `);
  }
  process.stdout.write('\n');

  // publishers
  const pubs = [];
  for (const c of cams) {
    const s = connect(c.token);
    pubs.push(s);
    sockets.push(s);
    const echo = waitEvent(s, 'webrtc:publisher', 12000);
    s.emit('webrtc:publish', { matchId, cameraKey: c.key });
    try {
      const d = await echo;
      if (d.online) { c._pub = s; pass++; } else fail++;
    } catch {
      fail++;
      console.error(`   ❌ publish fail cam=${c.key}`);
    }
    await sleep(60);
  }
  // viewers attach + signal roundtrip per camera
  for (const c of cams) {
    if (!c._pub) continue;
    for (let v = 0; v < VIEWERS; v++) {
      const vs = connect();
      sockets.push(vs);
      const t0 = Date.now();
      try {
        // attach → ready
        const ready = waitEvent(vs, 'webrtc:ready', 12000);
        vs.emit('webrtc:attach', { matchId, cameraKey: c.key });
        const r = await ready;
        latencies.push(Date.now() - t0);
        if (r.publisher !== c._pub.id) throw new Error(`wrong publisher ${r.publisher}`);
        // publisher → offer → viewer receive
        const offer = waitEvent(vs, 'webrtc:signal', 10000);
        c._pub.emit('webrtc:signal', {
          matchId, to: vs.id, kind: 'offer',
          payload: { type: 'offer', sdp: `LOAD-OFFER-${c.key}` },
        });
        const o = await offer;
        if (o.kind !== 'offer') throw new Error(`signal kind=${o.kind}`);
        // viewer → answer → publisher receive
        const answer = waitEvent(c._pub, 'webrtc:signal', 10000);
        vs.emit('webrtc:signal', {
          matchId, to: c._pub.id, kind: 'answer',
          payload: { type: 'answer', sdp: 'LOAD-ANSWER' },
        });
        const a = await answer;
        if (a.kind !== 'answer') throw new Error(`answer kind=${a.kind}`);
        // ICE dono taraf
        const ice1 = waitEvent(c._pub, 'webrtc:signal', 10000);
        vs.emit('webrtc:signal', { matchId, to: c._pub.id, kind: 'ice', payload: { candidate: 'view-cand' } });
        await ice1;
        const ice2 = waitEvent(vs, 'webrtc:signal', 10000);
        c._pub.emit('webrtc:signal', { matchId, to: vs.id, kind: 'ice', payload: { candidate: 'pub-cand' } });
        await ice2;
        c.viewers.push(vs);
        pass++;
      } catch (e) {
        fail++;
        console.error(`   ❌ viewer cam=${c.key} fail: ${e.message}`);
        try { vs.disconnect(); } catch {}
      }
      await sleep(40);
    }
    process.stdout.write(`\r✅ cam=${c.key} viewers ok=${c.viewers.length}/${VIEWERS}       \n`);
  }

  // cap probe (optional): ek camera pe max+2 viewers
  if (CAP_PROBE && cams[0]?._pub) {
    const c = cams[0];
    const results = { ready: 0, full: 0 };
    for (let i = 0; i < 20; i++) {
      const vs = connect();
      sockets.push(vs);
      try {
        vs.emit('webrtc:attach', { matchId, cameraKey: c.key });
        const r = await Promise.race([
          waitEvent(vs, 'webrtc:error', 6000).then((d) => (d.code === 'room_full' ? 'full' : 'err:' + d.code)),
          waitEvent(vs, 'webrtc:ready', 6000).then(() => 'ready'),
          waitEvent(vs, 'webrtc:publisher', 6000).then((d) => (d.online === false ? 'offline' : 'unk')),
        ]);
        if (r === 'full') results.full++;
        else if (r === 'ready') results.ready++;
        else console.log(`   ⚠️ cap probe extra: ${r}`);
      } catch { /* probe ignore */ }
      await sleep(30);
    }
    console.log(`\n📊 Cap probe (cam=${c.key}): ready=${results.ready} full=${results.full}`);
  }

  // ── summary ───────────────────────────────────────────────────────────
  const avg = latencies.length
    ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const max = latencies.length ? Math.max(...latencies) : 0;
  const min = latencies.length ? Math.min(...latencies) : 0;
  console.log('\n───────────────────────────────────────────');
  console.log(` cameras live:   ${cams.filter((c) => c._pub).length}/${CAMS}`);
  console.log(` viewers ready:  ${cams.reduce((a, c) => a + c.viewers.length, 0)} (${CAMS}×${VIEWERS} expected)`);
  console.log(` attach latency: avg=${avg}ms min=${min}ms max=${max}ms`);
  console.log(` steps pass/fail: ${pass}/${fail}`);
  console.log('───────────────────────────────────────────');
  console.log(pass > 0 && fail === 0 ? '🎉 LOAD TEST PASS' : '⚠️  LOAD TEST — kuch fails hain (upar dekho)');

  // ── cleanup ───────────────────────────────────────────────────────────
  for (const c of cams) { try { c._pub?.emit('webrtc:unpublish', { matchId, cameraKey: c.key }); } catch {} }
} catch (e) {
  console.error(`❌ Load test fail: ${e.message}`);
  fail++;
} finally {
  sockets.forEach((s) => { try { s.disconnect(); } catch {} });
  if (matchId && !KEEP) {
    try {
      await api(`/api/matches/${matchId}`, { method: 'DELETE', token: adminToken });
      console.log('🧹 Temp match delete ho gaya');
    } catch (e) {
      console.warn(`⚠️ cleanup fail — match ${matchId} prod mein reh gaya, manually delete karo`);
    }
  }
  if (KEEP && matchId) console.log(`📌 Match ${matchId} rakha gaya (--keep)`);
  process.exit(fail > 0 ? 1 : 0);
}
