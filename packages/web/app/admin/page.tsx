'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { AdminNavbar, AdminTabs, AdminAlerts } from '@/components/AdminShared';
import AdminMatchesTab from '@/components/AdminMatchesTab';
import AdminStreamsTab from '@/components/AdminStreamsTab';
import { AdminScoreTab, AdminSetupTab, AdminAdsTab } from '@/components/AdminOtherTabs';

interface Match { id: string; title: string; venue: string; status: string; match_date: string; streaming_enabled: boolean; team_home?: string; team_away?: string; team_logo_home?: string; team_logo_away?: string; }
interface Stream { id: string; match_id: string; camera_name: string; rtmp_key: string; hls_url: string; stream_key: string; is_active: boolean; }
interface Ad { id: string; title: string; image_url: string; link_url: string | null; display_order: number; is_active: boolean; cloudinary_public_id: string; }

type Tab = 'matches' | 'streams' | 'score' | 'setup' | 'advertise';

export default function AdminPage() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('matches');
  const [matches, setMatches] = useState<Match[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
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
  const [mStatus, setMStatus] = useState('live');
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
    if (user?.role !== 'admin') { router.replace('/'); return; }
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
      setMTitle(''); setMVenue(''); setMDate(''); setMStatus('live');
      setMTeamHome(''); setMTeamAway('');
      setMLogoHomeFile(null); setMLogoAwayFile(null);
      setMLogoHomePreview(''); setMLogoAwayPreview('');
      loadAll();
    } catch (e: any) { setErr(e.message); } finally { setMLoading(false); }
  }

  async function createStream(e: React.FormEvent) {
    e.preventDefault(); setSLoading(true); setErr(''); setMsg('');
    try {
      await apiFetch('/api/streams', { method: 'POST', body: JSON.stringify({ match_id: sMatchId, camera_name: sCamName, rtmp_key: sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_'), hls_url: sHlsUrl, stream_key: sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_') }) }, token || undefined);
      setMsg('Stream added!'); setSMatchId(''); setSCamName(''); setSRtmpKey(''); setSHlsUrl(''); loadAll();
    } catch (e: any) { setErr(e.message); } finally { setSLoading(false); }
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
    if (!confirm('Delete this match? Iske saare streams bhi delete ho jayenge.')) return;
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

  function forceReloadStream(matchId: string) {
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', matchId);
    socketRef.current.emit('stream:reload', { matchId });
    setMsg('Stream reload signal bheja!');
  }

  async function toggleAdBreak(newVal: boolean) {
    if (!adMatchId) { setErr('Pehle match select karo!'); return; }
    setSliderActive(newVal);
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', adMatchId);
    socketRef.current.emit('ad:break', { matchId: adMatchId, isActive: newVal });
    setMsg(newVal ? 'Ad break shuru!' : 'Ad break khatam!');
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
    setMsg('Images uploaded! Ab titles fill karo aur Save karo.');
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
    setMsg(`${saved} ad${saved > 1 ? 's' : ''} save ho gaye!`); setAdSlots([]); loadAds(); setAdSaving(false);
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
    <div className="min-h-screen bg-[#09090f] text-white font-sans">

      {/* Ambient */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -right-32 w-[400px] h-[400px] rounded-full bg-yellow-500/[0.04] blur-[100px]" />
        <div className="absolute -bottom-20 -left-20 w-[300px] h-[300px] rounded-full bg-amber-500/[0.03] blur-[80px]" />
      </div>

      <AdminNavbar email={user.email} />

      <main className="relative max-w-4xl mx-auto px-4 sm:px-5 py-6 flex flex-col gap-5">

        <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

        <AdminTabs active={tab} onChange={t => setTab(t as Tab)} />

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
          />
        )}

        {tab === 'score' && (
          <AdminScoreTab matches={matches} selected={selectedMatchForScore} onSelect={setSelectedMatchForScore} />
        )}

        {tab === 'setup' && (
          <AdminSetupTab onGoToStreams={() => setTab('streams')} />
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
      </main>
    </div>
  );
}
