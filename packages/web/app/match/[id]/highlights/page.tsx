'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import CricketLogo from '@/components/CricketLogo';

function SneekPeek({ h, onClose }: { h: Highlight; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-[#111118] border border-white/10 rounded-2xl overflow-hidden shadow-2xl shadow-black/80 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mini player */}
        <div className="relative w-full" style={{ aspectRatio: '16/9' }}>
          <iframe
            src={`https://www.youtube.com/embed/${h.ytVideoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1`}
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ border: 'none' }}
          />
        </div>
        {/* Info row */}
        <div className="flex items-center justify-between px-3 py-2.5 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
              h.type === '6' ? 'bg-green-500/20 text-green-400' :
              h.type === '4' ? 'bg-blue-500/20 text-blue-400' :
              'bg-red-500/20 text-red-400'
            }`}>{h.type}</span>
            <span className="text-white text-xs font-medium truncate">{h.label}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <a
              href={`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${h.ytSeconds}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-zinc-400 hover:text-white text-xs flex items-center gap-1 transition-colors"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              Replay
            </a>
            <button onClick={onClose} className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface Match { id: string; title: string; venue: string; status: string; }
interface Highlight {
  id: string;
  type: '4' | '6' | 'W';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at: string;
}

const BALL_STYLE: Record<string, string> = {
  '0': 'bg-zinc-800 text-zinc-400',
  '1': 'bg-zinc-700 text-white',
  '2': 'bg-zinc-700 text-white',
  '3': 'bg-zinc-700 text-white',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'WD': 'bg-yellow-500 text-black',
  'NB': 'bg-orange-500 text-white',
};

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-3 flex flex-col gap-1">
      <span className="text-zinc-500 text-xs">{label}</span>
      <span className="text-white font-bold text-xl">{value}</span>
      {sub && <span className="text-zinc-600 text-xs">{sub}</span>}
    </div>
  );
}

