'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { AdminNavbar, AdminTabs, AdminAlerts } from '@/components/AdminShared';
import AdminMatchesTab from '@/components/AdminMatchesTab';
import AdminStreamsTab, { type StreamSource } from '@/components/AdminStreamsTab';
import type { InviteInfo } from '@/components/InviteLinkBox';
import { AdminScoreTab, AdminSetupTab, AdminAdsTab } from '@/components/AdminOtherTabs';
import AdminGuide from '@/components/AdminGuide';
import Watermark from '@/components/Watermark';

interface Match { id: string; title: string; venue: string; status: string; match_date: string; streaming_enabled: boolean; team_home?: string; team_away?: string; team_logo_home?: string; team_logo_away?: string; }
interface Stream { id: string; match_id: string; camera_name: string; rtmp_key: string; hls_url: string; stream_key: string; is_active: boolean; }
interface Ad { id: string; title: string; image_url: string; link_url: string | null; display_order: number; is_active: boolean; cloudinary_public_id: string; }

type Tab = 'matches' | 'streams' | 'score' | 'setup' | 'advertise';

const TAB_META: Record<Tab, { title: string; sub: string }> = {
  matches:   { title: 'Matches',  sub: 'Create matches, manage teams aur status' },
  streams:   { title: 'Streams',  sub: 'Camera URLs — viewers inhe live dekhte hain' },
  score:     { title: 'Score',    sub: 'Ball-by-ball scorer console + AI commentary' },
  setup:     { title: 'Setup',    sub: 'WebRTC (apna mobile) ya YouTube URL — 2 tareeka' },
  advertise: { title: 'Ads',      sub: 'Ad slider uploads aur break control' },
};

