'use client';
import { useEffect, useState } from 'react';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import { useAuthStore } from '@/store/authStore';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import CricketLogo from '@/components/CricketLogo';
import { useLiveScore as _useLiveScore, type MatchScore } from '@/hooks/useLiveScore';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

function ReelCard({ url, title, fallback }: { url: string; title: string; fallback?: boolean }) {
  const isYt = fallback || url.includes('youtube.com');
  return (
    <div className="mt-2 mx-4 mb-3 rounded-2xl border border-green-500/20 bg-green-500/5 overflow-hidden">
      {!isYt && <video src={url} controls className="w-full rounded-t-2xl bg-black" style={{ maxHeight: 200 }} />}
      <div className="flex items-center justify-between px-3 py-2.5 gap-2">
        <span className="text-green-400 text-xs font-semibold truncate">
          {isYt ? '▶ YouTube pe dekho' : '🎬 Highlights Reel ready'} — {title}
        </span>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 text-[10px] font-bold px-2.5 py-1.5 rounded-lg bg-green-500/15 border border-green-500/25 text-green-400 hover:bg-green-500/25 transition-colors flex-shrink-0"
        >
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          {isYt ? 'Watch' : 'Download'}
        </a>
      </div>
    </div>
  );
}

function CompletedMatchCard({ match, onNavigate }: { match: Match; onNavigate: (id: string) => void }) {
  const [reel, setReel] = useState<{ url: string; fallback?: boolean } | null>(null);
  const reelClips = match.reel_clips?.filter((c) => c.ytVideoId) || [];
  const teams = parseTeams(match.title);
  return (
    <div className="group rounded-2xl border border-white/[0.06] bg-white/[0.02] overflow-hidden transition-all duration-200 hover:border-white/[0.1]">
      <div
        onClick={() => onNavigate(match.id)}
        className="cursor-pointer flex items-center gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors"
      >
        <div className="w-9 h-9 rounded-xl bg-zinc-800/60 flex items-center justify-center flex-shrink-0 overflow-hidden">
          {(match.team_logo_home || match.team_logo_away) ? (
            <img src={match.team_logo_home || match.team_logo_away} alt="" className="w-full h-full object-contain p-1" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          {teams ? (
            <div className="flex items-center gap-1.5">
              <span className="text-zinc-300 font-semibold text-sm">{teams.t1}</span>
              <span className="text-zinc-600 text-xs">vs</span>
              <span className="text-zinc-300 font-semibold text-sm">{teams.t2}</span>
            </div>
          ) : (
            <p className="text-zinc-300 font-medium text-sm truncate">{match.title}</p>
          )}
          <p className="text-zinc-700 text-xs">{match.venue}</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {reelClips.length > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/20 text-green-400">
              {reelClips.length} clips
            </span>
          )}
          <ReelButton match={match} onReelReady={(url, fallback) => setReel({ url, fallback })} />
        </div>
      </div>

      {/* Compiled reel card — shown inline below match header */}
      {reel && <ReelCard url={reel.url} title={match.title} fallback={reel.fallback} />}

      {/* Highlight clips horizontal scroll */}
      {reelClips.length > 0 && (
        <div className="px-4 pb-3">
          <div className="flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {reelClips.map((clip, i) => {
              const typeColor = clip.type === '6' ? '#22c55e' : clip.type === '4' ? '#60a5fa' : '#f87171';
              const typeBg = clip.type === '6' ? 'rgba(34,197,94,0.1)' : clip.type === '4' ? 'rgba(96,165,250,0.1)' : 'rgba(248,113,113,0.1)';
              return (
                <a
                  key={i}
                  href={`https://www.youtube.com/watch?v=${clip.ytVideoId}&t=${clip.ytSeconds}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-shrink-0 flex flex-col items-center gap-1 group/clip"
                  title={clip.label}
                >
                  <div className="relative w-24 h-14 rounded-xl overflow-hidden border border-white/[0.06] group-hover/clip:border-white/20 transition-all">
                    <img
                      src={`https://img.youtube.com/vi/${clip.ytVideoId}/mqdefault.jpg`}
                      alt={clip.label}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover/clip:opacity-100 transition-opacity">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                    </div>
                    <div className="absolute top-1 left-1 text-[10px] font-black px-1.5 py-0.5 rounded" style={{ background: typeBg, color: typeColor }}>
                      {clip.type}
                    </div>
                  </div>
                  <span className="text-[9px] text-zinc-600 truncate w-24 text-center">{clip.batter || clip.label}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ReelButton({ match, onReelReady }: { match: Match; onReelReady: (url: string, fallback?: boolean) => void }) {
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  const clips = match.reel_clips?.filter((c) => c.ytVideoId) || [];
  if (clips.length === 0) return null;

  async function handleClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (state === 'done') return;
    setState('loading');
    try {
      const res = await fetch(`${API}/api/reel/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips, matchTitle: match.title, clipDuration: 10 }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      onReelReady(data.url, data.fallback);
      setState('done');
    } catch {
      setState('error');
      setTimeout(() => setState('idle'), 2000);
    }
  }

  return (
    <button
      onClick={handleClick}
      disabled={state === 'loading'}
      className={`flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border transition-colors ${
        state === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-400' :
        state === 'done' ? 'bg-green-500/20 border-green-500/30 text-green-300' :
        'bg-green-500/10 border-green-500/20 text-green-400 hover:bg-green-500/20'
      } disabled:opacity-60`}
    >
      {state === 'loading' ? (
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      ) : (
        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
      )}
      {state === 'loading' ? 'Compiling...' : state === 'error' ? 'Retry' : 'Reel'}
    </button>
  );
}

function ScoreDisplay({ score }: { score: MatchScore | null }) {
  if (!score) return (
    <div className="flex items-center justify-between bg-white/[0.04] border border-white/[0.06] rounded-xl px-3 py-2">
      <div className="flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
        <span className="text-zinc-500 text-xs">Innings in progress</span>
      </div>
      <span className="text-green-400 text-xs font-semibold">Live Score →</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-xl px-3 py-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
          <span className="text-white font-black text-lg tracking-tight">
            {score.runs}/{score.wickets}
          </span>
          <span className="text-zinc-500 text-xs">({score.overs} ov)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-zinc-500 text-[10px]">CRR</span>
          <span className="text-green-400 text-xs font-bold">{score.crr.toFixed(2)}</span>
          {score.target && (
            <span className="text-zinc-600 text-[10px] ml-1">T:{score.target}</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3 text-[10px] text-zinc-500">
        <span className="text-zinc-300">{score.batter1Name} <span className="text-white font-bold">{score.batter1Runs}</span>({score.batter1Balls})</span>
        <span className="text-zinc-700">·</span>
        <span className="text-zinc-300">{score.batter2Name} <span className="text-white font-bold">{score.batter2Runs}</span>({score.batter2Balls})</span>
      </div>
    </div>
  );
}

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
  reel_clips?: { ytVideoId: string; ytSeconds: number; type: string; label: string; batter: string }[];
}

// Parse "MI vs CSK" → { t1: 'MI', t2: 'CSK' }
function parseTeams(title: string) {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  if (m) return { t1: m[1].trim(), t2: m[2].trim() };
  const parts = title.split(/\s+vs\.?\s+/i);
  if (parts.length >= 2) return { t1: parts[0].trim(), t2: parts[1].trim() };
  return null;
}

function TeamAbbr({ name }: { name: string }) {
  // Use first letters of each word, max 3 chars
  const abbr = name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 3);
  return <span>{abbr}</span>;
}

const FEATURES = [
  { label: 'Live Streaming' },
  { label: 'Ball-by-Ball' },
  { label: 'Live Scores' },
  { label: 'Multi-Camera' },
  { label: 'Live Chat' },
  { label: 'Instant Alerts' },
];

// Fetches scores for ALL live matches at once and waits until all have responded
function useAllLiveScores(matchIds: string[]) {
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (matchIds.length === 0) { setReady(true); return; }
    setScores({});
    setReady(false);
    const received = new Set<string>();
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socks: ReturnType<typeof io>[] = [];

    // 1.5s timeout — show whatever we have by then
    const timer = setTimeout(() => setReady(true), 1500);

    matchIds.forEach((id) => {
      const s = io(API, { transports: ['websocket'], reconnectionAttempts: 3 });
      socks.push(s);
      s.on('connect', () => s.emit('join:match', id));
      s.on('score', (score: MatchScore) => {
        received.add(id);
        setScores((prev) => ({ ...prev, [id]: score }));
        if (received.size === matchIds.length) {
          clearTimeout(timer);
          setReady(true);
        }
      });
    });

    return () => {
      clearTimeout(timer);
      socks.forEach((s) => s.disconnect());
    };
  }, [matchIds.join(',')]);

  return { scores, ready };
}

export default function Home() {
  const { user, logout, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [navigating, setNavigating] = useState<string | null>(null);

  function goToMatch(id: string) {
    setNavigating(id);
    router.push(`/match/${id}/watch`);
  }

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    apiFetch('/api/matches', {}, token || undefined)
      .then(setMatches)
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, [_hasHydrated]);

  if (!_hasHydrated) return null;

  const liveMatches = matches.filter((m) => m.status === 'live');
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming');
  const completedMatches = matches.filter((m) => m.status === 'completed');

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { scores: liveScores, ready: scoresReady } = useAllLiveScores(
    loading ? [] : liveMatches.map((m) => m.id)
  );

  return (
    <div className="min-h-screen bg-[#07070e] text-white font-sans overflow-x-hidden">

      {/* ── Fixed ambient blobs ── */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute -top-40 -left-40 w-[700px] h-[700px] rounded-full bg-green-600/[0.07] blur-[140px]" />
        <div className="absolute top-[40%] -right-60 w-[500px] h-[500px] rounded-full bg-emerald-500/[0.05] blur-[120px]" />
        <div className="absolute -bottom-40 left-[30%] w-[600px] h-[400px] rounded-full bg-green-900/[0.15] blur-[100px]" />
      </div>

      {/* ── Navbar ── */}
      <nav className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#07070e]/75 backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center">
                <CricketLogo size={40} />
              </div>
              {liveMatches.length > 0 && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-[#07070e] animate-pulse" />}
            </div>
            <span className="font-bold text-white tracking-tight">CricketLive</span>
            {liveMatches.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] bg-red-500/10 text-red-400 border border-red-500/20 px-2 py-0.5 rounded-full font-semibold">
                <span className="w-1 h-1 bg-red-400 rounded-full animate-pulse" />{liveMatches.length} LIVE
              </span>
            )}
          </div>

          {/* Right */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {user?.role === 'admin' && (
              <button onClick={() => router.push('/admin')}
                className="flex items-center gap-1.5 text-xs bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/20 px-2.5 py-1.5 rounded-lg text-yellow-400 transition-all">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                <span className="hidden xs:inline">Admin</span>
              </button>
            )}
            <div className="flex items-center gap-2 bg-white/[0.05] border border-white/[0.08] rounded-xl px-2 sm:px-2.5 py-1.5">
              <div className="w-5 h-5 rounded-md bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0">
                {user?.email[0].toUpperCase()}
              </div>
              <span className="text-zinc-400 text-xs hidden sm:block max-w-[100px] truncate">{user?.email.split('@')[0]}</span>
            </div>
            <button onClick={logout} title="Logout"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-600 hover:text-red-400 hover:bg-red-500/10 transition-all">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
            </button>
          </div>
        </div>
      </nav>

      {/* ── Hero Banner ── */}
      <div className="relative overflow-hidden border-b border-white/[0.05]">
        {/* Grid pattern */}
        <div className="absolute inset-0 opacity-[0.03]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '40px 40px' }} />
        {/* Green radial glow center */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(34,197,94,0.12),transparent)]" />

        <div className="relative max-w-6xl mx-auto px-4 py-12 sm:py-20 flex flex-col items-center text-center gap-5 sm:gap-6">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 bg-green-500/10 border border-green-500/20 rounded-full px-4 py-1.5">
            <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
            <span className="text-green-400 text-xs font-semibold uppercase tracking-widest">
              {liveMatches.length > 0 ? `${liveMatches.length} Match${liveMatches.length > 1 ? 'es' : ''} Live Right Now` : 'Live Cricket Platform'}
            </span>
          </div>

          {/* Heading */}
          <h1 className="text-3xl sm:text-6xl font-black leading-[1.1] tracking-tight">
            <span className="text-white">Watch Cricket</span>
            <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-green-400 via-emerald-400 to-teal-400">
              Live & Free
            </span>
          </h1>

          <p className="text-zinc-400 text-sm sm:text-lg max-w-md leading-relaxed px-2">
            Ball-by-ball updates, multi-camera live streams aur real-time scores — sab ek jagah.
          </p>

          {/* CTA */}
          {liveMatches.length > 0 ? (
            <button
              onClick={() => goToMatch(liveMatches[0].id)}
              className="group flex items-center gap-2 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 text-white font-bold px-5 sm:px-7 py-3 sm:py-3.5 rounded-2xl shadow-xl shadow-green-500/25 transition-all duration-200 hover:shadow-green-500/40 hover:scale-[1.02] active:scale-[0.98] text-sm sm:text-base w-full sm:w-auto justify-center max-w-xs"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
              <span className="truncate">Abhi Dekho — {liveMatches[0].title}</span>
              <svg className="group-hover:translate-x-0.5 transition-transform flex-shrink-0" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          ) : (
            <div className="flex items-center gap-2 text-zinc-600 text-xs sm:text-sm border border-white/[0.06] rounded-2xl px-4 py-2.5 text-center">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Koi live match nahi abhi — upcoming matches neeche hain
            </div>
          )}

          {/* Stats */}
          <div className="flex items-center gap-6 sm:gap-10 pt-1">
            {[
              { val: liveMatches.length.toString(), label: 'Live Now', color: 'text-red-400' },
              { val: upcomingMatches.length.toString(), label: 'Upcoming', color: 'text-yellow-400' },
              { val: matches.length.toString(), label: 'Total Matches', color: 'text-green-400' },
            ].map(({ val, label, color }) => (
              <div key={label} className="flex flex-col items-center gap-0.5">
                <span className={`text-xl sm:text-2xl font-black ${color}`}>{val}</span>
                <span className="text-zinc-600 text-[10px] sm:text-[11px] uppercase tracking-wider">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Feature Ticker Strip ── */}
      <div className="border-b border-white/[0.05] bg-white/[0.02] py-3 overflow-hidden select-none">
        <div className="flex items-center gap-8 animate-[marquee_20s_linear_infinite] whitespace-nowrap w-max">
          {[...FEATURES, ...FEATURES].map((f, i) => (
            <div key={i} className="flex items-center gap-2 text-zinc-500 text-xs font-medium">
              <span className="text-green-500/70">●</span>
              <span>{f.label}</span>
              <span className="text-zinc-700 ml-4">·</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main Content ── */}
      <main className="relative max-w-6xl mx-auto px-4 sm:px-5 py-8 sm:py-10 flex flex-col gap-10 sm:gap-12">

        {/* Loading — matches fetch OR scores not ready yet */}
        {(loading || (!loading && liveMatches.length > 0 && !scoresReady)) && (
          <div className="flex flex-col items-center justify-center py-32 gap-5">
            <div className="relative w-14 h-14">
              <div className="absolute inset-0 border-4 border-white/5 border-t-green-500 rounded-full animate-spin" />
              <div className="absolute inset-2 border-4 border-white/5 border-b-emerald-400 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.8s' }} />
            </div>
            <p className="text-zinc-600 text-sm">{loading ? 'Matches load ho rahe hain...' : 'Live scores aa rahe hain...'}</p>
          </div>
        )}

        {/* Empty */}
        {!loading && scoresReady && matches.length === 0 && (
          <div className="flex flex-col items-center justify-center py-32 gap-6">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-green-500/10 to-emerald-500/5 border border-green-500/10 flex items-center justify-center"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M8 12l2 2 4-4"/></svg></div>
            <div className="text-center">
              <p className="text-white font-bold text-xl">Koi match schedule nahi</p>
              <p className="text-zinc-600 text-sm mt-1.5">Admin se match add karwao — phir yahan dikhega</p>
            </div>
          </div>
        )}

        {/* ── LIVE MATCHES ── */}
        {!loading && scoresReady && liveMatches.length > 0 && (
          <section className="flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-red-500/15 border border-red-500/20 flex items-center justify-center">
                  <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
                </div>
                <div>
                  <h2 className="text-white font-bold text-lg leading-none">Live Now</h2>
                  <p className="text-zinc-600 text-xs mt-0.5">{liveMatches.length} match{liveMatches.length > 1 ? 'es' : ''} chal raha hai</p>
                </div>
              </div>
              <span className="text-xs bg-red-500/10 text-red-400 border border-red-500/20 px-3 py-1 rounded-full font-semibold animate-pulse">
                ● LIVE
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {liveMatches.map((match) => (
                <div
                  key={match.id}
                  onClick={() => goToMatch(match.id)}
                  onMouseEnter={() => router.prefetch(`/match/${match.id}/watch`)}
                  className="cursor-pointer group relative overflow-hidden rounded-3xl border border-white/[0.08] hover:border-red-500/30 transition-all duration-300 hover:shadow-2xl hover:shadow-red-500/10 hover:-translate-y-0.5"
                >
                  {navigating === match.id && (
                    <div className="absolute inset-0 z-10 bg-black/60 backdrop-blur-sm flex items-center justify-center rounded-3xl">
                      <div className="w-8 h-8 border-3 border-white/20 border-t-white rounded-full animate-spin" />
                    </div>
                  )}
                  {/* Card gradient bg */}
                  <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-[#0f0f18] to-[#0a0a12]" />
                  <div className="absolute inset-0 bg-gradient-to-br from-red-500/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  {/* Top accent line */}
                  <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-red-500 via-red-400 to-transparent" />

                  <div className="relative p-5 flex flex-col gap-4">
                    {/* Top row: LIVE badge + venue */}
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[10px] bg-red-500/15 text-red-400 border border-red-500/25 px-2.5 py-1 rounded-full font-bold uppercase tracking-wide">
                        <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />LIVE
                      </span>
                      <div className="flex items-center gap-1 text-zinc-600 text-[10px]">
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                        <span className="truncate max-w-[120px]">{match.venue}</span>
                      </div>
                    </div>

                    {/* ── IPL-style Team vs Team Scorecard ── */}
                    {(() => {
                      const teams = parseTeams(match.title);
                      if (!teams) return (
                        <h3 className="text-white font-bold text-lg leading-tight">{match.title}</h3>
                      );
                      return (
                        <div className="flex flex-col gap-3">
                          {/* Team row */}
                          <div className="flex items-center justify-between gap-2">
                            {/* Team 1 */}
                            <div className="flex flex-col items-center gap-1 flex-1">
                              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500/20 to-blue-600/5 border border-blue-500/20 flex items-center justify-center overflow-hidden">
                                {match.team_logo_home ? (
                                  <img src={match.team_logo_home} alt={teams.t1} className="w-full h-full object-contain p-1" />
                                ) : (
                                  <span className="text-blue-300 font-black text-sm"><TeamAbbr name={teams.t1} /></span>
                                )}
                              </div>
                              <span className="text-white font-bold text-xs text-center leading-tight">{teams.t1}</span>
                            </div>

                            {/* VS divider */}
                            <div className="flex flex-col items-center gap-0.5 px-2">
                              <span className="text-zinc-600 text-[10px] font-bold uppercase tracking-widest">vs</span>
                              <div className="w-px h-6 bg-white/10" />
                            </div>

                            {/* Team 2 */}
                            <div className="flex flex-col items-center gap-1 flex-1">
                              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-yellow-500/20 to-yellow-600/5 border border-yellow-500/20 flex items-center justify-center overflow-hidden">
                                {match.team_logo_away ? (
                                  <img src={match.team_logo_away} alt={teams.t2} className="w-full h-full object-contain p-1" />
                                ) : (
                                  <span className="text-yellow-300 font-black text-sm"><TeamAbbr name={teams.t2} /></span>
                                )}
                              </div>
                              <span className="text-white font-bold text-xs text-center leading-tight">{teams.t2}</span>
                            </div>
                          </div>

                          {/* Live Score Strip */}
                          <ScoreDisplay score={liveScores[match.id] ?? null} />
                        </div>
                      );
                    })()}

                    {/* Watch button */}
                    <div className="flex items-center justify-between pt-1 border-t border-white/[0.05]">
                      <span className="text-zinc-600 text-xs">Tap to watch live</span>
                      <div className="flex items-center gap-2 bg-green-500/10 group-hover:bg-green-500/20 border border-green-500/20 text-green-400 text-xs font-semibold px-3 py-1.5 rounded-xl transition-all">
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                        Watch Now
                        <svg className="group-hover:translate-x-0.5 transition-transform" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6" /></svg>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── UPCOMING MATCHES ── */}
        {!loading && scoresReady && upcomingMatches.length > 0 && (
          <section className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-yellow-500/10 border border-yellow-500/15 flex items-center justify-center"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div>
              <div>
                <h2 className="text-white font-bold text-lg leading-none">Upcoming Matches</h2>
                <p className="text-zinc-600 text-xs mt-0.5">Jaldi aane wale matches</p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {upcomingMatches.map((match, i) => (
                <div
                  key={match.id}
                  onClick={() => goToMatch(match.id)}
                  className="cursor-pointer group relative overflow-hidden rounded-2xl border border-white/[0.06] hover:border-yellow-500/20 bg-white/[0.02] hover:bg-white/[0.04] transition-all duration-200 hover:-translate-y-px"
                >
                  <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-gradient-to-b from-yellow-500/60 to-yellow-500/10 rounded-l-2xl" />
                  <div className="pl-4 sm:pl-5 pr-3 sm:pr-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-yellow-500/8 border border-yellow-500/15 flex items-center justify-center flex-shrink-0"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div>
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[10px] text-yellow-400 font-semibold uppercase tracking-wide">#{i + 1} Upcoming</span>
                        {(() => {
                          const teams = parseTeams(match.title);
                          return teams ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-white font-bold text-sm">{teams.t1}</span>
                              <span className="text-zinc-600 text-xs font-bold">vs</span>
                              <span className="text-white font-bold text-sm">{teams.t2}</span>
                            </div>
                          ) : (
                            <p className="text-white font-semibold text-sm truncate">{match.title}</p>
                          );
                        })()}
                        <p className="text-zinc-600 text-xs flex items-center gap-1 truncate">
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                          {match.venue}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="hidden sm:block text-xs text-zinc-600 bg-white/[0.03] border border-white/[0.06] px-2.5 py-1 rounded-lg">Set Reminder</span>
                      <div className="w-7 h-7 rounded-lg bg-white/[0.04] group-hover:bg-yellow-500/10 flex items-center justify-center transition-all">
                        <svg className="group-hover:translate-x-0.5 transition-transform" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2"><path d="m9 18 6-6-6-6" /></svg>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── COMPLETED MATCHES ── */}
        {!loading && scoresReady && completedMatches.length > 0 && (
          <section className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-zinc-800 border border-zinc-700/50 flex items-center justify-center"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg></div>
              <div>
                <h2 className="text-zinc-400 font-bold text-lg leading-none">Completed</h2>
                <p className="text-zinc-700 text-xs mt-0.5">Pichle matches</p>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {completedMatches.map((match) => (
                <CompletedMatchCard key={match.id} match={match} onNavigate={goToMatch} />
              ))}
            </div>
          </section>
        )}

        {/* ── Why CricketLive section ── */}
        {!loading && scoresReady && (
          <section className="rounded-3xl border border-white/[0.06] bg-gradient-to-br from-white/[0.03] to-transparent overflow-hidden">
            <div className="p-6 sm:p-8 flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <h2 className="text-white font-bold text-xl">Kyun CricketLive?</h2>
                <p className="text-zinc-500 text-sm">Sabse best cricket streaming experience</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>, title: 'Zero Lag', desc: 'Ultra-low latency live stream' },
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>, title: 'Har Device', desc: 'Mobile, tablet, desktop' },
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><path d="M15 10l4.553-2.069A1 1 0 0 1 21 8.82v6.36a1 1 0 0 1-1.447.89L15 14"/><rect x="1" y="6" width="15" height="12" rx="2"/></svg>, title: 'Multi-Camera', desc: 'Alag angles se dekho' },
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>, title: 'Live Score', desc: 'Ball-by-ball updates' },
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>, title: 'Live Chat', desc: 'Fans ke saath baat karo' },
                  { icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>, title: 'Secure', desc: 'Safe & private platform' },
                ].map(({ icon, title, desc }) => (
                  <div key={title} className="flex flex-col gap-2 bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.05] rounded-2xl p-4 transition-colors">
                    <span>{icon}</span>
                    <div>
                      <p className="text-white font-semibold text-sm">{title}</p>
                      <p className="text-zinc-600 text-xs mt-0.5">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-white/[0.05] mt-4">
        <div className="max-w-6xl mx-auto px-4 sm:px-5 py-6 sm:py-8 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center">
              <CricketLogo size={36} />
            </div>
            <span className="text-zinc-500 text-sm font-medium">CricketLive</span>
          </div>
          <p className="text-zinc-700 text-xs">© 2025 CricketLive · Made with love for cricket fans</p>
          <div className="flex items-center gap-4">
            {['Live', 'Scores', 'Chat'].map((l) => (
              <span key={l} className="text-zinc-700 hover:text-zinc-400 text-xs cursor-pointer transition-colors">{l}</span>
            ))}
          </div>
        </div>
      </footer>

      <PWAInstallPrompt />

      <style jsx global>{`
        @keyframes marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
}
