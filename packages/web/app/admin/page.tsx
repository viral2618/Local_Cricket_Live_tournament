'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import ScoreControl from '@/components/ScoreControl';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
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

type Tab = 'matches' | 'streams' | 'score' | 'setup';

export default function AdminPage() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('matches');
  const [matches, setMatches] = useState<Match[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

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

  // Setup tab
  const [phoneIp, setPhoneIp] = useState('192.168.1.');
  const [cfUrl, setCfUrl] = useState('');
  const [camCount, setCamCount] = useState(1);

  function getHlsUrl(cam: number) {
    const base = cfUrl.trim() || `http://localhost:8888`;
    return `${base.replace(/\/$/, '')}/cam${cam}/index.m3u8`;
  }

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/'); return; }
    loadAll();
  }, [_hasHydrated, user]);

  async function loadAll() {
    setLoading(true);
    try {
      const m = await apiFetch('/api/matches', {}, token || undefined);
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
      setMsg('✅ Match created!');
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
      setMsg('✅ Stream added! HLS URL se website pe live dikhega.');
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

  async function deleteStream(id: string) {
    if (!confirm('Delete this stream?')) return;
    try {
      await apiFetch(`/api/streams/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('🗑️ Stream deleted');
      loadAll();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated() || user?.role !== 'admin') return null;

  return (
    <div className="min-h-screen bg-zinc-950 text-white font-sans">
      {/* Nav */}
      <nav className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <button onClick={() => router.push('/')} className="text-zinc-400 hover:text-white transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <span className="text-lg font-bold">🏏 Admin Dashboard</span>
          <span className="text-xs bg-green-700 px-2 py-0.5 rounded-full">Admin</span>
        </div>
        <span className="text-zinc-500 text-sm">{user.email}</span>
      </nav>

      <main className="max-w-4xl mx-auto px-6 py-8 flex flex-col gap-6">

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
        <div className="flex bg-zinc-900 border border-zinc-800 rounded-xl p-1 gap-1 w-fit">
          {(['matches', 'streams', 'score', 'setup'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === t ? 'bg-green-500 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t === 'matches' ? '🏏 Matches' : t === 'streams' ? '📡 Streams' : t === 'score' ? '📊 Score Control' : '⚙️ Stream Setup'}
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
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <input
                  placeholder="Venue (e.g. Wankhede Stadium)"
                  value={mVenue}
                  onChange={(e) => setMVenue(e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <div className="flex gap-3">
                  <input
                    type="datetime-local"
                    value={mDate}
                    onChange={(e) => setMDate(e.target.value)}
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-green-500/50"
                  />
                  <select
                    value={mStatus}
                    onChange={(e) => setMStatus(e.target.value)}
                    className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-green-500/50"
                  >
                    <option value="live">🔴 Live</option>
                    <option value="upcoming">🕐 Upcoming</option>
                    <option value="completed">✅ Completed</option>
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
                  <div key={m.id} className="bg-zinc-900 border border-zinc-800 rounded-xl px-5 py-4 flex items-center justify-between">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${m.status === 'live' ? 'bg-red-500 animate-pulse' : m.status === 'upcoming' ? 'bg-yellow-500' : 'bg-zinc-500'}`} />
                        <span className="text-xs text-zinc-400 uppercase">{m.status}</span>
                      </div>
                      <p className="text-white font-medium">{m.title}</p>
                      <p className="text-zinc-500 text-xs">{m.venue} · ID: <span className="font-mono text-zinc-400">{m.id}</span></p>
                    </div>
                    <button
                      onClick={() => { setTab('streams'); setSMatchId(m.id); }}
                      className="text-xs bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-3 py-1.5 rounded-lg text-zinc-300 transition-colors"
                    >
                      + Add Stream
                    </button>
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
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-green-500/50"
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
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
                />
                <input
                  placeholder="HLS URL — Phone IP Webcam URL (e.g. http://192.168.1.5:8080/video)"
                  value={sHlsUrl}
                  onChange={(e) => setSHlsUrl(e.target.value)}
                  required
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-green-500/50"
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
                    <div key={s.id} className="bg-zinc-900 border border-zinc-800 rounded-xl px-5 py-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${s.is_active ? 'bg-green-500 animate-pulse' : 'bg-zinc-600'}`} />
                          <span className="text-white font-medium text-sm">{s.camera_name}</span>
                          <span className="text-xs text-zinc-500">— {matchTitle}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => toggleStream(s.id, s.is_active)}
                            className={`text-xs px-3 py-1 rounded-lg border transition-colors ${
                              s.is_active
                                ? 'bg-green-500/10 border-green-500/30 text-green-400 hover:bg-red-500/10 hover:border-red-500/30 hover:text-red-400'
                                : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:bg-green-500/10 hover:border-green-500/30 hover:text-green-400'
                            }`}
                          >
                            {s.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            onClick={() => deleteStream(s.id)}
                            className="text-xs px-3 py-1 rounded-lg border border-zinc-700 text-zinc-500 hover:border-red-500/30 hover:text-red-400 transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 pl-4">
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-500 text-xs w-24">HLS URL:</span>
                          <span className="font-mono text-xs text-blue-400 truncate max-w-xs">{s.hls_url}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
        {/* ── SETUP TAB ── */}
        {tab === 'setup' && (
          <div className="flex flex-col gap-5">

            {/* Step 1 */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">1</span>
                <p className="text-white font-semibold text-sm">Phone pe IP Webcam App Install Karo</p>
              </div>
              <div className="pl-8 flex flex-col gap-1">
                <p className="text-zinc-400 text-xs">Android: Play Store → <span className="text-green-400 font-medium">"IP Webcam"</span> by Pavel Khlebovich (Free)</p>
                <p className="text-zinc-400 text-xs">App open karo → <span className="text-white">Start Server</span> dabao</p>
                <p className="text-zinc-400 text-xs">Screen pe IP dikhega jaise: <span className="font-mono text-yellow-400">192.168.1.5:8080</span></p>
              </div>
            </div>

            {/* Step 2 — Phone IP */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">2</span>
                <p className="text-white font-semibold text-sm">Phone ka IP Daalo</p>
              </div>
              <div className="pl-8 flex flex-col gap-2">
                <input
                  value={phoneIp}
                  onChange={(e) => setPhoneIp(e.target.value)}
                  placeholder="192.168.1.5"
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder-zinc-500 outline-none focus:border-green-500/50 w-64"
                />
                <p className="text-zinc-500 text-xs">IP Webcam app mein dikhta hai</p>
                {phoneIp.length > 7 && (
                  <div className="flex flex-col gap-1 mt-1">
                    <p className="text-zinc-400 text-xs">RTSP URL (MediaMTX ke liye):</p>
                    <span className="font-mono text-xs text-green-400 bg-green-500/10 px-3 py-1.5 rounded-lg w-fit select-all">
                      rtsp://{phoneIp}:8080/h264_ulaw.sdp
                    </span>
                    <p className="text-zinc-400 text-xs mt-1">MJPEG URL (direct, local only):</p>
                    <span className="font-mono text-xs text-yellow-400 bg-yellow-500/10 px-3 py-1.5 rounded-lg w-fit select-all">
                      http://{phoneIp}:8080/video
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Step 3 — MediaMTX */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">3</span>
                <p className="text-white font-semibold text-sm">MediaMTX Download karo aur Run karo (PC pe)</p>
              </div>
              <div className="pl-8 flex flex-col gap-2">
                <a
                  href="https://github.com/bluenviron/mediamtx/releases/latest"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-blue-400 text-xs hover:text-blue-300 transition-colors w-fit"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  github.com/bluenviron/mediamtx → mediamtx_windows_amd64.zip download karo
                </a>
                <p className="text-zinc-400 text-xs">Extract karo → <span className="font-mono text-white">start-stream.bat</span> run karo (project root mein hai)</p>
                <p className="text-zinc-400 text-xs">Bat file phone IP poochegi aur sab auto-setup kar degi</p>
                <div className="bg-zinc-800 rounded-lg px-3 py-2 mt-1">
                  <p className="text-zinc-300 text-xs font-medium">HLS URLs ready honge:</p>
                  {Array.from({ length: camCount }, (_, i) => (
                    <p key={i} className="font-mono text-xs text-green-400 mt-0.5">http://localhost:8888/cam{i + 1}/index.m3u8</p>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 4 — Cloudflare */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-orange-500 text-white text-xs font-bold flex items-center justify-center">4</span>
                <p className="text-white font-semibold text-sm">Internet pe Live karo — Cloudflare Tunnel (Free)</p>
              </div>
              <div className="pl-8 flex flex-col gap-2">
                <a
                  href="https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-blue-400 text-xs hover:text-blue-300 transition-colors w-fit"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  cloudflared.exe download karo
                </a>
                <p className="text-zinc-400 text-xs">CMD mein run karo:</p>
                <span className="font-mono text-xs text-white bg-zinc-800 px-3 py-1.5 rounded-lg w-fit select-all">cloudflared tunnel --url http://localhost:8888</span>
                <p className="text-zinc-400 text-xs mt-1">Ek public URL milega — neeche paste karo:</p>
                <input
                  value={cfUrl}
                  onChange={(e) => setCfUrl(e.target.value)}
                  placeholder="https://xxxx-xxxx.trycloudflare.com"
                  className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder-zinc-500 outline-none focus:border-orange-500/50"
                />
              </div>
            </div>

            {/* Step 5 — Final HLS URLs */}
            <div className="bg-green-500/5 border border-green-500/20 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-green-500 text-white text-xs font-bold flex items-center justify-center">5</span>
                <p className="text-white font-semibold text-sm">Yeh HLS URLs Admin → Streams mein daalo</p>
              </div>
              <div className="pl-8 flex flex-col gap-2">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-zinc-400 text-xs">Kitne cameras hain?</p>
                  <select
                    value={camCount}
                    onChange={(e) => setCamCount(Number(e.target.value))}
                    className="bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white outline-none"
                  >
                    {[1,2,3].map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                {Array.from({ length: camCount }, (_, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-zinc-500 text-xs w-16">Camera {i + 1}:</span>
                    <span
                      className="font-mono text-xs text-green-400 bg-green-500/10 px-3 py-1.5 rounded-lg flex-1 select-all cursor-pointer"
                      onClick={() => navigator.clipboard.writeText(getHlsUrl(i + 1))}
                      title="Click to copy"
                    >
                      {getHlsUrl(i + 1)}
                    </span>
                    <button
                      onClick={() => { navigator.clipboard.writeText(getHlsUrl(i + 1)); }}
                      className="text-xs text-zinc-500 hover:text-white transition-colors px-2 py-1 rounded bg-zinc-800"
                    >
                      Copy
                    </button>
                  </div>
                ))}
                <p className="text-zinc-500 text-xs mt-1">👆 Copy karo → Streams tab → HLS URL field mein paste karo</p>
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
                className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-green-500/50"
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
      </main>
    </div>
  );
}
