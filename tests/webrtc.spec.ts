/**
 * 🍅 WEBRTC SIGNALING TESTS — full backend chain, no browser/camera needed
 *
 * Run: npx playwright test tests/webrtc.spec.ts --project=api --reporter=list
 *
 * Kya test hota hai (server is signaling-only; media is P2P browser-side):
 *  - Auth: anonymous publish reject ('forbidden')
 *  - No publisher: viewer attach → webrtc:publisher online:false
 *  - Admin publish → echo online:true → viewer attach → webrtc:ready
 *    → offer → answer → ICE dono taraf route hota hai
 *  - Co-streamer invite: POST /api/streams/webrtc-invite → token se publish,
 *    galat camera slot reject, verify endpoint binding check
 *  - Camera isolation: ek match ke 2 camera slots apne-apne scoped hain
 *  - Slot collision: dusra publisher same slot pe 'slot_taken' reject,
 *    publisher disconnect hone par slot vapis free (stale takeover)
 *  - Mesh cap: 8 viewer + publisher ok, 9th viewer room_full,
 *    slot disconnect par free ho jaata hai
 *  - Unpublish / viewer disconnect cleanup
 */

import { test, expect, request as pwRequest } from '@playwright/test';
import { io, Socket } from 'socket.io-client';

const API = 'http://localhost:4000';
const RUN_ID = Date.now();

const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com';
const ADMIN_PASS = process.env.TEST_ADMIN_PASSWORD || '';

let adminToken = '';
let matchId = '';

function connect(token?: string): Socket {
  return io(API, {
    transports: ['websocket'],
    auth: token ? { token } : {},
  });
}

/** socket event ko wait karo (timeout par error) */
function waitEvent<T = any>(sock: Socket, ev: string, ms = 8000): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`⏱ timeout waiting for "${ev}"`)), ms);
    sock.once(ev, (d: T) => { clearTimeout(t); res(d); });
  });
}

/** pehla event jo in list me se aayega wahi return karo */
function waitAny(sock: Socket, events: string[], ms = 8000): Promise<[string, any]> {
  return new Promise((res, rej) => {
    const timers: NodeJS.Timeout[] = [];
    const offs: (() => void)[] = [];
    const t = setTimeout(() => rej(new Error(`⏱ timeout waiting for one of: ${events.join(', ')}`)), ms);
    timers.push(t);
    for (const ev of events) {
      const handler = (d: any) => {
        clearTimeout(t);
        for (const off of offs) off();
        res([ev, d]);
      };
      sock.once(ev, handler);
      offs.push(() => sock.off(ev, handler));
    }
  });
}

/** viewer attach result normalise karo */
async function attach(sock: Socket, mid: string, cam: string): Promise<'ready' | 'full' | 'offline'> {
  sock.emit('webrtc:attach', { matchId: mid, cameraKey: cam });
  const [ev, d] = await waitAny(sock, ['webrtc:ready', 'webrtc:error', 'webrtc:publisher']);
  if (ev === 'webrtc:ready') return 'ready';
  if (ev === 'webrtc:error') return d?.code === 'room_full' ? 'full' : 'error';
  return d?.online === false ? 'offline' : 'error';
}

const closeAll = (...sockets: (Socket | undefined)[]) =>
  sockets.forEach((s) => { try { s?.disconnect(); } catch {} });

