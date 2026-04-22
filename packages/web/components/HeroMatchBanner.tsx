'use client';
import { useState, useEffect } from 'react';
import type { MatchScore } from '@/hooks/useLiveScore';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_logo_home?: string;
  team_logo_away?: string;
}

interface Props {
  match: Match | null;
  score: MatchScore | null;
  onWatch: (id: string) => void;
  navigating: boolean;
  liveCount: number;
  upcomingCount: number;
  totalCount: number;
}

function parseTeams(title: string) {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  if (m) return { t1: m[1].trim(), t2: m[2].trim() };
  const parts = title.split(/\s+vs\.?\s+/i);
  if (parts.length >= 2) return { t1: parts[0].trim(), t2: parts[1].trim() };
  return null;
}

function TeamAbbr({ name }: { name: string }) {
  return <span>{name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 3)}</span>;
}

// Animated counter
function Counter({ to, color }: { to: number; color: string }) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (to === 0) return;
    let start = 0;
    const step = Math.ceil(to / 20);
    const t = setInterval(() => {
      start += step;
      if (start >= to) { setVal(to); clearInterval(t); }
      else setVal(start);
    }, 40);
    return () => clearInterval(t);
  }, [to]);
  return <span className={`text-2xl sm:text-3xl font-black tabular-nums ${color}`}>{val}</span>;
}