export default function HighlightsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const score = useLiveScore(id);
  const [match, setMatch] = useState<Match | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [filter, setFilter] = useState<'all' | '4' | '6' | 'W'>('all');
  const [activeClip, setActiveClip] = useState<Highlight | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
  }, [id]);

  // REST fetch — persistent highlights from DB
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    fetch(`${API}/api/highlights/${id}`)
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data)) setHighlights(data); })
      .catch(() => {});
  }, [id]);

  // Socket — live updates during match
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:get', { matchId: id });
    });
    socket.on('highlight:list', (list: Highlight[]) => setHighlights(list));
    return () => socket.disconnect();
  }, [id]);

  const matchEnded =
    match?.status === 'completed' ||
    // score se detect karo — 2nd inning mein target cross, all out, ya overs khatam
    (!!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target ||
      score.wickets >= 10 ||
      score.overs >= score.totalOvers
    ));
  const fours = highlights.filter((h) => h.type === '4');
  const sixes = highlights.filter((h) => h.type === '6');
  const wickets = highlights.filter((h) => h.type === 'W');
  const filtered = filter === 'all' ? highlights : highlights.filter((h) => h.type === filter);

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">
      {activeClip && matchEnded && (
        <SneekPeek h={activeClip} onClose={() => setActiveClip(null)} />
      )}

      {/* Nav */}
      <nav className="flex items-center justify-between px-4 md:px-6 h-14 border-b border-white/[0.06] bg-[#08080f]/90 backdrop-blur-xl sticky top-0 z-30">
        <button
          onClick={() => router.push(`/match/${id}/watch`)}
          className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors group"
        >
          <div className="w-8 h-8 rounded-lg bg-white/5 group-hover:bg-white/10 flex items-center justify-center transition-colors">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </div>
          <span className="text-sm font-medium hidden sm:block">
            {mounted && matchEnded ? 'Watch Replay' : 'Watch Live'}
          </span>
        </button>

        <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2">
          <div className="w-8 h-8 rounded-xl bg-green-500/10 flex items-center justify-center">
            <CricketLogo size={30} />
          </div>
          <span className="text-white font-bold text-sm hidden sm:block truncate max-w-[200px]">
            {mounted ? (match?.title || 'Match Highlights') : 'Match Highlights'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {score && !matchEnded && (
            <div className="flex items-center gap-1.5 bg-red-500/15 border border-red-500/25 px-2.5 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              <span className="text-red-400 text-xs font-bold tracking-wide">LIVE</span>
            </div>
          )}
          {mounted && matchEnded && (
            <button
              onClick={() => router.push(`/match/${id}/summary`)}
              className="flex items-center gap-1.5 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 px-2.5 py-1.5 rounded-full transition-colors"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="text-green-400"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              <span className="text-green-400 text-xs font-bold">Summary</span>
            </button>
          )}
        </div>
      </nav>

      <div className="max-w-4xl w-full mx-auto px-3 sm:px-4 md:px-6 py-5 sm:py-6 flex flex-col gap-5 sm:gap-6">

        {/* Match Header */}
        <div className="flex flex-col gap-1">
          <h1 className="text-white font-bold text-xl sm:text-2xl">{mounted ? (match?.title || 'Loading...') : 'Loading...'}</h1>
          {match?.venue && (
            <p className="text-zinc-500 text-sm flex items-center gap-1.5">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              {match.venue}
            </p>
          )}
        </div>

        {score ? (
          <>
            {/* Scoreboard */}
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-5 flex flex-col gap-4">
              {/* Teams + Score */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-green-400 font-semibold bg-green-500/10 px-2 py-0.5 rounded-full">BATTING</span>
                    <span className="text-white font-bold text-lg">{score.battingTeam}</span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-white font-bold text-3xl sm:text-4xl">{score.runs}/{score.wickets}</span>
                    <span className="text-zinc-500 text-sm">({score.overs}/{score.totalOvers} ov)</span>
                  </div>
                  {score.target && (
                    <span className="text-yellow-400 text-sm font-medium">
                      Target: {score.target} · Need {Math.max(0, score.target - score.runs)} off {Math.max(0, (score.totalOvers - score.overs) * 6 | 0)} balls
                    </span>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-zinc-500 text-xs">vs</span>
                  <span className="text-zinc-300 font-semibold">{score.bowlingTeam}</span>
                  <span className="text-xs text-zinc-600 bg-white/[0.03] px-2 py-0.5 rounded-full border border-white/[0.05]">
                    {score.matchType} · Inning {score.inning}
                  </span>
                </div>
              </div>

              {/* Last balls */}
              {score.lastBalls.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-zinc-500 text-xs uppercase tracking-widest">This Over</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    {score.lastBalls.slice(-6).map((b, i) => (
                      <span key={i} className={`w-9 h-9 rounded-full text-sm font-bold flex items-center justify-center ${BALL_STYLE[b] || 'bg-zinc-700 text-white'}`}>{b}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Toss info */}
              {score.tossInfo && (
                <p className="text-zinc-500 text-xs border-t border-white/[0.05] pt-3">{score.tossInfo}</p>
              )}
            </div>

            {/* Batters */}
            <div className="flex flex-col gap-2">
              <span className="text-zinc-500 text-xs uppercase tracking-widest">At The Crease</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, onStrike: true },
                  { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, onStrike: false },
                ].filter(b => b.name).map((b) => (
                  <div key={b.name} className="bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {b.onStrike && <span className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" />}
                      <span className="text-white font-semibold truncate">{b.name}</span>
                    </div>
                    <div className="flex items-center gap-3 text-right flex-shrink-0">
                      <div className="flex flex-col items-end">
                        <span className="text-white font-bold text-lg leading-none">{b.runs}</span>
                        <span className="text-zinc-600 text-xs">({b.balls}b)</span>
                      </div>
                      <div className="flex flex-col items-end text-xs text-zinc-500">
                        <span>{b.fours} <span className="text-blue-400">4s</span></span>
                        <span>{b.sixes} <span className="text-green-400">6s</span></span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bowler */}
            {score.bowlerName && (
              <div className="flex flex-col gap-2">
                <span className="text-zinc-500 text-xs uppercase tracking-widest">Bowling</span>
                <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-3 flex items-center justify-between">
                  <span className="text-white font-semibold">{score.bowlerName}</span>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="text-zinc-400">{score.bowlerOvers} ov</span>
                    <span className="text-zinc-400">{score.bowlerRuns} runs</span>
                    <span className="text-red-400 font-bold">{score.bowlerWickets}W</span>
                  </div>
                </div>
              </div>
            )}

            {/* Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              <StatCard label="CRR" value={score.crr} sub="Current Run Rate" />
              {score.rrr > 0 && <StatCard label="RRR" value={score.rrr} sub="Required Run Rate" />}
              <StatCard
                label="Partnership"
                value={`${score.partnership} (${score.partnershipBalls}b)`}
                sub={`${score.batter1Name} & ${score.batter2Name}`}
              />
              {score.lastWicket && <StatCard label="Last Wicket" value={score.lastWicket} />}
            </div>

            {/* Highlights Summary Badges */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl px-4 py-3 flex flex-col items-center gap-1">
                <span className="text-blue-400 font-bold text-3xl">{fours.length}</span>
                <span className="text-blue-300 text-xs font-semibold">FOURS</span>
              </div>
              <div className="bg-green-500/10 border border-green-500/20 rounded-2xl px-4 py-3 flex flex-col items-center gap-1">
                <span className="text-green-400 font-bold text-3xl">{sixes.length}</span>
                <span className="text-green-300 text-xs font-semibold">SIXES</span>
              </div>
              <div className="bg-red-500/10 border border-red-500/20 rounded-2xl px-4 py-3 flex flex-col items-center gap-1">
                <span className="text-red-400 font-bold text-3xl">{wickets.length}</span>
                <span className="text-red-300 text-xs font-semibold">WICKETS</span>
              </div>
            </div>
          </>
        ) : (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 border-2 border-white/10 border-t-green-500 rounded-full animate-spin" />
          </div>
        )}

        {/* Highlights Feed — sirf match end ke baad */}
        {!mounted ? null : !matchEnded ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center">
              <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
            </div>
            <div className="flex flex-col items-center gap-1 text-center">
              <span className="text-white font-semibold">Match Abhi Live Hai</span>
              <span className="text-zinc-500 text-sm">Highlights match khatam hone ke baad yahan dikhenge</span>
            </div>
            <button
              onClick={() => router.push(`/match/${id}/watch`)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors text-sm font-medium"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              Live Dekhne Jao
            </button>
          </div>
        ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-white font-bold text-lg">Highlights</span>
            <span className="text-zinc-500 text-xs">{highlights.length} moments</span>
          </div>

          {/* Filter tabs */}
          <div className="flex gap-2">
            {(['all', '6', '4', 'W'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  filter === f
                    ? f === '6' ? 'bg-green-500 border-green-500 text-white'
                    : f === '4' ? 'bg-blue-500 border-blue-500 text-white'
                    : f === 'W' ? 'bg-red-500 border-red-500 text-white'
                    : 'bg-white/10 border-white/20 text-white'
                    : 'bg-transparent border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                {f === 'all' ? 'All' : f === 'W' ? 'Wickets' : f === '6' ? 'Sixes' : 'Fours'}
                {f !== 'all' && (
                  <span className="ml-1.5 opacity-70">
                    {f === '6' ? sixes.length : f === '4' ? fours.length : wickets.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="text-center py-12 text-zinc-600 text-sm">
              {highlights.length === 0
                ? 'Abhi koi highlight nahi — admin ke 4/6/W mark karne pe yahan dikhega'
                : 'Is filter mein koi highlight nahi'}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filtered.slice().reverse().map((h, idx) => (
                <div
                  key={h.id}
                  onClick={() => h.ytVideoId && setActiveClip(h)}
                  className={`flex items-center gap-4 bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-3.5 transition-all group ${h.ytVideoId ? 'hover:bg-white/[0.06] hover:border-white/[0.1] cursor-pointer' : 'cursor-default'}`}
                >
                  {/* Index */}
                  <span className="text-zinc-700 text-xs w-5 text-right flex-shrink-0">
                    {filtered.length - idx}
                  </span>

                  {/* Type badge */}
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center text-base font-bold flex-shrink-0 ${
                    h.type === '6' ? 'bg-green-500/20 text-green-400 ring-1 ring-green-500/30' :
                    h.type === '4' ? 'bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30' :
                    'bg-red-500/20 text-red-400 ring-1 ring-red-500/30'
                  }`}>{h.type}</span>

                  {/* Info */}
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    <span className="text-white font-semibold text-sm truncate">{h.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-500 text-xs">
                        {new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {h.ytVideoId && (
                        <>
                          <span className="text-zinc-700">·</span>
                          <span className="text-zinc-500 text-xs">YT {fmtTime(h.ytSeconds)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Play + Download buttons */}
                  {h.ytVideoId && (
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <div
                        className="w-8 h-8 rounded-full bg-white/5 group-hover:bg-red-500/20 flex items-center justify-center transition-colors text-zinc-600 group-hover:text-red-400"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                      </div>
                      <a
                        href={`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${h.ytSeconds}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="YouTube pe download karo"
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-blue-500/20 flex items-center justify-center transition-colors text-zinc-600 hover:text-blue-400"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        )}

      </div>
    </div>
  );
}
