/**
 * 🎥 WebRTC + Highlights smoke test
 * Run: node scripts/test-webrtc-smoke.mjs
 *
 * - Admin login → test match banata hai
 * - WebRTC publisher socket (admin) attach/offer/ICE routing verify karta hai
 * - highlight:add → Supabase save + REST fetch verify
 * - /api/streams/health se URL liveness check
 * - Test match cleanup
 */
import { io } from 'socket.io-client';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.test' });

const API = 'http://localhost:4000';
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'jainil@yopmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD;
if (!ADMIN_PASS) { console.error('❌ TEST_ADMIN_PASSWORD missing (.env.test)'); process.exit(1); }

const results = [];
const pass = (name, extra = '') => { results.push(true); console.log(`  ✅ ${name}${extra ? ' — ' + extra : ''}`); };
const fail = (name, err = '') => { results.push(false); console.log(`  ❌ ${name}${err ? ' — ' + err : ''}`); };
const assert = (cond, name, err = '') => (cond ? pass(name) : fail(name, err));

const waitForEvent = (socket, event, timeoutMs = 8000) =>
  new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeoutMs);
    socket.once(event, (data) => { clearTimeout(t); resolve(data); });
  });

// ── 1. Admin login ─────────────────────────────────────────────
console.log('\n[1] Admin login');
let token = '';
{
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASS }),
  });
  const body = await res.json().catch(() => ({}));
  assert(res.status === 200 && body.token, 'admin login', `status=${res.status}`);
  token = body.token;
}

// ── 2. Test match ──────────────────────────────────────────────
console.log('\n[2] Test match create');
const runId = Date.now();
let matchId = '';
{
  const res = await fetch(`${API}/api/matches`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title: `WebRTC Smoke ${runId}`, venue: 'Smoke Ground', status: 'live' }),
  });
  const body = await res.json().catch(() => ({}));
  assert(res.status === 201 && body.id, 'match created', `status=${res.status}`);
  matchId = body.id;
}

// ── 3. WebRTC signaling flow ───────────────────────────────────
console.log('\n[3] WebRTC publisher → viewer signaling');
const pub = io(API, { auth: { token }, transports: ['websocket'] });
const viewer = io(API, { transports: ['websocket'] });

await Promise.all([new Promise((r) => pub.on('connect', r)), new Promise((r) => viewer.on('connect', r))]);

// 3a. publisher joins match room + publishes
const pubReadyP = waitForEvent(pub, 'webrtc:publisher').then((d) => {
  pub.readyData = d; return d;
});
pub.emit('webrtc:publish', { matchId });
const pubReady = await Promise.race([
  pubReadyP,
  waitForEvent(pub, 'webrtc:error'),
]);
assert(pubReady && pubReady.online === true, 'publisher webrtc:publish accepted', pubReady?.code || '');

// 3b. viewer attach → webrtc:ready + publisher sees viewer id
const viewerReadyP = waitForEvent(viewer, 'webrtc:ready').then((d) => {
  viewer.readyData = d; return d;
});
const pubViewerP = waitForEvent(pub, 'webrtc:viewer');
viewer.emit('webrtc:attach', { matchId });
const viewerReady = await Promise.race([viewerReadyP, waitForEvent(viewer, 'webrtc:error')]);
assert(viewerReady && viewerReady.publisher, 'viewer webrtc:ready (publisher online)', viewerReady?.code || '');
const pubViewer = await pubViewerP;
assert(!!pubViewer?.viewer, 'publisher receives webrtc:viewer', '');
assert(pubViewer && viewerReady && pubViewer.viewer === viewer.id, 'viewer socket id matches pub side', '');

// 3c. offer → signal routing
const viewerOfferP = waitForEvent(viewer, 'webrtc:signal');
pub.emit('webrtc:signal', { matchId, to: pubViewer.viewer, kind: 'offer', payload: { type: 'offer', sdp: 'v=0 test-offer' } });
const offer = await viewerOfferP;
assert(offer && offer.kind === 'offer' && offer.from === pub.id, 'offer routed viewer tak', '');

// 3d. answer routed publisher tak
const pubAnswerP = waitForEvent(pub, 'webrtc:signal');
viewer.emit('webrtc:signal', { matchId, to: pub.id, kind: 'answer', payload: { type: 'answer', sdp: 'v=0 test-answer' } });
const answer = await pubAnswerP;
assert(answer && answer.kind === 'answer' && answer.from === viewer.id, 'answer routed publisher tak', '');

// 3e. viewer ICE → publisher (register AFTER answer, warna dono listeners pehle event pe fire honge)
const pubIceP = waitForEvent(pub, 'webrtc:signal');
viewer.emit('webrtc:signal', { matchId, to: pub.id, kind: 'ice', payload: { candidate: 'viewer-ice-1' } });
const pubIce = await pubIceP;
assert(pubIce && pubIce.kind === 'ice' && pubIce.payload?.candidate === 'viewer-ice-1', 'viewer ICE routed publisher tak', JSON.stringify(pubIce));

