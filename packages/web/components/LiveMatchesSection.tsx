'use client';
import { useState } from 'react';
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
  matches: Match[];
  scores: Record<string, MatchScore>;
  navigating: string | null;
  onWatch: (id: string) => void;
  onPrefetch: (id: string) => void;
}

function parseTeams(title: string) {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  if (m) return { t1: m[1].trim(), t2: m[2].trim() };
  const parts = title.split(/\s+vs\.?\s+/i);
  if (parts.length >= 2) return { t1: parts[0].trim(), t2: parts[1].trim() };
  return null;
}

function TeamAbbr({ name }: { name: string }) {
  return <span>{name.split(/\s+/).map((w: string) => w[0]).join('').toUpperCase().slice(0, 3)}</span>;
}

const BALL_COLORS: Record<string, string> = {
  '0': 'bg-zinc-800 text-zinc-500',
  '1': 'bg-zinc-700 text-zinc-200',
  '2': 'bg-zinc-700 text-zinc-200',
  '3': 'bg-blue-500/30 text-blue-300',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'WD': 'bg-yellow-500 text-black',
  'NB': 'bg-orange-500 text-white',
};

function LiveCard({ match, score, navigating, onWatch, onPrefetch, index }: {
  match: Match;
  score: MatchScore | null;
  navigating: boolean;
  onWatch: () => void;
  onPrefetch: () => void;
  index: number;
}) {
  const teams = parseTeams(match.title);
  const lastBalls = score?.lastBalls?.slice(-6) ?? [];
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});
  const markBroken = (url: string) => setBrokenLogos((prev) => ({ ...prev, [url]: true }));

  return (
    <div
      onClick={onWatch}
      onMouseEnter={onPrefetch}
      className="cursor-pointer group relative overflow-hidden rounded-3xl border border-white/[0.07] hover:border-red-500/25 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-red-500/10 opacity-0 animate-float-up"
      style={{ animationDelay: `${index * 80}ms`, animationFillMode: 'forwards' }}
    >
      {/* Navigating overlay */}
      {navigating && (
        <div className="absolute inset-0 z-20 bg-black/70 backdrop-blur-sm flex items-center justify-center rounded-3xl">
          <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin" />
        </div>
      )}

      {/* Card bg */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(145deg, #111827 0%, #0c1220 50%, #0a0f1c 100%)' }} />

      {/* Hover glow */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500"
        style={{ background: 'radial-gradient(ellipse at top, rgba(239,68,68,0.06) 0%, transparent 70%)' }} />

      {/* Top red accent line */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-red-500 via-red-400 to-transparent" />

      {/* Subtle corner glow */}
      <div className="absolute top-0 right-0 w-32 h-32 rounded-full opacity-10 blur-2xl"
        style={{ background: 'radial-gradient(circle, #ef4444 0%, transparent 70%)' }} />

      <div className="relative p-5 flex flex-col gap-4">

        {/* Row 1 — LIVE badge + venue */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 bg-red-500/15 border border-red-500/25 rounded-full px-2.5 py-1">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
            <span className="text-red-400 text-[10px] font-black tracking-widest">LIVE</span>
          </div>
          <div className="flex items-center gap-1 text-zinc-600 text-[10px]">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
            </svg>
            <span className="truncate max-w-[130px]">{match.venue || 'TBD'}</span>
          </div>
        </div>

        {/* Row 2 — Teams */}
        {teams ? (
          <div className="flex items-center gap-3">
            {/* Team 1 */}
            <div className="flex flex-col items-center gap-1.5 flex-1">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500/20 to-indigo-900/20 border border-blue-500/20 flex items-center justify-center overflow-hidden shadow-lg shadow-blue-900/20 group-hover:border-blue-400/30 transition-all duration-300">
                {match.team_logo_home && !brokenLogos[match.team_logo_home]
                  ? <img src={match.team_logo_home} alt={teams.t1} className="w-full h-full object-contain p-1.5" onError={() => markBroken(match.team_logo_home!)} />
                  : <span className="text-blue-300 font-black text-base"><TeamAbbr name={teams.t1} /></span>
                }
              </div>
              <span className="text-white font-bold text-xs text-center leading-tight">{teams.t1}</span>
              {score && (
                <span className="text-white font-black text-sm tabular-nums">{score.runs}/{score.wickets}</span>
              )}
            </div>

            {/* VS + overs */}
            <div className="flex flex-col items-center gap-1">
              <div className="w-9 h-9 rounded-full bg-white/[0.04] border border-white/[0.07] flex items-center justify-center">
                <span className="text-zinc-500 text-[10px] font-black">VS</span>
              </div>
              {score && (
                <span className="text-zinc-600 text-[10px] font-medium tabular-nums">{score.overs} ov</span>
              )}
            </div>

            {/* Team 2 */}
            <div className="flex flex-col items-center gap-1.5 flex-1">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-500/20 to-red-900/20 border border-orange-500/20 flex items-center justify-center overflow-hidden shadow-lg shadow-orange-900/20 group-hover:border-orange-400/30 transition-all duration-300">
                {match.team_logo_away && !brokenLogos[match.team_logo_away]
                  ? <img src={match.team_logo_away} alt={teams.t2} className="w-full h-full object-contain p-1.5" onError={() => markBroken(match.team_logo_away!)} />
                  : <span className="text-orange-300 font-black text-base"><TeamAbbr name={teams.t2} /></span>
                }
              </div>
              <span className="text-white font-bold text-xs text-center leading-tight">{teams.t2}</span>
              {score?.target && (
                <span className="text-yellow-400 text-[10px] font-bold">T: {score.target}</span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-white font-bold text-base text-center">{match.title}</p>
        )}

        {/* Row 3 — CRR + last balls */}
        {score && (
          <div className="flex flex-col gap-2 bg-white/[0.03] border border-white/[0.05] rounded-2xl px-3 py-2.5">
            {/* CRR row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex flex-col">
                  <span className="text-zinc-600 text-[9px] uppercase tracking-wider">CRR</span>
                  <span className="text-green-400 text-sm font-black tabular-nums">{score.crr.toFixed(2)}</span>
                </div>
                {score.rrr > 0 && (
                  <div className="flex flex-col">
                    <span className="text-zinc-600 text-[9px] uppercase tracking-wider">RRR</span>
                    <span className="text-orange-400 text-sm font-black tabular-nums">{score.rrr.toFixed(2)}</span>
                  </div>
                )}
              </div>
              {score.batter1Name && (
                <div className="flex flex-col items-end">
                  <span className="text-zinc-300 text-xs font-semibold">{score.batter1Name}</span>
                  <span className="text-white text-xs font-black tabular-nums">
                    {score.batter1Runs}
                    <span className="text-zinc-600 font-normal">({score.batter1Balls})</span>
                  </span>
                </div>
              )}
            </div>

            {/* Last balls */}
            {lastBalls.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-700 text-[9px] uppercase tracking-wider mr-0.5">Over</span>
                {lastBalls.map((b, i) => (
                  <span
                    key={i}
                    className={`w-6 h-6 rounded-full text-[10px] font-black flex items-center justify-center flex-shrink-0 ${BALL_COLORS[b] ?? 'bg-zinc-700 text-white'}`}
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Row 4 — Watch button */}
        <div className="flex items-center justify-between pt-0.5 border-t border-white/[0.04]">
          <span className="text-zinc-700 text-[11px]">Tap to watch live</span>
          <div className="flex items-center gap-1.5 bg-green-500/10 group-hover:bg-green-500/20 border border-green-500/20 group-hover:border-green-500/35 text-green-400 text-xs font-bold px-3 py-1.5 rounded-xl transition-all duration-200">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
            Watch Now
            <svg className="group-hover:translate-x-0.5 transition-transform" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LiveMatchesSection({ matches, scores, navigating, onWatch, onPrefetch }: Props) {
  if (matches.length === 0) return null;

  return (
    <section id="live-matches" className="flex flex-col gap-4">

      {/* Section header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* Animated live icon */}
          <div className="relative w-8 h-8 flex items-center justify-center">
            <div className="absolute inset-0 rounded-xl bg-red-500/20 animate-ping" style={{ animationDuration: '2s' }} />
            <div className="relative w-8 h-8 rounded-xl bg-red-500/15 border border-red-500/25 flex items-center justify-center">
              <span className="w-2.5 h-2.5 bg-red-500 rounded-full" />
            </div>
          </div>
          <div>
            <h2 className="text-white font-bold text-base leading-none">Live Now</h2>
            <p className="text-zinc-600 text-[11px] mt-0.5">
              {matches.length} match{matches.length > 1 ? 'es' : ''} chal raha hai
            </p>
          </div>
        </div>

        {/* Live pill */}
        <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 rounded-full px-3 py-1">
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
          </span>
          <span className="text-red-400 text-[10px] font-black tracking-widest">
            {matches.length} LIVE
          </span>
        </div>
      </div>

      {/* Cards grid */}
      <div className={`grid gap-4 ${matches.length === 1 ? 'grid-cols-1 max-w-sm' : 'grid-cols-1 sm:grid-cols-2'}`}>
        {matches.map((match, i) => (
          <LiveCard
            key={`live-${match.id}`}
            match={match}
            score={scores[match.id] ?? null}
            navigating={navigating === match.id}
            onWatch={() => onWatch(match.id)}
            onPrefetch={() => onPrefetch(match.id)}
            index={i}
          />
        ))}
      </div>
    </section>
  );
}
