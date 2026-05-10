'use client';
import { useState, useEffect } from 'react';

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
  navigating: string | null;
  onWatch: (id: string) => void;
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

// Countdown hook
function useCountdown(targetDate: string) {
  const calc = () => {
    const diff = new Date(targetDate).getTime() - Date.now();
    if (diff <= 0) return { d: 0, h: 0, m: 0, s: 0, over: true };
    return {
      d: Math.floor(diff / 86400000),
      h: Math.floor((diff % 86400000) / 3600000),
      m: Math.floor((diff % 3600000) / 60000),
      s: Math.floor((diff % 60000) / 1000),
      over: false,
    };
  };
  const [time, setTime] = useState(calc);
  useEffect(() => {
    const t = setInterval(() => setTime(calc()), 1000);
    return () => clearInterval(t);
  }, [targetDate]);
  return time;
}

function CountdownBox({ val, label }: { val: number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className="bg-white/[0.06] border border-white/[0.08] rounded-lg w-9 h-9 flex items-center justify-center">
        <span className="text-white font-black text-sm tabular-nums leading-none">
          {String(val).padStart(2, '0')}
        </span>
      </div>
      <span className="text-zinc-700 text-[9px] uppercase tracking-wider">{label}</span>
    </div>
  );
}

function UpcomingCard({ match, index, navigating, onWatch }: {
  match: Match;
  index: number;
  navigating: boolean;
  onWatch: () => void;
}) {
  const teams = parseTeams(match.title);
  const countdown = useCountdown(match.match_date);
  const [reminded, setReminded] = useState(false);

  const dateStr = match.match_date
    ? new Date(match.match_date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'TBD';

  return (
    <div
      className="group relative overflow-hidden rounded-2xl border border-white/[0.06] hover:border-yellow-500/20 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-yellow-500/5 opacity-0 animate-float-up"
      style={{ animationDelay: `${index * 70}ms`, animationFillMode: 'forwards', background: 'linear-gradient(135deg, #0f1117 0%, #0b0e18 100%)' }}
    >
      {/* Left yellow accent bar */}
      <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-gradient-to-b from-yellow-400 via-yellow-500/60 to-transparent rounded-l-2xl" />

      {/* Hover glow */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 rounded-2xl"
        style={{ background: 'radial-gradient(ellipse at left, rgba(234,179,8,0.04) 0%, transparent 70%)' }} />

      {navigating && (
        <div className="absolute inset-0 z-20 bg-black/70 backdrop-blur-sm flex items-center justify-center rounded-2xl">
          <div className="w-7 h-7 border-2 border-white/20 border-t-white rounded-full animate-spin" />
        </div>
      )}

      <div className="pl-4 pr-4 py-4 flex flex-col gap-3">

        {/* Top row — index badge + date */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 px-2 py-0.5 rounded-full tracking-wider">
              #{index + 1} UPCOMING
            </span>
          </div>
          <div className="flex items-center gap-1 text-zinc-600 text-[10px]">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>{dateStr}</span>
          </div>
        </div>

        {/* Teams row */}
        {teams ? (
          <div className="flex items-center gap-3">
            {/* Team 1 */}
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/15 to-blue-900/10 border border-blue-500/15 flex items-center justify-center overflow-hidden flex-shrink-0">
                {match.team_logo_home
                  ? <img src={match.team_logo_home} alt={teams.t1} className="w-full h-full object-contain p-1" />
                  : <span className="text-blue-300 font-black text-xs"><TeamAbbr name={teams.t1} /></span>
                }
              </div>
              <span className="text-white font-bold text-sm truncate">{teams.t1}</span>
            </div>

            {/* VS */}
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-white/[0.04] border border-white/[0.07] flex items-center justify-center">
              <span className="text-zinc-500 text-[10px] font-black">VS</span>
            </div>

            {/* Team 2 */}
            <div className="flex items-center gap-2.5 flex-1 min-w-0 justify-end">
              <span className="text-white font-bold text-sm truncate text-right">{teams.t2}</span>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500/15 to-orange-900/10 border border-orange-500/15 flex items-center justify-center overflow-hidden flex-shrink-0">
                {match.team_logo_away
                  ? <img src={match.team_logo_away} alt={teams.t2} className="w-full h-full object-contain p-1" />
                  : <span className="text-orange-300 font-black text-xs"><TeamAbbr name={teams.t2} /></span>
                }
              </div>
            </div>
          </div>
        ) : (
          <p className="text-white font-bold text-sm">{match.title}</p>
        )}

        {/* Venue */}
        <div className="flex items-center gap-1.5 text-zinc-600 text-[11px]">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
          </svg>
          <span className="truncate">{match.venue || 'Venue TBD'}</span>
        </div>

        {/* Bottom row — countdown + reminder */}
        <div className="flex items-end justify-between pt-1 border-t border-white/[0.04]">

          {/* Countdown */}
          {!countdown.over ? (
            <div className="flex flex-col gap-1">
              <span className="text-zinc-700 text-[9px] uppercase tracking-wider">Starts in</span>
              <div className="flex items-center gap-1.5">
                {countdown.d > 0 && <CountdownBox val={countdown.d} label="d" />}
                <CountdownBox val={countdown.h} label="h" />
                <span className="text-zinc-700 font-black text-sm mb-3">:</span>
                <CountdownBox val={countdown.m} label="m" />
                <span className="text-zinc-700 font-black text-sm mb-3">:</span>
                <CountdownBox val={countdown.s} label="s" />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-yellow-400 text-xs font-semibold">
              <span className="w-1.5 h-1.5 bg-yellow-400 rounded-full animate-pulse" />
              Starting soon...
            </div>
          )}

          {/* Buttons */}
          <div className="flex items-center gap-2">
            {/* Reminder */}
            <button
              onClick={(e) => { e.stopPropagation(); setReminded(!reminded); }}
              className={`flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-xl border transition-all duration-200 ${
                reminded
                  ? 'bg-yellow-500/15 border-yellow-500/30 text-yellow-400'
                  : 'bg-white/[0.04] border-white/[0.08] text-zinc-500 hover:border-yellow-500/20 hover:text-yellow-400'
              }`}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill={reminded ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {reminded ? 'Reminded!' : 'Remind Me'}
            </button>

            {/* Watch page */}
            <button
              onClick={onWatch}
              className="flex items-center gap-1 text-[11px] font-bold px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.07] text-zinc-400 hover:bg-yellow-500/10 hover:border-yellow-500/20 hover:text-yellow-400 transition-all duration-200 group/btn"
            >
              View
              <svg className="group-hover/btn:translate-x-0.5 transition-transform" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function UpcomingMatchesSection({ matches, navigating, onWatch }: Props) {
  if (matches.length === 0) return null;

  return (
    <section id="upcoming-matches" className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-yellow-500/10 border border-yellow-500/15 flex items-center justify-center">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div>
            <h2 className="text-white font-bold text-base leading-none">Upcoming Matches</h2>
            <p className="text-zinc-600 text-[11px] mt-0.5">Jaldi aane wale {matches.length} match{matches.length > 1 ? 'es' : ''}</p>
          </div>
        </div>
        <span className="text-[10px] font-bold text-yellow-400 bg-yellow-500/10 border border-yellow-500/20 px-2.5 py-1 rounded-full">
          {matches.length} Scheduled
        </span>
      </div>

      {/* Cards */}
      <div className="flex flex-col gap-3">
        {matches.map((match, i) => (
          <UpcomingCard
            key={`upcoming-${match.id}`}
            match={match}
            index={i}
            navigating={navigating === match.id}
            onWatch={() => onWatch(match.id)}
          />
        ))}
      </div>
    </section>
  );
}