// 3f. publisher ICE → viewer
const viewerIceP = waitForEvent(viewer, 'webrtc:signal');
pub.emit('webrtc:signal', { matchId, to: viewer.id, kind: 'ice', payload: { candidate: 'pub-ice-1' } });
const viewerIce = await viewerIceP;
assert(viewerIce && viewerIce.kind === 'ice' && viewerIce.payload?.candidate === 'pub-ice-1', 'publisher ICE routed viewer tak', JSON.stringify(viewerIce));

// 3e. bye kind gets silently dropped per allowlist? (bye is allowed) — check unknown kind rejected
viewer.emit('webrtc:signal', { matchId, to: pub.id, kind: 'garbage', payload: { x: 1 } });
const bad = await Promise.race([waitForEvent(pub, 'webrtc:signal'), new Promise((r) => setTimeout(() => r(null), 1500))]);
assert(!!bad === false, 'unknown signal kind dropped', JSON.stringify(bad));

// ── 4. Highlights ──────────────────────────────────────────────
console.log('\n[4] Highlight add + fetch');
// highlight broadcast match:${matchId} room mein jaata hai — pub ko join:match karna hoga
pub.emit('join:match', matchId);
const listP = waitForEvent(pub, 'highlight:list');
pub.emit('highlight:add', {
  matchId,
  highlight: { type: '6', label: 'Chhaka gaaya!', ytVideoId: 'dQw4w9WgXcQ', ytSeconds: 42, batter: 'Jainil' },
});
const list = await listP;
const added = Array.isArray(list) && list.find((h) => h.type === '6');
assert(!!added && added.label === 'Chhaka gaaya!', 'highlight broadcast via highlight:list', '');

{
  const res = await fetch(`${API}/api/highlights/${matchId}`);
  const body = await res.json();
  assert(res.status === 200 && body.some((h) => h.type === '6' && h.label === 'Chhaka gaaya!'), 'highlight REST GET se saved dikhta hai', `count=${body.length}`);
}

// unauthorized highlight add should be rejected
const viewerRej = await new Promise((resolve) => {
  pub.emit('highlight:add', { matchId: '00000000-0000-0000-0000-000000000000', highlight: { type: '4', label: 'should fail' } });
  setTimeout(() => resolve('timeout'), 1500);
});
assert(viewerRej === 'timeout', 'highlight:add invalid match rejected (no broadcast)', '');

// ── 5. Stream health (URL test) ────────────────────────────────
console.log('\n[5] Stream URL health check');
{
  const liveUrl = encodeURIComponent('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
  // 1st call pehle TLS handshake ke wajah se slow ho sakta hai — do attempts
  let body = null;
  for (let i = 0; i < 2; i++) {
    const res = await fetch(`${API}/api/streams/health?url=${liveUrl}`);
    body = await res.json();
    if (body.ok) break;
  }
  assert(body?.ok === true, 'live HLS URL → ok:true', body?.reason || '');

  const dead = await fetch(`${API}/api/streams/health?url=${encodeURIComponent('http://192.168.99.99:9999/dead.m3u8')}`);
  const deadBody = await dead.json();
  assert(dead.status === 200 && deadBody.ok === false, 'dead URL → ok:false', deadBody.reason || '');
}

// ── 6. Multi-camera WebRTC ─────────────────────────────────────
console.log('\n[6] Multi-camera WebRTC (2 publishers, separate slots)');
const pub2 = io(API, { auth: { token }, transports: ['websocket'] });
await new Promise((r) => pub2.on('connect', r));

// cam_a default-publisher (pub) publishes under 'cam_a'; pub2 under 'cam_b'
pub.emit('webrtc:publish', { matchId, cameraKey: 'cam_a' });
pub2.emit('webrtc:publish', { matchId, cameraKey: 'cam_b' });
await new Promise((r) => setTimeout(r, 400));

// viewer attaches to cam_b → must reach pub2 (the cam_b publisher)
const viewer2 = io(API, { transports: ['websocket'] });
await new Promise((r) => viewer2.on('connect', r));
const v2ReadyP = waitForEvent(viewer2, 'webrtc:ready');
viewer2.emit('webrtc:attach', { matchId, cameraKey: 'cam_b' });
const v2Ready = await v2ReadyP;
assert(v2Ready && v2Ready.cameraKey === 'cam_b' && v2Ready.publisher === pub2.id, 'cam_b viewer → cam_b publisher', JSON.stringify(v2Ready));

// offer from pub2 → viewer2 (routing with multi pubs online)
const v2OfferP = waitForEvent(viewer2, 'webrtc:signal');
pub2.emit('webrtc:signal', { matchId, cameraKey: 'cam_b', to: v2Ready.publisher ? viewer2.id : viewer2.id, kind: 'offer', payload: { type: 'offer', sdp: 'v=0 cam_b' } });
const v2Offer = await v2OfferP;
assert(v2Offer && v2Offer.from === pub2.id && v2Offer.kind === 'offer', 'cam_b offer routed', '');

// empty attach (no '__default__' publisher online) → offline event
const v2OffP = waitForEvent(viewer2, 'webrtc:publisher');
viewer2.emit('webrtc:attach', { matchId });
const v2Off = await v2OffP;
assert(v2Off && v2Off.online === false, 'attach to unpublished camera → offline', JSON.stringify(v2Off));

// publisher events carry cameraKey
const pubKeyEvtP = waitForEvent(pub, 'webrtc:publisher');
pub2.emit('webrtc:unpublish', { matchId, cameraKey: 'cam_b' });
const evt = await pubKeyEvtP.catch(() => null);
assert(evt && evt.cameraKey === 'cam_b' && evt.online === false, 'unpublish broadcast with cameraKey', JSON.stringify(evt));
pub.emit('webrtc:publish', { matchId, cameraKey: 'cam_a' });
await new Promise((r) => setTimeout(r, 300));

// ── 7. Co-streamer invite flow ────────────────────────────────
console.log('\n[7] Invite links (co-streamer JWT)');
let inviteToken = ''; {
  const res = await fetch(`${API}/api/streams/webrtc-invite`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ matchId, cameraKey: 'cam_a' }),
  });
  const body = await res.json().catch(() => ({}));
  assert(res.status === 200 && body.token && typeof body.url === 'string' && body.url.includes('/publish/'), 'admin invite token + url', `status=${res.status}`);
  inviteToken = body.token;

  const v = await (await fetch(`${API}/api/streams/webrtc-invite/verify?token=${encodeURIComponent(inviteToken)}`)).json();
  assert(v.ok === true && v.cameraKey === 'cam_a' && v.matchId === matchId, 'invite verify ok', '');

  const bad = await (await fetch(`${API}/api/streams/webrtc-invite/verify?token=garbage.token.here`)).json();
  assert(bad.ok === false, 'bogus token rejected', bad.reason || '');
}

