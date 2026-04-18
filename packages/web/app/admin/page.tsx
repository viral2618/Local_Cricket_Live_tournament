'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import CricketLogo from '@/components/CricketLogo';
import ScoreControl from '@/components/ScoreControl';
import AdSliderPreview from '@/components/AdSliderPreview';
import { io, Socket } from 'socket.io-client';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  streaming_enabled: boolean;
  team_logo_home?: string;
  team_logo_away?: string;
}

interface Stream {
  id: string;
  match_id: string;
  camera_name: string;
  rtmp_key: string;
  hls_url: string;
  stream_key: string;
  is_active: boolean;
}

interface Ad {
  id: string;
  title: string;
  image_url: string;
  link_url: string | null;
  display_order: number;
  is_active: boolean;
  cloudinary_public_id: string;
}

function StreamCard({ stream: s, matchTitle, onToggle, onDelete, onUpdateUrl, onForceReload }: {
  stream: Stream;
  matchTitle: string;
  onToggle: () => void;
  onDelete: () => void;
  onUpdateUrl: (url: string) => void;
  onForceReload: () => void;
}) {
  const [editUrl, setEditUrl] = useState(s.hls_url);

  // Sync when parent reloads stream data after save
  useEffect(() => { setEditUrl(s.hls_url); }, [s.hls_url]);

  const dirty = editUrl.trim() !== s.hls_url;
  const isYT = editUrl.includes('youtube.com') || editUrl.includes('youtu.be');

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 sm:px-5 py-4 flex flex-col gap-3">
      <div className="flex items-start sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 mt-0.5 sm:mt-0 ${s.is_active ? 'bg-green-500 animate-pulse' : 'bg-zinc-600'}`} />
          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0">
            <span className="text-white font-medium text-sm truncate">{s.camera_name}</span>
            <span className="text-xs text-zinc-500 truncate">— {matchTitle}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            onClick={onToggle}
            className={`text-xs px-3 py-1 rounded-lg border transition-colors ${
              s.is_active
                ? 'bg-green-500/10 border-green-500/30 text-green-400 hover:bg-red-500/10 hover:border-red-500/30 hover:text-red-400'
                : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:bg-green-500/10 hover:border-green-500/30 hover:text-green-400'
            }`}
          >
            {s.is_active ? 'Deactivate' : 'Activate'}
          </button>
          <button
            onClick={onForceReload}
            className="text-xs px-3 py-1 rounded-lg border border-orange-500/30 text-orange-400 hover:bg-orange-500/10 transition-colors flex items-center gap-1"
            title="Saare viewers ka stream force reload karo"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            Reload
          </button>
          <button onClick={onDelete} className="text-xs px-2 py-1 rounded-lg border border-zinc-700 text-zinc-500 hover:border-red-500/30 hover:text-red-400 transition-colors">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          </button>
        </div>
      </div>

      {/* Editable URL row */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-zinc-500 text-xs">Stream URL</span>
          {isYT && <span className="text-xs bg-red-500/10 border border-red-500/20 text-red-400 px-2 py-0.5 rounded-full">▶ YouTube</span>}
          {!isYT && editUrl && <span className="text-xs bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded-full">HLS</span>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={editUrl}
            onChange={(e) => setEditUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=... ya HLS URL"
            className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-base sm:text-xs text-white font-mono outline-none focus:border-green-500/50 placeholder-zinc-600 min-w-0"
          />
          <button
            onClick={() => onUpdateUrl(editUrl)}
            disabled={!dirty || !editUrl.trim()}
            className="w-full sm:w-auto text-xs bg-green-500 hover:bg-green-400 disabled:opacity-30 disabled:cursor-not-allowed text-white font-semibold px-4 py-2 rounded-lg transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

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

  // Team logo upload state per match: { [matchId]: { homeTemp, awayTemp, homePreview, awayPreview, uploading } }
  const [logoUploads, setLogoUploads] = useState<Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>>({});

  // Advertisement state
  const [ads, setAds] = useState<Ad[]>([]);
  const [adSlots, setAdSlots] = useState<{ file: File; preview: string; title: string; link: string; tempId: string; uploading: boolean; saved: boolean }[]>([]);
  const [adSaving, setAdSaving] = useState(false);
  const [sliderActive, setSliderActive] = useState(false);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    socketRef.current = io(API, { transports: ['websocket'] });
    return () => { socketRef.current?.disconnect(); };
  }, []);

  // Match form
  const [mTitle, setMTitle] = useState('');
  const [mVenue, setMVenue] = useState('');
  const [mDate, setMDate] = useState('');
  const [mStatus, setMStatus] = useState('live');
  const [mLoading, setMLoading] = useState(false);

  // Stream form
  const [sMatchId, setSMatchId] = useState('');
  const [sCamName, setSCamName] = useState('');
  const [sRtmpKey, setSRtmpKey] = useState('');
  const [sHlsUrl, setSHlsUrl] = useState('');
  const [selectedMatchForScore, setSelectedMatchForScore] = useState('');
  const [sLoading, setSLoading] = useState(false);

  // Setup tab (unused vars removed — YouTube guide is static)

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/'); return; }
    loadAll();
    loadAds();
  }, [_hasHydrated, user]);

  async function loadAll() {
    setLoading(true);
    try {
      const m = await apiFetch('/api/matches/mine', {}, token || undefined);
      setMatches(m);
      // load streams for all matches
      const allStreams: Stream[] = [];
      for (const match of m) {
        const s = await apiFetch(`/api/streams/${match.id}`, {}, token || undefined).catch(() => []);
        allStreams.push(...s);
      }
      setStreams(allStreams);
    } catch {
      setErr('Failed to load data');
    } finally {
      setLoading(false);
    }
  }

  async function createMatch(e: React.FormEvent) {
    e.preventDefault();
    setMLoading(true); setErr(''); setMsg('');
    try {
      await apiFetch('/api/matches', {
        method: 'POST',
        body: JSON.stringify({ title: mTitle, venue: mVenue, match_date: mDate, status: mStatus }),
      }, token || undefined);
      setMsg('Match created!');
      setMTitle(''); setMVenue(''); setMDate(''); setMStatus('live');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setMLoading(false);
    }
  }

  async function createStream(e: React.FormEvent) {
    e.preventDefault();
    setSLoading(true); setErr(''); setMsg('');
    try {
      await apiFetch('/api/streams', {
        method: 'POST',
        body: JSON.stringify({
          match_id: sMatchId,
          camera_name: sCamName,
          rtmp_key: sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_'),
          hls_url: sHlsUrl,
          stream_key: sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_'),
        }),
      }, token || undefined);
      setMsg('Stream added! HLS URL se website pe live dikhega.');
      setSMatchId(''); setSCamName(''); setSRtmpKey(''); setSHlsUrl('');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSLoading(false);
    }
  }

  async function toggleStream(id: string, current: boolean) {
    try {
      await apiFetch(`/api/streams/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !current }),
      }, token || undefined);
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function updateStreamUrl(id: string, hls_url: string) {
    if (!hls_url.trim()) return;
    try {
      await apiFetch(`/api/streams/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ hls_url: hls_url.trim() }),
      }, token || undefined);
      setMsg('Stream URL updated!');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function updateMatchStatus(id: string, status: string) {
    try {
      await apiFetch(`/api/matches/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, token || undefined);
      setMsg('Match status updated!');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function toggleStreaming(id: string, current: boolean) {
    try {
      await apiFetch(`/api/matches/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ streaming_enabled: !current }),
      }, token || undefined);
      setMsg(`Streaming ${!current ? 'enabled' : 'disabled'}!`);
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function deleteMatch(id: string) {
    if (!confirm('Delete this match? Iske saare streams bhi delete ho jayenge.')) return;
    try {
      await apiFetch(`/api/matches/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('Match deleted');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function uploadTeamLogo(matchId: string, side: 'home' | 'away', file: File) {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    setLogoUploads((prev) => ({ ...prev, [matchId]: { ...prev[matchId], uploading: true } }));
    try {
      const form = new FormData();
      form.append('logo', file);
      const res = await fetch(`${API}/api/matches/upload-team-logo`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const preview = URL.createObjectURL(file);
      setLogoUploads((prev) => ({
        ...prev,
        [matchId]: {
          ...prev[matchId],
          uploading: false,
          ...(side === 'home' ? { homeTemp: json.temp_public_id, homePreview: preview } : { awayTemp: json.temp_public_id, awayPreview: preview }),
        },
      }));
    } catch (e: any) {
      setErr(e.message);
      setLogoUploads((prev) => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false } }));
    }
  }

  async function saveTeamLogos(matchId: string) {
    const lu = logoUploads[matchId];
    if (!lu || (!lu.homeTemp && !lu.awayTemp)) return;
    try {
      await apiFetch(`/api/matches/${matchId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(lu.homeTemp ? { team_logo_home_temp: lu.homeTemp } : {}),
          ...(lu.awayTemp ? { team_logo_away_temp: lu.awayTemp } : {}),
        }),
      }, token || undefined);
      setMsg('Team logos saved!');
      setLogoUploads((prev) => ({ ...prev, [matchId]: { uploading: false } }));
      loadAll();
    } catch (e: any) { setErr(e.message); }
  }

  async function deleteStream(id: string) {
    if (!confirm('Delete this stream?')) return;
    try {
      await apiFetch(`/api/streams/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('Stream deleted');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function toggleAdBreak(newVal: boolean) {
    setSliderActive(newVal);
    // Emit to all viewers of every match this admin owns
    if (!socketRef.current) return;
    for (const m of matches) {
      socketRef.current.emit('join:match', m.id);
      socketRef.current.emit('ad:break', { matchId: m.id, isActive: newVal });
    }
    setMsg(newVal ? 'Ad break shuru — users ko slider dikh raha hai!' : 'Ad break khatam — slider hat gaya!');
  }

  async function loadAds() {
    try {
      const data = await apiFetch('/api/advertisements/all', {}, token || undefined);
      setAds(data);
    } catch { /* ignore */ }
  }

  function onAdFilesSelected(files: FileList) {
    const remaining = 10 - ads.length;
    const picked = Array.from(files).slice(0, remaining);
    if (picked.length === 0) { setErr(`Max 10 ads allowed. Pehle kuch delete karo.`); return; }
    setAdSlots(picked.map((file) => ({
      file, preview: URL.createObjectURL(file), title: '', link: '', tempId: '', uploading: false, saved: false,
    })));
  }

  async function uploadAllSlots() {
    const pending = adSlots.filter((s) => !s.tempId && !s.saved);
    if (pending.length === 0) return;
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    await Promise.all(adSlots.map(async (slot, i) => {
      if (slot.tempId || slot.saved) return;
      setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, uploading: true } : s));
      try {
        const form = new FormData();
        form.append('image', slot.file);
        const res = await fetch(`${API}/api/advertisements/upload-temp`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, tempId: json.temp_public_id, uploading: false } : s));
      } catch (e: any) {
        setErr(e.message);
        setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, uploading: false } : s));
      }
    }));
    setMsg('Images uploaded! Ab titles fill karo aur Save All karo.');
  }

  async function saveAllAds() {
    const ready = adSlots.filter((s) => s.tempId && s.title.trim() && !s.saved);
    if (ready.length === 0) return;
    setAdSaving(true); setErr('');
    let saved = 0;
    await Promise.all(adSlots.map(async (slot, i) => {
      if (!slot.tempId || !slot.title.trim() || slot.saved) return;
      try {
        await apiFetch('/api/advertisements', {
          method: 'POST',
          body: JSON.stringify({ temp_public_id: slot.tempId, title: slot.title, link_url: slot.link, display_order: ads.length + i }),
        }, token || undefined);
        setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, saved: true } : s));
        saved++;
      } catch (e: any) { setErr(e.message); }
    }));
    setMsg(`${saved} ad${saved > 1 ? 's' : ''} save ho gaye!`);
    setAdSlots([]);
    loadAds();
    setAdSaving(false);
  }

  async function toggleAd(id: string, current: boolean) {
    try {
      await apiFetch(`/api/advertisements/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined);
      loadAds();
    } catch (e: any) { setErr(e.message); }
  }

  async function deleteAd(id: string) {
    if (!confirm('Delete this ad?')) return;
    try {
      await apiFetch(`/api/advertisements/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('Ad deleted'); loadAds();
    } catch (e: any) { setErr(e.message); }
  }

  function forceReloadStream(matchId: string) {
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', matchId);
    socketRef.current.emit('stream:reload', { matchId });
    setMsg('Stream reload signal bheja — saare viewers ka player restart ho raha hai!');
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated() || user?.role !== 'admin') return null;

  return (
    <div className="min-h-screen bg-zinc-950 text-white font-sans">
      {/* Nav */}
      <nav className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-zinc-800 bg-zinc-950">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button onClick={() => router.push('/')} className="text-zinc-400 hover:text-white transition-colors flex-shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0">
              <CricketLogo size={36} />
            </div>
            <span className="text-base sm:text-lg font-bold tracking-tight">CricketLive</span>
          </div>
          <span className="text-xs bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 px-2 py-0.5 rounded-full flex-shrink-0">Admin</span>
        </div>
        <span className="text-zinc-500 text-xs sm:text-sm hidden sm:block truncate max-w-[200px]">{user.email}</span>
      </nav>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col gap-4 sm:gap-6">

        {/* Alerts */}
        {msg && (
          <div className="bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3 text-green-400 text-sm flex items-center justify-between">
            {msg}
            <button onClick={() => setMsg('')} className="text-green-600 hover:text-green-400">✕</button>
          </div>
        )}
        {err && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-red-400 text-sm flex items-center justify-between">
            {err}
            <button onClick={() => setErr('')} className="text-red-600 hover:text-red-400">✕</button>
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-5 bg-zinc-900 border border-zinc-800 rounded-xl p-1 gap-1">
          {([
            { key: 'matches', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M8 12l2 2 4-4"/></svg>, label: 'Matches' },
            { key: 'streams', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/></svg>, label: 'Streams' },
            { key: 'score', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>, label: 'Score' },
            { key: 'setup', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>, label: 'Setup' },
            { key: 'advertise', icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/></svg>, label: 'Ads' },
          ] as { key: Tab; icon: React.ReactNode; label: string }[]).map(({ key: t, icon, label }) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[10px] sm:text-xs font-medium transition-all ${
                tab === t ? 'bg-green-500 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* ── MATCHES TAB ── */}
        {tab === 'matches' && (
          <div className="flex flex-col gap-6">

            {/* Create Match Form */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col gap-4">
              <h2 className="font-semibold text-white">Create New Match</h2>
              <form onSubmit={createMatch} className="flex flex-col gap-3">
                <input
                  placeholder="Match Title (e.g. India vs Australia)"
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  required
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <input
                  placeholder="Venue (e.g. Wankhede Stadium)"
                  value={mVenue}
                  onChange={(e) => setMVenue(e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="datetime-local"
                    value={mDate}
                    onChange={(e) => setMDate(e.target.value)}
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white outline-none focus:border-green-500/50"
                  />
                  <select
                    value={mStatus}
                    onChange={(e) => setMStatus(e.target.value)}
                    className="w-full sm:w-auto bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white outline-none focus:border-green-500/50"
                  >
                      <option value="live"> Live</option>
                        <option value="upcoming"> Upcoming</option>
                        <option value="completed"> Completed</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={mLoading}
                  className="bg-green-500 hover:bg-green-400 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors"
                >
                  {mLoading ? 'Creating...' : '+ Create Match'}
                </button>
              </form>
            </div>

            {/* Matches List */}
            <div className="flex flex-col gap-3">
              <h3 className="text-zinc-400 text-xs uppercase tracking-widest">All Matches ({matches.length})</h3>
              {loading ? (
                <div className="flex justify-center py-10">
                  <div className="w-8 h-8 border-4 border-white/10 border-t-green-500 rounded-full animate-spin" />
                </div>
              ) : matches.length === 0 ? (
                <div className="text-center py-10 text-zinc-600">No matches yet. Create one above.</div>
              ) : (
                matches.map((m) => (
                  <div key={m.id} className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 sm:px-5 py-4 flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <p className="text-white font-medium truncate">{m.title}</p>
                        <p className="text-zinc-500 text-xs truncate">{m.venue} · <span className="font-mono text-zinc-400">{m.id}</span></p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          value={m.status}
                          onChange={(e) => updateMatchStatus(m.id, e.target.value)}
                          className={`text-xs px-2 py-1.5 rounded-lg border outline-none bg-zinc-800 ${
                            m.status === 'live' ? 'border-red-500/40 text-red-400' :
                            m.status === 'upcoming' ? 'border-yellow-500/40 text-yellow-400' :
                            'border-zinc-600 text-zinc-400'
                          }`}
                        >
                          <option value="live"> Live</option>
                          <option value="upcoming"> Upcoming</option>
                          <option value="completed"> Completed</option>
                        </select>
                        <button
                          onClick={() => toggleStreaming(m.id, m.streaming_enabled ?? true)}
                          className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                            (m.streaming_enabled ?? true)
                              ? 'bg-blue-500/10 border-blue-500/30 text-blue-400 hover:bg-red-500/10 hover:border-red-500/30 hover:text-red-400'
                              : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:bg-blue-500/10 hover:border-blue-500/30 hover:text-blue-400'
                          }`}
                          title={(m.streaming_enabled ?? true) ? 'Stream band karo users ke liye' : 'Stream chalu karo users ke liye'}
                        >
                          {(m.streaming_enabled ?? true) ? <><svg className="inline mr-1" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><circle cx="12" cy="20" r="1"/></svg>Stream ON</> : <><svg className="inline mr-1" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="1" y1="1" x2="23" y2="23"/><path d="M5 12.55a11 11 0 0 1 14.08 0"/></svg>Stream OFF</>}
                        </button>
                        <button
                          onClick={() => { setTab('streams'); setSMatchId(m.id); }}
                          className="text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-3 py-1.5 rounded-lg text-zinc-300 transition-colors"
                        >
                          + Stream
                        </button>
                        <button
                          onClick={() => deleteMatch(m.id)}
                          className="text-xs px-2 py-1.5 rounded-lg border border-zinc-700 text-zinc-500 hover:border-red-500/30 hover:text-red-400 transition-colors"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                        </button>
                      </div>
                    </div>

                    {/* Team Logo Upload */}
                    {(() => {
                      const lu = logoUploads[m.id] || {};
                      const teams = m.title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
                      const t1 = teams?.[1]?.trim() || 'Home';
                      const t2 = teams?.[2]?.trim() || 'Away';
                      return (
                        <div className="border-t border-zinc-800 pt-3 flex flex-col gap-2">
                          <p className="text-zinc-500 text-xs">Team Logos</p>
                          <div className="flex gap-3 flex-wrap">
                            {(['home', 'away'] as const).map((side) => {
                              const label = side === 'home' ? t1 : t2;
                              const existing = side === 'home' ? m.team_logo_home : m.team_logo_away;
                              const preview = side === 'home' ? lu.homePreview : lu.awayPreview;
                              return (
                                <label key={side} className="flex items-center gap-2 cursor-pointer group">
                                  <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 group-hover:border-green-500/40 overflow-hidden flex items-center justify-center flex-shrink-0 transition-colors">
                                    {(preview || existing) ? (
                                      <img src={preview || existing} alt={label} className="w-full h-full object-contain" />
                                    ) : (
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                                    )}
                                  </div>
                                  <span className="text-zinc-400 text-xs">{label}</span>
                                  <input type="file" accept="image/*" className="hidden"
                                    onChange={(e) => e.target.files?.[0] && uploadTeamLogo(m.id, side, e.target.files[0])} />
                                </label>
                              );
                            })}
                            {(lu.homeTemp || lu.awayTemp) && (
                              <button
                                onClick={() => saveTeamLogos(m.id)}
                                disabled={lu.uploading}
                                className="text-xs bg-green-500 hover:bg-green-400 disabled:opacity-40 text-white font-semibold px-3 py-1.5 rounded-lg transition-colors"
                              >
                                {lu.uploading ? 'Uploading...' : 'Save Logos'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── STREAMS TAB ── */}
        {tab === 'streams' && (
          <div className="flex flex-col gap-6">

            {/* Add Stream Form */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col gap-4">
              <h2 className="font-semibold text-white">Add Stream to Match</h2>
              <form onSubmit={createStream} className="flex flex-col gap-3">
                <select
                  value={sMatchId}
                  onChange={(e) => setSMatchId(e.target.value)}
                  required
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white outline-none focus:border-green-500/50"
                >
                  <option value="">-- Select Match --</option>
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
                <input
                  placeholder="Camera Name (e.g. Main Camera)"
                  value={sCamName}
                  onChange={(e) => setSCamName(e.target.value)}
                  required
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <input
                  placeholder="Stream URL — YouTube Live URL ya HLS URL (e.g. https://youtube.com/watch?v=xxx)"
                  value={sHlsUrl}
                  onChange={(e) => setSHlsUrl(e.target.value)}
                  required
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <button
                  type="submit"
                  disabled={sLoading}
                  className="bg-green-500 hover:bg-green-400 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors"
                >
                  {sLoading ? 'Adding...' : '+ Add Stream'}
                </button>
              </form>
            </div>

            {/* Streams List */}
            <div className="flex flex-col gap-3">
              <h3 className="text-zinc-400 text-xs uppercase tracking-widest">All Streams ({streams.length})</h3>
              {loading ? (
                <div className="flex justify-center py-10">
                  <div className="w-8 h-8 border-4 border-white/10 border-t-green-500 rounded-full animate-spin" />
                </div>
              ) : streams.length === 0 ? (
                <div className="text-center py-10 text-zinc-600">No streams yet. Add one above.</div>
              ) : (
                streams.map((s) => {
                  const matchTitle = matches.find((m) => m.id === s.match_id)?.title || s.match_id;
                  return (
                    <StreamCard
                      key={s.id}
                      stream={s}
                      matchTitle={matchTitle}
                      onToggle={() => toggleStream(s.id, s.is_active)}
                      onDelete={() => deleteStream(s.id)}
                      onUpdateUrl={(url) => updateStreamUrl(s.id, url)}
                      onForceReload={() => forceReloadStream(s.match_id)}
                    />
                  );
                })
              )}
            </div>
          </div>
        )}
        {/* ── SETUP TAB ── */}
        {tab === 'setup' && (
          <div className="flex flex-col gap-5">

            {/* Intro */}
            <div className="bg-green-500/5 border border-green-500/20 rounded-2xl p-5">
              <p className="text-green-400 font-semibold text-sm">YouTube se Live Stream karo — Sabse Aasaan Tarika</p>
              <p className="text-zinc-400 text-xs mt-1">Koi software nahi, koi IP setup nahi. Bas YouTube pe stream karo aur link yahan paste karo.</p>
            </div>

            {/* Step 1 */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">1</span>
                <p className="text-white font-semibold text-sm">YouTube Studio pe jao</p>
              </div>
              <div className="pl-8 flex flex-col gap-1.5">
                <p className="text-zinc-400 text-xs">Browser mein open karo:</p>
                <a href="https://studio.youtube.com" target="_blank" rel="noreferrer"
                  className="font-mono text-xs text-blue-400 bg-blue-500/10 px-3 py-1.5 rounded-lg w-fit hover:text-blue-300 transition-colors">
                  studio.youtube.com
                </a>
                <p className="text-zinc-400 text-xs mt-1">Top-right mein <span className="text-white font-medium">"Go Live" / "Create" → "Go Live"</span> button dabao</p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">2</span>
                <p className="text-white font-semibold text-sm">Stream Setup Karo</p>
              </div>
              <div className="pl-8 flex flex-col gap-1.5">
                <p className="text-zinc-400 text-xs">2 options hain:</p>
                <div className="flex flex-col gap-2 mt-1">
                  <div className="bg-zinc-800 rounded-xl p-3 flex flex-col gap-1">
                    <p className="text-white text-xs font-medium">Mobile se (Aasaan)</p>
                    <p className="text-zinc-400 text-xs">YouTube app → "+" button → Go Live → Camera se seedha stream karo</p>
                    <p className="text-zinc-500 text-xs">1000+ subscribers chahiye mobile live ke liye</p>
                  </div>
                  <div className="bg-zinc-800 rounded-xl p-3 flex flex-col gap-1">
                    <p className="text-white text-xs font-medium">PC se (OBS ke saath — Best Quality)</p>
                    <p className="text-zinc-400 text-xs">OBS Studio download karo → YouTube stream key copy karo → OBS mein paste karo → Start Streaming</p>
                    <a href="https://obsproject.com" target="_blank" rel="noreferrer"
                      className="text-blue-400 text-xs hover:text-blue-300 transition-colors w-fit">obsproject.com (Free)</a>
                  </div>
                  <div className="bg-zinc-800 rounded-xl p-3 flex flex-col gap-1">
                    <p className="text-white text-xs font-medium">Phone Camera → PC → YouTube (High Quality)</p>
                    <p className="text-zinc-400 text-xs">IP Webcam app → OBS mein "Media Source" add karo → URL: <span className="font-mono text-yellow-400">http://PHONE_IP:8080/video</span> → YouTube pe stream karo</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">3</span>
                <p className="text-white font-semibold text-sm">YouTube Live URL Copy Karo</p>
              </div>
              <div className="pl-8 flex flex-col gap-1.5">
                <p className="text-zinc-400 text-xs">Stream shuru hone ke baad YouTube pe jao, URL copy karo. Kuch aisa dikhega:</p>
                <span className="font-mono text-xs text-green-400 bg-green-500/10 px-3 py-1.5 rounded-lg w-fit select-all">
                  https://www.youtube.com/watch?v=XXXXXXXXXXX
                </span>
                <p className="text-zinc-400 text-xs mt-1">Ya live stream ka direct link:</p>
                <span className="font-mono text-xs text-green-400 bg-green-500/10 px-3 py-1.5 rounded-lg w-fit select-all">
                  https://www.youtube.com/live/XXXXXXXXXXX
                </span>
              </div>
            </div>

            {/* Step 4 */}
            <div className="bg-green-500/5 border border-green-500/20 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">4</span>
                <p className="text-white font-semibold text-sm">Yahan Streams Tab mein Add Karo</p>
              </div>
              <div className="pl-8 flex flex-col gap-1.5">
                <p className="text-zinc-400 text-xs">Streams tab → "Add Stream" → HLS URL field mein YouTube URL paste karo → Done!</p>
                <button
                  onClick={() => setTab('streams')}
                  className="bg-green-500 hover:bg-green-400 text-white text-xs font-semibold px-4 py-2 rounded-xl w-fit transition-colors mt-1"
                >
                  → Streams Tab pe Jao
                </button>
              </div>
            </div>

          </div>
        )}

        {/* ── SCORE TAB ── */}
        {tab === 'score' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label className="text-zinc-400 text-xs uppercase tracking-widest">Match Select Karo</label>
              <select
                value={selectedMatchForScore}
                onChange={(e) => setSelectedMatchForScore(e.target.value)}
                className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white outline-none focus:border-green-500/50"
              >
                <option value="">-- Match Select Karo --</option>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </div>
            {selectedMatchForScore && (
              <ScoreControl
                matchId={selectedMatchForScore}
                matchTitle={matches.find((m) => m.id === selectedMatchForScore)?.title || ''}
              />
            )}
            {!selectedMatchForScore && (
              <div className="text-center py-10 text-zinc-600">Upar se match select karo score control karne ke liye</div>
            )}
          </div>
        )}
        {/* ── ADVERTISE TAB ── */}
        {tab === 'advertise' && (
          <div className="flex flex-col gap-6">

            {/* Break / Slider Toggle */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-white font-semibold text-sm">Ad Break Slider</p>
                <p className="text-zinc-500 text-xs mt-0.5">ON karo toh users ko ad slider dikhega, OFF karo toh hat jayega</p>
              </div>
              <button
                onClick={() => toggleAdBreak(!sliderActive)}
                className={`relative w-14 h-7 rounded-full transition-colors flex-shrink-0 ${
                  sliderActive ? 'bg-green-500' : 'bg-zinc-700'
                }`}
              >
                <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-all ${
                  sliderActive ? 'left-8' : 'left-1'
                }`} />
              </button>
            </div>

            {/* Slider Preview — always show if ads exist */}
            {ads.filter(a => a.is_active).length > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <p className="text-zinc-400 text-xs uppercase tracking-widest">Preview — Users ko aisa dikhega</p>
                  <span className="text-zinc-600 text-xs">{ads.filter(a => a.is_active).length} active</span>
                </div>
                <AdSliderPreview ads={ads.filter(a => a.is_active)} />
              </div>
            )}

            {/* Upload New Ads — multi select up to 10 */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <p className="text-white font-semibold text-sm">New Ads Upload Karo</p>
                <span className="text-zinc-500 text-xs">{ads.length}/10 ads</span>
              </div>

              {adSlots.length === 0 ? (
                <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl h-28 transition-colors ${
                  ads.length >= 10 ? 'border-zinc-800 cursor-not-allowed opacity-40' : 'border-zinc-700 cursor-pointer hover:border-green-500/50'
                }`}>
                  <div className="flex flex-col items-center gap-2 text-zinc-500">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                    <span className="text-xs">{ads.length >= 10 ? 'Max 10 ads ho gaye' : `Ek ya zyada images select karo (max ${10 - ads.length})`}</span>
                  </div>
                  <input type="file" accept="image/*" multiple className="hidden" disabled={ads.length >= 10}
                    onChange={(e) => e.target.files && onAdFilesSelected(e.target.files)} />
                </label>
              ) : (
                <div className="flex flex-col gap-4">
                  {/* Upload all button */}
                  {adSlots.some((s) => !s.tempId && !s.saved) && (
                    <button onClick={uploadAllSlots}
                      disabled={adSlots.some((s) => s.uploading)}
                      className="bg-zinc-700 hover:bg-zinc-600 disabled:opacity-40 text-white text-xs font-semibold py-2 rounded-xl transition-colors">
                      {adSlots.some((s) => s.uploading) ? 'Uploading...' : `Upload ${adSlots.filter((s) => !s.tempId).length} Image${adSlots.filter((s) => !s.tempId).length > 1 ? 's' : ''}`}
                    </button>
                  )}

                  {/* Per-image cards */}
                  {adSlots.map((slot, i) => (
                    <div key={i} className="flex gap-3 bg-zinc-800 rounded-xl p-3">
                      <div className="relative w-20 h-14 rounded-lg overflow-hidden flex-shrink-0">
                        <img src={slot.preview} alt="" className="w-full h-full object-cover" />
                        {slot.uploading && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                          </div>
                        )}
                        {slot.saved && (
                          <div className="absolute inset-0 bg-green-500/60 flex items-center justify-center">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col gap-2 flex-1 min-w-0">
                        <input
                          placeholder="Ad Title *"
                          value={slot.title}
                          disabled={!slot.tempId || slot.saved}
                          onChange={(e) => setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, title: e.target.value } : s))}
                          className="bg-zinc-700 border border-zinc-600 rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-green-500/50 disabled:opacity-40"
                        />
                        <input
                          placeholder="Click URL (optional)"
                          value={slot.link}
                          disabled={!slot.tempId || slot.saved}
                          onChange={(e) => setAdSlots((prev) => prev.map((s, j) => j === i ? { ...s, link: e.target.value } : s))}
                          className="bg-zinc-700 border border-zinc-600 rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-green-500/50 disabled:opacity-40"
                        />
                      </div>
                      <button onClick={() => setAdSlots((prev) => prev.filter((_, j) => j !== i))}
                        className="text-zinc-600 hover:text-red-400 transition-colors flex-shrink-0 self-start mt-1">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    </div>
                  ))}

                  {/* Save all */}
                  {adSlots.some((s) => s.tempId && !s.saved) && (
                    <button onClick={saveAllAds}
                      disabled={adSaving || adSlots.filter((s) => s.tempId && !s.saved).every((s) => !s.title.trim())}
                      className="bg-green-500 hover:bg-green-400 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
                      {adSaving ? 'Saving...' : `Save ${adSlots.filter((s) => s.tempId && s.title.trim() && !s.saved).length} Ad${adSlots.filter((s) => s.tempId && s.title.trim() && !s.saved).length > 1 ? 's' : ''}`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Ads List */}
            <div className="flex flex-col gap-3">
              <h3 className="text-zinc-400 text-xs uppercase tracking-widest">All Ads ({ads.length})</h3>
              {ads.length === 0 ? (
                <div className="text-center py-8 text-zinc-600 text-sm">Koi ad nahi. Upar se add karo.</div>
              ) : (
                ads.map((ad) => (
                  <div key={ad.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex items-center gap-3">
                    <img src={ad.image_url} alt={ad.title} className="w-16 h-10 object-cover rounded-lg flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium truncate">{ad.title}</p>
                      {ad.link_url && <p className="text-zinc-500 text-xs truncate">{ad.link_url}</p>}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => toggleAd(ad.id, ad.is_active)}
                        className={`text-xs px-3 py-1 rounded-lg border transition-colors ${
                          ad.is_active
                            ? 'bg-green-500/10 border-green-500/30 text-green-400'
                            : 'bg-zinc-800 border-zinc-700 text-zinc-500'
                        }`}
                      >
                        {ad.is_active ? 'ON' : 'OFF'}
                      </button>
                      <button onClick={() => deleteAd(ad.id)} className="text-xs px-2 py-1 rounded-lg border border-zinc-700 text-zinc-500 hover:border-red-500/30 hover:text-red-400 transition-colors">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