export default function HeroMatchBanner({ match, score, onWatch, navigating, liveCount, upcomingCount, totalCount }: Props) {
  const [pulse, setPulse] = useState(false);

  // Pulse effect when score updates
  useEffect(() => {
    if (!score) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 600);
    return () => clearTimeout(t);
  }, [score?.runs, score?.wickets]);

  const teams = match ? parseTeams(match.title) : null;

  return (
    <div className="relative w-full overflow-hidden">

      {/* ── Background grid + glow ── */}
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0 opacity-[0.025]"
          style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,1) 1px,transparent 1px)', backgroundSize: '44px 44px' }}
        />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] rounded-full bg-green-500/[0.08] blur-[80px]" />
        <div className="absolute bottom-0 right-0 w-[300px] h-[200px] rounded-full bg-blue-500/[0.05] blur-[60px]" />
      </div>

      <div className="relative px-4 sm:px-6 pt-6 pb-5 flex flex-col gap-5">

        {/* ── Section label ── */}
        <div className="flex items-center justify-between opacity-0 animate-fade-in" style={{ animationFillMode: 'forwards' }}>
          <div className="flex items-center gap-2">
            <div className="w-1 h-5 bg-gradient-to-b from-green-400 to-emerald-600 rounded-full" />
            <span className="text-white font-bold text-base tracking-tight">
              {liveCount > 0 ? "Today's Match" : "Upcoming Match"}
            </span>
          </div>
          {liveCount > 0 && (
            <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 rounded-full px-3 py-1">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
              </span>
              <span className="text-red-400 text-[11px] font-black tracking-widest">LIVE</span>
            </div>
          )}
        </div>

        {/* ── Main Hero Card ── */}
        {match ? (
          <div
            className="relative overflow-hidden rounded-3xl border border-white/[0.08] cursor-pointer group opacity-0 animate-float-up"
            style={{ animationDelay: '100ms', animationFillMode: 'forwards', background: 'linear-gradient(135deg, #0f1923 0%, #0a0f1a 50%, #0d1520 100%)' }}
            onClick={() => onWatch(match.id)}
          >
            {/* Top accent line — animated gradient */}
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-green-400 to-transparent opacity-80" />

            {/* Hover glow overlay */}
            <div className="absolute inset-0 bg-gradient-to-br from-green-500/[0.04] to-blue-500/[0.02] opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

            {/* Navigating overlay */}
            {navigating && (
              <div className="absolute inset-0 z-20 bg-black/70 backdrop-blur-sm flex items-center justify-center rounded-3xl">
                <div className="flex flex-col items-center gap-3">
                  <div className="relative w-10 h-10">
                    <div className="absolute inset-0 border-3 border-white/10 border-t-green-400 rounded-full animate-spin" />
                  </div>
                  <span className="text-white text-sm font-medium">Loading match...</span>
                </div>
              </div>
            )}

            <div className="relative p-5 sm:p-6 flex flex-col gap-5">

              {/* Venue row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-zinc-500 text-xs">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
                  </svg>
                  <span className="truncate max-w-[180px]">{match.venue || 'TBD'}</span>
                </div>
                <span className="text-zinc-600 text-[10px] font-medium bg-white/[0.04] border border-white/[0.06] px-2 py-0.5 rounded-full">
                  {match.status === 'live' ? 'T20' : new Date(match.match_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </span>
              </div>

              {/* ── Teams vs Teams ── */}
              {teams ? (
                <div className="flex items-center justify-between gap-3">

                  {/* Team 1 */}
                  <div className="flex flex-col items-center gap-2 flex-1 opacity-0 animate-slide-left" style={{ animationDelay: '200ms', animationFillMode: 'forwards' }}>
                    <div className="relative">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-blue-500/20 to-blue-900/10 border border-blue-500/20 flex items-center justify-center overflow-hidden shadow-lg shadow-blue-500/10 group-hover:border-blue-400/30 transition-colors">
                        {match.team_logo_home ? (
                          <img src={match.team_logo_home} alt={teams.t1} className="w-full h-full object-contain p-2" />
                        ) : (
                          <span className="text-blue-300 font-black text-lg"><TeamAbbr name={teams.t1} /></span>
                        )}
                      </div>
                      {/* Score badge on logo */}
                      {score && (
                        <div className={`absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#0f1923] border border-white/10 rounded-full px-2 py-0.5 text-[10px] font-black text-white whitespace-nowrap transition-all duration-300 ${pulse ? 'scale-110 border-green-500/40' : ''}`}>
                          {score.runs}/{score.wickets}
                        </div>
                      )}
                    </div>
                    <span className="text-white font-bold text-sm text-center leading-tight mt-1">{teams.t1}</span>
                  </div>

                  {/* VS center */}
                  <div className="flex flex-col items-center gap-1 px-1 opacity-0 animate-scale-in" style={{ animationDelay: '300ms', animationFillMode: 'forwards' }}>
                    <div className="w-10 h-10 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center">
                      <span className="text-zinc-400 text-xs font-black tracking-widest">VS</span>
                    </div>
                    {score && (
                      <span className="text-zinc-600 text-[10px] font-medium">
                        {score.overs} ov
                      </span>
                    )}
                  </div>

                  {/* Team 2 */}
                  <div className="flex flex-col items-center gap-2 flex-1 opacity-0 animate-slide-right" style={{ animationDelay: '200ms', animationFillMode: 'forwards' }}>
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-orange-500/20 to-orange-900/10 border border-orange-500/20 flex items-center justify-center overflow-hidden shadow-lg shadow-orange-500/10 group-hover:border-orange-400/30 transition-colors">
                      {match.team_logo_away ? (
                        <img src={match.team_logo_away} alt={teams.t2} className="w-full h-full object-contain p-2" />
                      ) : (
                        <span className="text-orange-300 font-black text-lg"><TeamAbbr name={teams.t2} /></span>
                      )}
                    </div>
                    <span className="text-white font-bold text-sm text-center leading-tight mt-1">{teams.t2}</span>
                  </div>
                </div>
              ) : (
                <h3 className="text-white font-bold text-xl text-center">{match.title}</h3>
              )}

              {/* ── Live Score Strip ── */}
              {score ? (
                <div className={`flex items-center justify-between bg-white/[0.04] border rounded-2xl px-4 py-3 transition-all duration-300 ${pulse ? 'border-green-500/30 bg-green-500/[0.04]' : 'border-white/[0.06]'}`}>
                  <div className="flex items-center gap-2.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                    </span>
                    <span className="text-white font-black text-xl tracking-tight">{score.runs}/{score.wickets}</span>
                    <span className="text-zinc-500 text-xs">({score.overs} ov)</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end">
                      <span className="text-zinc-500 text-[10px] uppercase tracking-wider">CRR</span>
                      <span className="text-green-400 text-sm font-black">{score.crr.toFixed(2)}</span>
                    </div>
                    {score.target && (
                      <div className="flex flex-col items-end">
                        <span className="text-zinc-500 text-[10px] uppercase tracking-wider">Target</span>
                        <span className="text-yellow-400 text-sm font-black">{score.target}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : match.status === 'live' ? (
                <div className="flex items-center justify-between bg-white/[0.03] border border-white/[0.06] rounded-2xl px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
                    <span className="text-zinc-500 text-xs">Innings in progress</span>
                  </div>
                  <span className="text-green-400 text-xs font-semibold">Live Score →</span>
                </div>
              ) : null}

              {/* ── Batters row ── */}
              {score?.batter1Name && (
                <div className="flex items-center gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                  {[
                    { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls },
                    { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls },
                  ].filter(b => b.name).map((b, i) => (
                    <div key={i} className="flex items-center gap-1.5 bg-white/[0.03] border border-white/[0.05] rounded-xl px-3 py-1.5 flex-shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" style={{ opacity: i === 0 ? 1 : 0.3 }} />
                      <span className="text-zinc-300 text-xs font-medium">{b.name}</span>
                      <span className="text-white text-xs font-black">{b.runs}</span>
                      <span className="text-zinc-600 text-[10px]">({b.balls})</span>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Watch Live Button ── */}
              <button
                onClick={(e) => { e.stopPropagation(); onWatch(match.id); }}
                className="relative group/btn w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl font-bold text-sm overflow-hidden transition-all duration-300 hover:scale-[1.01] active:scale-[0.99]"
                style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 60%, #166534 100%)' }}
              >
                {/* Glow behind button */}
                <div className="absolute inset-0 opacity-0 group-hover/btn:opacity-100 transition-opacity duration-300"
                  style={{ background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)' }} />
                {/* Shimmer sweep */}
                <div className="absolute inset-0 opacity-0 group-hover/btn:opacity-100 transition-opacity duration-500"
                  style={{ background: 'linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.12) 50%, transparent 60%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s linear infinite' }} />

                <span className="relative flex items-center gap-2 text-white">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Watch Live
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="group-hover/btn:translate-x-0.5 transition-transform">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
              </button>

            </div>
          </div>
        ) : (
          /* No match state */
          <div className="rounded-3xl border border-white/[0.06] bg-white/[0.02] p-8 flex flex-col items-center gap-4 text-center opacity-0 animate-float-up" style={{ animationFillMode: 'forwards' }}>
            <div className="w-16 h-16 rounded-2xl bg-zinc-800/60 border border-zinc-700/40 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5">
                <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
              </svg>
            </div>
            <div>
              <p className="text-zinc-400 font-semibold">Koi live match nahi abhi</p>
              <p className="text-zinc-700 text-sm mt-1">Upcoming matches neeche dekho</p>
            </div>
          </div>
        )}

        {/* ── Stats Row ── */}
        <div className="grid grid-cols-3 gap-3 opacity-0 animate-float-up" style={{ animationDelay: '300ms', animationFillMode: 'forwards' }}>
          {[
            { val: liveCount, label: 'Live Now', color: 'text-red-400', bg: 'from-red-500/10 to-red-500/5', border: 'border-red-500/15', dot: 'bg-red-500' },
            { val: upcomingCount, label: 'Upcoming', color: 'text-yellow-400', bg: 'from-yellow-500/10 to-yellow-500/5', border: 'border-yellow-500/15', dot: 'bg-yellow-500' },
            { val: totalCount, label: 'Total', color: 'text-green-400', bg: 'from-green-500/10 to-green-500/5', border: 'border-green-500/15', dot: 'bg-green-500' },
          ].map(({ val, label, color, bg, border, dot }) => (
            <div key={label} className={`flex flex-col items-center gap-1 bg-gradient-to-b ${bg} border ${border} rounded-2xl py-3 px-2`}>
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dot} ${label === 'Live Now' && val > 0 ? 'animate-pulse' : ''}`} />
                <Counter to={val} color={color} />
              </div>
              <span className="text-zinc-600 text-[10px] uppercase tracking-wider font-medium">{label}</span>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