export default function AdminPage() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('matches');
  const [matches, setMatches] = useState<Match[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [invites, setInvites] = useState<Record<string, InviteInfo>>({});
  const socketRef = useRef<Socket | null>(null);

  const [logoUploads, setLogoUploads] = useState<Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>>({});
  const [ads, setAds] = useState<Ad[]>([]);
  const [adSlots, setAdSlots] = useState<{ file: File; preview: string; title: string; link: string; tempId: string; uploading: boolean; saved: boolean }[]>([]);
  const [adSaving, setAdSaving] = useState(false);
  const [sliderActive, setSliderActive] = useState(false);
  const [adMatchId, setAdMatchId] = useState('');

  // Match form
  const [mTitle, setMTitle] = useState('');
  const [mVenue, setMVenue] = useState('');
  const [mDate, setMDate] = useState('');
  const [mStatus, setMStatus] = useState('upcoming');
  const [mLoading, setMLoading] = useState(false);
  const [mTeamHome, setMTeamHome] = useState('');
  const [mTeamAway, setMTeamAway] = useState('');
  const [mLogoHomeFile, setMLogoHomeFile] = useState<File | null>(null);
  const [mLogoAwayFile, setMLogoAwayFile] = useState<File | null>(null);
  const [mLogoHomePreview, setMLogoHomePreview] = useState('');
  const [mLogoAwayPreview, setMLogoAwayPreview] = useState('');

  // Stream form
  const [sMatchId, setSMatchId] = useState('');
  const [sCamName, setSCamName] = useState('');
  const [sRtmpKey, setSRtmpKey] = useState('');
  const [sHlsUrl, setSHlsUrl] = useState('');
  const [sLoading, setSLoading] = useState(false);
  const [selectedMatchForScore, setSelectedMatchForScore] = useState('');

  useEffect(() => {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  socketRef.current = appSocket(API);
  return () => { socketRef.current?.disconnect(); };
  }, []);

  useEffect(() => {
  if (!_hasHydrated) return;
  if (!isAuthenticated()) { router.replace('/login'); return; }
  if (user?.role !== 'admin') { router.replace('/home'); return; }
  loadAll(); loadAds();
  }, [_hasHydrated, user]);

  async function loadAll() {
  setLoading(true);
  try {
  const m = await apiFetch('/api/matches/mine', {}, token || undefined);
  setMatches(m);
  const allStreams: Stream[] = [];
  for (const match of m) {
  const s = await apiFetch(`/api/streams/${match.id}`, {}, token || undefined).catch(() => []);
  allStreams.push(...s);
  }
  setStreams(allStreams);
  } catch { setErr('Failed to load data'); }
  finally { setLoading(false); }
  }

  async function loadAds() {
  try { setAds(await apiFetch('/api/advertisements/all', {}, token || undefined)); } catch {}
  }

  async function createMatch(e: React.FormEvent) {
  e.preventDefault(); setMLoading(true); setErr(''); setMsg('');
  try {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  // Upload logos first if provided
  let homeTemp = ''; let awayTemp = '';
  if (mLogoHomeFile) {
  const form = new FormData(); form.append('logo', mLogoHomeFile);
  const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const json = await res.json(); if (res.ok) homeTemp = json.temp_public_id;
  }
  if (mLogoAwayFile) {
  const form = new FormData(); form.append('logo', mLogoAwayFile);
  const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const json = await res.json(); if (res.ok) awayTemp = json.temp_public_id;
  }
  // Create match with team names
  const autoTitle = mTeamHome && mTeamAway && !mTitle.toLowerCase().includes('vs')
  ? `${mTeamHome} vs ${mTeamAway}`
  : mTitle;
  const created = await apiFetch('/api/matches', { method: 'POST', body: JSON.stringify({ title: autoTitle, venue: mVenue, match_date: mDate || null, status: mStatus, team_home: mTeamHome, team_away: mTeamAway }) }, token || undefined);
  // Save logos if uploaded
  if (homeTemp || awayTemp) {
  await apiFetch(`/api/matches/${created.id}`, { method: 'PATCH', body: JSON.stringify({ ...(homeTemp ? { team_logo_home_temp: homeTemp } : {}), ...(awayTemp ? { team_logo_away_temp: awayTemp } : {}) }) }, token || undefined);
  }
  setMsg('Match created!');
  setMTitle(''); setMVenue(''); setMDate(''); setMStatus('upcoming');
  setMTeamHome(''); setMTeamAway('');
  setMLogoHomeFile(null); setMLogoAwayFile(null);
  setMLogoHomePreview(''); setMLogoAwayPreview('');
  loadAll();
  } catch (e: any) { setErr(e.message); } finally { setMLoading(false); }
  }

  async function createStream(e: React.FormEvent, source: StreamSource) {
  e.preventDefault(); setSLoading(true); setErr(''); setMsg('');
  const isWebrtc = source === 'webrtc';
  try {
  const camKey = sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_');
  const created = await apiFetch('/api/streams', {
    method: 'POST',
    body: JSON.stringify({
      match_id: sMatchId,
      camera_name: sCamName,
      rtmp_key: camKey,
      hls_url: isWebrtc ? 'webrtc' : sHlsUrl,
      stream_key: camKey,
    }),
  }, token || undefined);
  if (isWebrtc) {
    const cameraKey = created?.rtmp_key || camKey;
    const matchTitle = matches.find(m => m.id === sMatchId)?.title;
    if (created?.invite) {
      const invite: InviteInfo = {
        ...created.invite,
        matchId: sMatchId,
        cameraKey,
        cameraName: created.invite.cameraName || sCamName,
        matchTitle: created.invite.matchTitle || matchTitle || '',
      };
      setInvites(prev => ({ ...prev, [`${sMatchId}:${cameraKey}`]: invite }));
    } else {
      await generateInvite(sMatchId, cameraKey, sCamName, matchTitle);
    }
    setMsg('WebRTC camera ready — invite link neeche camera card mein hai. Copy/WhatsApp karke dost ko bhejo.');
  } else {
    setMsg('Stream added!');
  }
  setSMatchId(''); setSCamName(''); setSRtmpKey(''); setSHlsUrl(''); loadAll();
  } catch (err: any) { setErr(err.message); } finally { setSLoading(false); }
  }

  async function generateInvite(matchId: string, cameraKey: string, cameraName?: string, matchTitle?: string): Promise<InviteInfo | null> {
  try {
    const res = await apiFetch('/api/streams/webrtc-invite', {
      method: 'POST',
      body: JSON.stringify({ matchId, cameraKey }),
    }, token || undefined);
    const invite: InviteInfo = {
      ...res,
      matchId,
      cameraKey,
      cameraName: res.cameraName || cameraName || cameraKey,
      matchTitle: res.matchTitle || matchTitle || matches.find(m => m.id === matchId)?.title || '',
    };
    setInvites(prev => ({ ...prev, [`${matchId}:${cameraKey}`]: invite }));
    return invite;
  } catch (err: any) { setErr(err.message); return null; }
  }

  async function toggleStream(id: string, current: boolean) {
  try { await apiFetch(`/api/streams/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function updateStreamUrl(id: string, hls_url: string) {
  if (!hls_url.trim()) return;
  try { await apiFetch(`/api/streams/${id}`, { method: 'PATCH', body: JSON.stringify({ hls_url: hls_url.trim() }) }, token || undefined); setMsg('Stream URL updated!'); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function updateMatchStatus(id: string, status: string) {
  try { await apiFetch(`/api/matches/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, token || undefined); setMsg('Status updated!'); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function toggleStreaming(id: string, current: boolean) {
  try { await apiFetch(`/api/matches/${id}`, { method: 'PATCH', body: JSON.stringify({ streaming_enabled: !current }) }, token || undefined); setMsg(`Streaming ${!current ? 'enabled' : 'disabled'}!`); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function deleteMatch(id: string) {
  if (!confirm('Delete this match? Its streams will be deleted too.')) return;
  try { await apiFetch(`/api/matches/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Match deleted'); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function uploadTeamLogo(matchId: string, side: 'home' | 'away', file: File) {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: true } }));
  try {
  const form = new FormData(); form.append('logo', file);
  const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const json = await res.json(); if (!res.ok) throw new Error(json.error);
  const preview = URL.createObjectURL(file);
  setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false, ...(side === 'home' ? { homeTemp: json.temp_public_id, homePreview: preview } : { awayTemp: json.temp_public_id, awayPreview: preview }) } }));
  } catch (e: any) { setErr(e.message); setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false } })); }
  }

  async function saveTeamLogos(matchId: string) {
  const lu = logoUploads[matchId]; if (!lu || (!lu.homeTemp && !lu.awayTemp)) return;
  try {
  await apiFetch(`/api/matches/${matchId}`, { method: 'PATCH', body: JSON.stringify({ ...(lu.homeTemp ? { team_logo_home_temp: lu.homeTemp } : {}), ...(lu.awayTemp ? { team_logo_away_temp: lu.awayTemp } : {}) }) }, token || undefined);
  setMsg('Team logos saved!'); setLogoUploads(prev => ({ ...prev, [matchId]: { uploading: false } })); loadAll();
  } catch (e: any) { setErr(e.message); }
  }

  async function deleteStream(id: string) {
  if (!confirm('Delete this stream?')) return;
  try { await apiFetch(`/api/streams/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Stream deleted'); loadAll(); }
  catch (e: any) { setErr(e.message); }
  }

  async function inviteWebrtc(s: Stream): Promise<InviteInfo | null> {
  if (!s.rtmp_key) { setErr('Is stream row mein camera key nahi hai — edit karo'); return null; }
  const invite = await generateInvite(s.match_id, s.rtmp_key, s.camera_name);
  if (invite) setMsg('Invite link ready — camera card mein Copy/WhatsApp button hai. 24h valid.');
  return invite;
  }

  type AddedWebrtcCam = { matchId: string; cameraKey: string; name: string; invite: InviteInfo | null };

  async function addWebrtcCam(matchId: string, camName: string): Promise<AddedWebrtcCam | null> {
  if (!matchId || !camName.trim()) return null;
  const name = camName.trim();
  try {
  const created = await apiFetch('/api/streams', {
    method: 'POST',
    body: JSON.stringify({ match_id: matchId, camera_name: name, hls_url: 'webrtc' }),
  }, token || undefined);
  const cameraKey = created?.rtmp_key || name.toLowerCase().replace(/\s+/g, '_');
  let invite: InviteInfo | null = null;
  if (created?.invite) {
    invite = {
      ...created.invite,
      matchId,
      cameraKey,
      cameraName: created.invite.cameraName || name,
    };
    setInvites(prev => ({ ...prev, [`${matchId}:${cameraKey}`]: invite as InviteInfo }));
  } else {
    invite = await generateInvite(matchId, cameraKey, name);
  }
  setMsg('WebRTC camera + invite link ready — link copy karke dost ko bhejo.');
  loadAll();
  return { matchId, cameraKey, name, invite };
  } catch (err: any) { setErr(err.message); return null; }
  }

  function forceReloadStream(matchId: string) {
  if (!socketRef.current) return;
  socketRef.current.emit('join:match', matchId);
  socketRef.current.emit('stream:reload', { matchId });
  setMsg('Stream reload signal bheja!');
  }

  async function toggleAdBreak(newVal: boolean) {
  if (!adMatchId) { setErr('Choose a match first'); return; }
  setSliderActive(newVal);
  if (!socketRef.current) return;
  socketRef.current.emit('join:match', adMatchId);
  socketRef.current.emit('ad:break', { matchId: adMatchId, isActive: newVal });
  setMsg(newVal ? 'Ad break started' : 'Ad break ended');
  }

  function onAdFilesSelected(files: FileList) {
  const remaining = 10 - ads.length;
  const picked = Array.from(files).slice(0, remaining);
  if (!picked.length) { setErr('Max 10 ads allowed.'); return; }
  setAdSlots(picked.map(file => ({ file, preview: URL.createObjectURL(file), title: '', link: '', tempId: '', uploading: false, saved: false })));
  }

  async function uploadAllSlots() {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  await Promise.all(adSlots.map(async (slot, i) => {
  if (slot.tempId || slot.saved) return;
  setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: true } : s));
  try {
  const form = new FormData(); form.append('image', slot.file);
  const res = await fetch(`${API}/api/advertisements/upload-temp`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const json = await res.json(); if (!res.ok) throw new Error(json.error);
  setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, tempId: json.temp_public_id, uploading: false } : s));
  } catch (e: any) { setErr(e.message); setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: false } : s)); }
  }));
  setMsg('Images uploaded. Add a title and link, then save.');
  }

  async function saveAllAds() {
  setAdSaving(true); setErr(''); let saved = 0;
  await Promise.all(adSlots.map(async (slot, i) => {
  if (!slot.tempId || !slot.title.trim() || slot.saved) return;
  try {
  await apiFetch('/api/advertisements', { method: 'POST', body: JSON.stringify({ temp_public_id: slot.tempId, title: slot.title, link_url: slot.link, display_order: ads.length + i }) }, token || undefined);
  setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, saved: true } : s)); saved++;
  } catch (e: any) { setErr(e.message); }
  }));
  setMsg(`${saved} ad${saved > 1 ? 's' : ''} saved`); setAdSlots([]); loadAds(); setAdSaving(false);
  }

  async function toggleAd(id: string, current: boolean) {
  try { await apiFetch(`/api/advertisements/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined); loadAds(); }
  catch (e: any) { setErr(e.message); }
  }

  async function deleteAd(id: string) {
  if (!confirm('Delete this ad?')) return;
  try { await apiFetch(`/api/advertisements/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Ad deleted'); loadAds(); }
  catch (e: any) { setErr(e.message); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated() || user?.role !== 'admin') return null;

  return (
    <> 
    <AdminGuide />
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] font-sans">

  {/* Ambient */}
  <div className="fixed inset-0 pointer-events-none overflow-hidden">
  <div />
  <div />
  </div>

  <div className="relative flex flex-col min-h-screen">
  <Watermark />

  <AdminNavbar email={user.email} onHelp={() => window.dispatchEvent(new Event('gc-admin-guide-open'))} />

  <main className="relative max-w-4xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-5">

  {/* Anton masthead — follows the active tab */}
  <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--gc-border)] pb-4">
  <div className="min-w-0">
  <h1 className="font-anton text-[clamp(30px,4.5vw,44px)] leading-none tracking-[0.01em]">
  {TAB_META[tab].title}
  </h1>
  <p className="text-[13.5px] text-[var(--gc-text-2)] mt-2">{TAB_META[tab].sub}</p>
  </div>
  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] px-2.5 py-1 text-[12px] font-medium text-[var(--gc-ochre-ink)] shrink-0">
  <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)]" aria-hidden="true" />
  Organiser desk
  </span>
  </header>

  <AdminTabs active={tab} onChange={t => setTab(t as Tab)} />

  <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

  <div key={tab} className="opacity-0 animate-fade-in flex flex-col gap-5" style={{ animationFillMode: 'forwards' }}>
  {tab === 'matches' && (
  <AdminMatchesTab
  matches={matches} loading={loading}
  mTitle={mTitle} setMTitle={setMTitle}
  mVenue={mVenue} setMVenue={setMVenue}
  mDate={mDate} setMDate={setMDate}
  mStatus={mStatus} setMStatus={setMStatus}
  mLoading={mLoading} logoUploads={logoUploads}
  onCreateMatch={createMatch}
  onUpdateStatus={updateMatchStatus}
  onToggleStreaming={toggleStreaming}
  onDeleteMatch={deleteMatch}
  onUploadLogo={uploadTeamLogo}
  onSaveLogos={saveTeamLogos}
  onGoToStreams={id => { setTab('streams'); setSMatchId(id); }}
  mTeamHome={mTeamHome} setMTeamHome={setMTeamHome}
  mTeamAway={mTeamAway} setMTeamAway={setMTeamAway}
  mLogoHomeFile={mLogoHomeFile} setMLogoHomeFile={setMLogoHomeFile}
  mLogoAwayFile={mLogoAwayFile} setMLogoAwayFile={setMLogoAwayFile}
  mLogoHomePreview={mLogoHomePreview} setMLogoHomePreview={setMLogoHomePreview}
  mLogoAwayPreview={mLogoAwayPreview} setMLogoAwayPreview={setMLogoAwayPreview}
  />
  )}

  {tab === 'streams' && (
  <AdminStreamsTab
  matches={matches} streams={streams} loading={loading}
  sMatchId={sMatchId} setSMatchId={setSMatchId}
  sCamName={sCamName} setSCamName={setSCamName}
  sRtmpKey={sRtmpKey} setSRtmpKey={setSRtmpKey}
  sHlsUrl={sHlsUrl} setSHlsUrl={setSHlsUrl}
  sLoading={sLoading}
  onCreateStream={createStream}
  onToggle={toggleStream}
  onDelete={deleteStream}
  onUpdateUrl={updateStreamUrl}
  onForceReload={forceReloadStream}
  onInvite={inviteWebrtc}
  invites={invites}
  />
  )}

  {tab === 'score' && (
  <AdminScoreTab matches={matches} selected={selectedMatchForScore} onSelect={setSelectedMatchForScore} />
  )}

  {tab === 'setup' && (
  <AdminSetupTab
  matches={matches}
  webrtcCams={streams.filter(s => (s.hls_url || '').trim().toLowerCase() === 'webrtc').map(s => ({ matchId: s.match_id, cameraKey: s.rtmp_key, name: s.camera_name }))}
  onAddWebrtcCam={addWebrtcCam}
  invites={invites}
  onGenerateInvite={generateInvite}
  onGoToStreams={() => setTab('streams')}
  />
  )}

  {tab === 'advertise' && (
  <AdminAdsTab
  ads={ads} adSlots={adSlots} adSaving={adSaving}
  sliderActive={sliderActive} token={token}
  matches={matches} adMatchId={adMatchId} setAdMatchId={setAdMatchId}
  onToggleAdBreak={toggleAdBreak}
  onAdFilesSelected={onAdFilesSelected}
  onUploadAllSlots={uploadAllSlots}
  onSaveAllAds={saveAllAds}
  onToggleAd={toggleAd}
  onDeleteAd={deleteAd}
  setAdSlots={setAdSlots}
  />
  )}
  </div>
  </main>
  </div>
  </div>
  </>
  );
}