test.describe.serial('WebRTC signaling', () => {

  test.beforeAll(async () => {
    if (!ADMIN_PASS) {
      console.log('⚠️  TEST_ADMIN_PASSWORD missing — tests will skip');
      return;
    }
    const ctx = await pwRequest.newContext();

    const login = await ctx.post(`${API}/api/auth/login`, {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASS },
    });
    expect(login.status()).toBe(200);
    adminToken = (await login.json()).token;
    console.log('✅ Admin logged in');

    const match = await ctx.post(`${API}/api/matches`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { title: `WebRTC Signaling Test ${RUN_ID}`, venue: 'Signaling Ground', status: 'live' },
    });
    expect(match.status()).toBe(201);
    matchId = (await match.json()).id;
    console.log(`✅ Test match created: ${matchId}`);
  });

  test.afterAll(async () => {
    if (!adminToken || !matchId) return;
    const ctx = await pwRequest.newContext();
    await ctx.delete(`${API}/api/matches/${matchId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).catch(() => {});
  });

  test('❌ anonymous publish → webrtc:error forbidden', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const anon = connect();
    const err = waitEvent<{ code: string }>(anon, 'webrtc:error');
    anon.emit('webrtc:publish', { matchId, cameraKey: 'cam-x' });
    const d = await err;
    expect(d.code).toBe('forbidden');
    closeAll(anon);
  });

  test('✅ attach with no publisher → webrtc:publisher online:false', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const viewer = connect();
    const offline = waitEvent<{ online: boolean }>(viewer, 'webrtc:publisher');
    viewer.emit('webrtc:attach', { matchId, cameraKey: 'cam-ghost' });
    const d = await offline;
    expect(d.online).toBe(false);
    closeAll(viewer);
  });

  test('✅ admin publish → attach → offer → answer + ICE dono taraf route', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const publisher = connect(adminToken);
    const viewer = connect();
    // unpublish/offline jaise ROOM-broadcast events receive karne ke liye
    // viewer ka match room joinna zaroori hai — warna room fanout miss
    viewer.on('connect', () => viewer.emit('join:match', matchId));

    // publish → server echo
    const pubEcho = waitEvent<{ online: boolean }>(publisher, 'webrtc:publisher');
    publisher.emit('webrtc:publish', { matchId }); // default camera
    expect((await pubEcho).online).toBe(true);

    // viewer attach → ready with publisher socketId; publisher gets webrtc:viewer
    const ready = waitEvent<{ publisher: string }>(viewer, 'webrtc:ready');
    const viewerNotice = waitEvent<{ viewer: string }>(publisher, 'webrtc:viewer');
    viewer.emit('webrtc:attach', { matchId });
    const [readyData, viewerData] = await Promise.all([ready, viewerNotice]);
    expect(readyData.publisher).toBe(publisher.id);
    expect(viewerData.viewer).toBe(viewer.id);

    // publisher → offer
    const offerReceived = waitEvent<{ from: string; kind: string; payload: any }>(viewer, 'webrtc:signal');
    publisher.emit('webrtc:signal', {
      matchId, to: viewer.id, kind: 'offer',
      payload: { type: 'offer', sdp: 'FAKE-SDP-OFFER' },
    });
    const offer = await offerReceived;
    expect(offer.kind).toBe('offer');
    expect(offer.from).toBe(publisher.id);
    expect(offer.payload.sdp).toBe('FAKE-SDP-OFFER');

    // viewer → answer
    const answerReceived = waitEvent<{ from: string; kind: string; payload: any }>(publisher, 'webrtc:signal');
    viewer.emit('webrtc:signal', {
      matchId, to: publisher.id, kind: 'answer',
      payload: { type: 'answer', sdp: 'FAKE-SDP-ANSWER' },
    });
    const answer = await answerReceived;
    expect(answer.kind).toBe('answer');
    expect(answer.from).toBe(viewer.id);

    // dono taraf ICE trickle
    const iceAtPublisher = waitEvent<{ kind: string; payload: any }>(publisher, 'webrtc:signal');
    viewer.emit('webrtc:signal', { matchId, to: publisher.id, kind: 'ice', payload: { candidate: 'candidate-viewer-1' } });
    expect((await iceAtPublisher).payload.candidate).toBe('candidate-viewer-1');

    const iceAtViewer = waitEvent<{ kind: string; payload: any }>(viewer, 'webrtc:signal');
    publisher.emit('webrtc:signal', { matchId, to: viewer.id, kind: 'ice', payload: { candidate: 'candidate-pub-1' } });
    expect((await iceAtViewer).payload.candidate).toBe('candidate-pub-1');

    // unpublish → viewer ko offline notification
    const goneOffline = waitEvent<{ online: boolean }>(viewer, 'webrtc:publisher');
    publisher.emit('webrtc:unpublish', { matchId });
    expect((await goneOffline).online).toBe(false);

    closeAll(publisher, viewer);
  });

  test('✅ co-streamer invite: token se publish ho, galat camera reject, verify binding', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    // invite banao (real endpoint — co-streamer JWT binding ke saath)
    const ctx = await pwRequest.newContext();
    const inv = await ctx.post(`${API}/api/streams/webrtc-invite`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { matchId, cameraKey: 'boundary-cam' },
    });
    expect(inv.status()).toBe(200);
    const inviteData = await inv.json();
    expect(inviteData.token).toBeTruthy();
    expect(inviteData.url).toContain('/publish/');

    // verify endpoint binding check (publish page yahi karta hai)
    const chk = await ctx.get(`${API}/api/streams/webrtc-invite/verify?token=${encodeURIComponent(inviteData.token)}`);
    expect(chk.status()).toBe(200);
    const v = await chk.json();
    expect(v.ok).toBe(true);
    expect(v.matchId).toBe(matchId);
    expect(v.cameraKey).toBe('boundary-cam');

    // co-streamer publish uske bound camera pe
    const co = connect(inviteData.token);
    const echo = waitEvent<{ online: boolean }>(co, 'webrtc:publisher');
    co.emit('webrtc:publish', { matchId, cameraKey: 'boundary-cam' });
    expect((await echo).online).toBe(true);

    // doosre camera slot pe reject
    const rej = waitEvent<{ code: string }>(co, 'webrtc:error');
    co.emit('webrtc:publish', { matchId, cameraKey: 'not-my-cam' });
    expect((await rej).code).toBe('forbidden');

    // uske slot pe viewer attach → offer roundtrip chalna chahiye
    const viewer = connect();
    const ready = waitEvent<{ publisher: string }>(viewer, 'webrtc:ready');
    viewer.emit('webrtc:attach', { matchId, cameraKey: 'boundary-cam' });
    expect((await ready).publisher).toBe(co.id);
    const offerReceived = waitEvent<{ kind: string }>(viewer, 'webrtc:signal');
    co.emit('webrtc:signal', {
      matchId, to: viewer.id, kind: 'offer',
      payload: { type: 'offer', sdp: 'BOUNDARY-OFFER' },
    });
    expect((await offerReceived).kind).toBe('offer');

    closeAll(co, viewer);
  });

  test('✅ camera isolation — 2 slots apne-apne scoped hain', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const pubA = connect(adminToken);
    const pubB = connect(adminToken);
    const viewerA = connect();
    const viewerB = connect();
    // unpublish offline ROOM-broadcasts receive karne ke liye join karo
    viewerA.on('connect', () => viewerA.emit('join:match', matchId));
    viewerB.on('connect', () => viewerB.emit('join:match', matchId));

    const echoA = waitEvent<{ cameraKey: string }>(pubA, 'webrtc:publisher');
    const echoB = waitEvent<{ cameraKey: string }>(pubB, 'webrtc:publisher');
    pubA.emit('webrtc:publish', { matchId, cameraKey: 'mid-cam' });
    pubB.emit('webrtc:publish', { matchId, cameraKey: 'square-cam' });
    expect((await echoA).cameraKey).toBe('mid-cam');
    expect((await echoB).cameraKey).toBe('square-cam');

    const readyA = waitEvent<{ publisher: string }>(viewerA, 'webrtc:ready');
    const readyB = waitEvent<{ publisher: string }>(viewerB, 'webrtc:ready');
    viewerA.emit('webrtc:attach', { matchId, cameraKey: 'mid-cam' });
    viewerB.emit('webrtc:attach', { matchId, cameraKey: 'square-cam' });
    expect((await readyA).publisher).toBe(pubA.id);
    expect((await readyB).publisher).toBe(pubB.id);

    // B ka offer sirf uske viewer ko jaana chahiye — A ko kuch nahi
    const offerB = waitEvent<{ from: string; kind: string }>(viewerB, 'webrtc:signal');
    pubB.emit('webrtc:signal', { matchId, to: viewerB.id, kind: 'offer', payload: { type: 'offer', sdp: 'SQUARE' } });
    const sigB = await offerB;
    expect(sigB.from).toBe(pubB.id);
    expect(sigB.kind).toBe('offer');

    // A unpublish → sirf A ka viewer offline
    const offA = waitEvent<{ online: boolean; cameraKey: string }>(viewerA, 'webrtc:publisher');
    pubA.emit('webrtc:unpublish', { matchId, cameraKey: 'mid-cam' });
    const offAData = await offA;
    expect(offAData.online).toBe(false);
    expect(offAData.cameraKey).toBe('mid-cam');

    // B ka viewer abhi chahiye — usko A ke camera ka offline NAHI milna chahiye
    // (match room broadcast mein doosre camera ke events aate hain, filter karo — jaise WebRTCPlayer karta hai)
    const sneakyOffline = new Promise<string>((res) => {
      const t = setTimeout(() => res('still-online'), 1500);
      viewerB.once('webrtc:publisher', (d: { cameraKey?: string }) => {
        if (d.cameraKey && d.cameraKey !== 'square-cam') return;
        clearTimeout(t);
        res('offline-came');
      });
    });
    expect(await sneakyOffline).toBe('still-online');

    closeAll(pubA, pubB, viewerA, viewerB);
  });

  test('✅ mesh cap — 8 viewers ok, 9th room_full, disconnect par slot freed', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const publisher = connect(adminToken);
    const echo = waitEvent<{ online: boolean }>(publisher, 'webrtc:publisher');
    publisher.emit('webrtc:publish', { matchId, cameraKey: 'cap-cam' });
    expect((await echo).online).toBe(true);

    const viewers: Socket[] = [];
    const results: string[] = [];
    const attachOne = async () => {
      const v = connect();
      const r = await attach(v, matchId, 'cap-cam');
      viewers.push(v);
      results.push(r);
    };
    // 9 viewers: pehle 8 ok, 9th room_full
    for (let i = 0; i < 9; i++) await attachOne();
    expect(results.filter((r) => r === 'ready').length).toBe(8);
    expect(results.filter((r) => r === 'full').length).toBe(1);

    // 2 granted viewer dc → mesh slots free
    viewers[0].disconnect();
    viewers[1].disconnect();
    await new Promise((r) => setTimeout(r, 700));

    // naya viewer ab attach kar sakta hai
    const late = connect();
    expect(await attach(late, matchId, 'cap-cam')).toBe('ready');

    closeAll(publisher, late, ...viewers.slice(2));
  });

  test('🥊 slot collision — dusra publisher same slot pe slot_taken, disconnect par takeover', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');
    const pubA = connect(adminToken);
    const echoA = waitEvent<{ online: boolean }>(pubA, 'webrtc:publisher');
    pubA.emit('webrtc:publish', { matchId, cameraKey: 'dupe-cam' });
    expect((await echoA).online).toBe(true);

    // pubB same slot pe publish karne ki koshish → slot_taken (A ko chhedta nahi)
    const pubB = connect(adminToken);
    const errB = waitEvent<{ code: string }>(pubB, 'webrtc:error');
    pubB.emit('webrtc:publish', { matchId, cameraKey: 'dupe-cam' });
    expect((await errB).code).toBe('slot_taken');

    // A ka viewer abhi bhi A se juda hai — B ka publish viewers chura nahi sakta
    const vA = connect();
    const rA = waitEvent<{ publisher: string }>(vA, 'webrtc:ready');
    vA.emit('webrtc:attach', { matchId, cameraKey: 'dupe-cam' });
    expect((await rA).publisher).toBe(pubA.id);

    // A disconnect → slot free → C naya publish kar sakta hai
    pubA.disconnect();
    await new Promise((r) => setTimeout(r, 500));
    const pubC = connect(adminToken);
    const echoC = waitEvent<{ online: boolean }>(pubC, 'webrtc:publisher');
    pubC.emit('webrtc:publish', { matchId, cameraKey: 'dupe-cam' });
    expect((await echoC).online).toBe(true);

    pubC.emit('webrtc:unpublish', { matchId, cameraKey: 'dupe-cam' });
    closeAll(pubB, vA, pubC);
  });

  test('🎯 highlight clip trigger — event pe chosen publisher ko trigger + REST clip upload', async () => {
    test.skip(!ADMIN_PASS, 'admin password nahi mila');

    // 2 live publishers: alphabetical pehli camera trigger paati hai
    const pubFirst = connect(adminToken);
    const echoF = waitEvent<{ cameraKey: string }>(pubFirst, 'webrtc:publisher');
    pubFirst.emit('webrtc:publish', { matchId, cameraKey: 'aab-cam' });
    const pubLast = connect(adminToken);
    const echoL = waitEvent<{ cameraKey: string }>(pubLast, 'webrtc:publisher');
    pubLast.emit('webrtc:publish', { matchId, cameraKey: 'zzz-cam' });
    expect((await echoF).cameraKey).toBe('aab-cam');
    expect((await echoL).cameraKey).toBe('zzz-cam');

    // admin highlight add → DB row + room broadcast; clip trigger christened publisher on FIRST camera
    const admin = connect(adminToken);
    admin.on('connect', () => admin.emit('join:match', matchId));
    const listWait = waitEvent<any[]>(admin, 'highlight:list');
    const LABEL = `SIX by Tester ${RUN_ID}`;
    admin.emit('highlight:add', {
      matchId,
      highlight: {
        id: `tmp-${RUN_ID}`, type: '6', label: LABEL,
        ytVideoId: '', ytSeconds: 0, batter: 'Tester',
        created_at: new Date().toISOString(),
      },
    });
    const added = (await listWait).find((h) => h.label === LABEL);
    expect(added).toBeTruthy();
    expect(added.id).not.toBe(`tmp-${RUN_ID}`); // DB id aa gaya

    const trigger = waitEvent<{ matchId: string; highlightId: string; cameraKey: string; durationMs: number }>(pubFirst, 'highlight:clip:trigger');
    const t = await trigger;
    expect(t.matchId).toBe(matchId);
    expect(t.highlightId).toBe(added.id);
    expect(t.cameraKey).toBe('aab-cam');
    expect(t.durationMs).toBe(12_000);

    // doosri camera trigger NAHI paati (1 clip per highlight policy)
    const noTrig = new Promise<string>((res) => {
      const to = setTimeout(() => res('no-trigger'), 1200);
      pubLast.once('highlight:clip:trigger', () => { clearTimeout(to); res('got-trigger'); });
    });
    expect(await noTrig).toBe('no-trigger');

    // REST clip upload — admin owner, fake webm bytes → 201 + storage public URL
    const ctx = await pwRequest.newContext();
    const blob = Buffer.alloc(2048, 7);
    const up = await ctx.post(`${API}/api/highlights/${matchId}/${added.id}/clip?ext=webm`, {
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'video/webm' },
      data: blob,
    });
    expect(up.status()).toBe(201);
    const upJson = await up.json();
    expect(upJson.clipUrl).toContain('highlight-clips');

    // highlight:get — clipUrl ab row pe save hai
    const refresh = waitEvent<any[]>(admin, 'highlight:list');
    admin.emit('highlight:get', { matchId });
    const got = (await refresh).find((h) => h.id === added.id);
    expect(got?.clipUrl).toContain('highlight-clips');

    // bina token par upload reject
    const anonUp = await ctx.post(`${API}/api/highlights/${matchId}/${added.id}/clip?ext=webm`, {
      headers: { 'Content-Type': 'video/webm' },
      data: blob,
    });
    expect(anonUp.status()).toBe(401);

    // galti se galat.highlight id → 404
    const bogus = await ctx.post(`${API}/api/highlights/${matchId}/00000000-0000-4000-8000-000000000000/clip?ext=webm`, {
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'video/webm' },
      data: blob,
    });
    expect(bogus.status()).toBe(404);

    closeAll(admin, pubFirst, pubLast);
  });

});