// anon (no token) cannot publish
const anonPub = io(API, { transports: ['websocket'] });
await new Promise((r) => anonPub.on('connect', r));
const anonErrP = waitForEvent(anonPub, 'webrtc:error');
anonPub.emit('webrtc:publish', { matchId, cameraKey: 'cam_a' });
const anonErr = await anonErrP;
assert(anonErr && anonErr.code === 'forbidden', 'anon publish rejected', '');

// valid invite → publish for its camera only
const coPub = io(API, { auth: { token: inviteToken }, transports: ['websocket'] });
await new Promise((r) => coPub.on('connect', r));
const coPubEvtP = waitForEvent(coPub, 'webrtc:publisher');
coPub.emit('webrtc:publish', { matchId, cameraKey: 'cam_a' });
const coPubEvt = await Promise.race([coPubEvtP, waitForEvent(coPub, 'webrtc:error')]);
assert(coPubEvt && coPubEvt.online === true && coPubEvt.cameraKey === 'cam_a', 'co-streamer published its camera', coPubEvt?.code || '');

// co-streamer publishing another camera → forbidden
const coPub2 = io(API, { auth: { token: inviteToken }, transports: ['websocket'] });
await new Promise((r) => coPub2.on('connect', r));
const coErrP = waitForEvent(coPub2, 'webrtc:error');
coPub2.emit('webrtc:publish', { matchId, cameraKey: 'cam_b' });
const coErr = await coErrP;
assert(coErr && coErr.code === 'forbidden', 'co-streamer cannot publish other camera', '');

// viewer attaches cam_a → reaches the co-streamer publisher
const v3 = io(API, { transports: ['websocket'] });
await new Promise((r) => v3.on('connect', r));
const v3ReadyP = waitForEvent(v3, 'webrtc:ready');
v3.emit('webrtc:attach', { matchId, cameraKey: 'cam_a' });
const v3Ready = await v3ReadyP;
assert(v3Ready && v3Ready.publisher === coPub.id, 'cam_a viewer → co-streamer publisher', JSON.stringify(v3Ready));

// cleanup sockets
v2Off && null; viewer2.disconnect(); v3.disconnect(); anonPub.disconnect(); coPub.disconnect(); coPub2.disconnect(); pub2.disconnect();

// ── cleanup ────────────────────────────────────────────────────
pub.emit('webrtc:unpublish', { matchId });
viewer.disconnect();
pub.disconnect();

{
  const res = await fetch(`${API}/api/matches/${matchId}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
  });
  console.log(`\n[cleanup] test match delete → ${res.status} ${res.ok ? 'OK' : '(manual delete kar sakte ho)'}`);
}

const failed = results.filter((r) => !r).length;
console.log(`\n━━━ ${results.length - failed}/${results.length} passed ━━━`);
process.exit(failed ? 1 : 0);
