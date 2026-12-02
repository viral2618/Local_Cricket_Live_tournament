'use client';
import { useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

interface Clip { ytVideoId: string; ytSeconds: number; type: string; label: string; batter: string; }
interface Match {
  id: string; title: string; venue: string; status: string; match_date: string;
  team_logo_home?: string; team_logo_away?: string;
  reel_clips?: Clip[];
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

const TYPE_CFG: Record<string, { bg: string; text: string; border: string; label: string }> = {
  '6': { bg: 'bg-[var(--gc-green-tint)]', text: 'text-[var(--gc-green-ink)]', border: 'border-[var(--gc-green)]/30', label: 'SIX' },
  '4': { bg: 'bg-[var(--gc-slate-tint)]', text: 'text-[var(--gc-slate-ink)]', border: 'border-[var(--gc-slate)]/30', label: 'FOUR' },
  'W': { bg: 'bg-[var(--gc-live-tint)]', text: 'text-[var(--gc-live-ink)]', border: 'border-[var(--gc-live)]/30', label: 'OUT' },
};

function ReelButton({ match }: { match: Match }) {
  const [state, setState] = useState<'idle'|'loading'|'done'|'error'>('idle');
  const clips = match.reel_clips?.filter(c => c.ytVideoId) || [];
  if (!clips.length) return null;

  async function compile(e: React.MouseEvent) {
  e.stopPropagation();
  if (state !== 'idle') return;
  setState('loading');
  try {
  const res = await fetch(`${API}/api/reel/compile`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ clips, matchTitle: match.title, clipDuration: 10 }),
  });
  if (!res.ok) throw new Error();
  const { url } = await res.json();
  window.open(url, '_blank');
  setState('done');
  setTimeout(() => setState('idle'), 3000);
  } catch {
  setState('error');
  setTimeout(() => setState('idle'), 2000);
  }
  }

  const cfg = state === 'done' ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)]'
  : state === 'error' ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/25 text-[var(--gc-maroon-ink)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:bg-[var(--gc-plum-tint)] hover:border-[var(--gc-plum)]/30 hover:text-[var(--gc-plum-ink)]';

  return (
  <button onClick={compile} disabled={state === 'loading'}
  className={`flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-xl border transition-all ${cfg} disabled:opacity-50`}>
  {state === 'loading'
  ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
  : state === 'done'
  ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  : <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
  }
  {state === 'loading' ? 'Compiling...' : state === 'done' ? 'Done!' : state === 'error' ? 'Retry' : 'Reel'}
  </button>
  );
}

function CompletedCard({ match, index, onNavigate }: { match: Match; index: number; onNavigate: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const teams = parseTeams(match.title);
  const clips = match.reel_clips?.filter(c => c.ytVideoId) || [];

  // Navigate to summary page (not highlights) — summary has the frozen final scorecard
  function handleCardClick() { onNavigate(match.id); }

  return (
  <div
  className="group relative overflow-hidden rounded-2xl border border-[var(--gc-border)] hover:border-[var(--gc-border-strong)] transition-all duration-300 opacity-0 animate-float-up"
  style={{ animationDelay: `${index * 60}ms`, animationFillMode: 'forwards', background: 'linear-gradient(135deg, var(--gc-surface) 0%, var(--gc-sunken) 100%)' }}
  >
  {/* Left accent — green for completed */}
  <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--gc-green)] rounded-l-2xl" />

  {/* Clickable header */}
  <div
  onClick={() => handleCardClick()}
  className="cursor-pointer pl-4 pr-4 pt-4 pb-3 flex items-center gap-3 hover:bg-[var(--gc-glass-field)] transition-colors"
  >
  {/* Team logos stacked */}
  <div className="relative w-10 h-10 flex-shrink-0">
  <div className="absolute top-0 left-0 w-7 h-7 rounded-lg bg-[var(--gc-slate-tint)] border border-[var(--gc-slate)]/20 flex items-center justify-center overflow-hidden">
  {match.team_logo_home
  ? <img src={match.team_logo_home} alt="" className="w-full h-full object-contain p-0.5" />
  : <span className="text-[var(--gc-slate-ink)] font-black text-[8px]">{teams ? <TeamAbbr name={teams.t1} /> : '?'}</span>
  }
  </div>
  <div className="absolute bottom-0 right-0 w-7 h-7 rounded-lg bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 flex items-center justify-center overflow-hidden">
  {match.team_logo_away
  ? <img src={match.team_logo_away} alt="" className="w-full h-full object-contain p-0.5" />
  : <span className="text-[var(--gc-ochre-ink)] font-black text-[8px]">{teams ? <TeamAbbr name={teams.t2} /> : '?'}</span>
  }
  </div>
  </div>

  {/* Title + venue */}
  <div className="flex-1 min-w-0">
  {teams ? (
  <div className="flex items-center gap-1.5">
  <span className="text-[var(--gc-text)] font-bold text-sm truncate">{teams.t1}</span>
  <span className="text-[var(--gc-text-3)] text-xs">vs</span>
  <span className="text-[var(--gc-text)] font-bold text-sm truncate">{teams.t2}</span>
  </div>
  ) : (
  <p className="text-[var(--gc-text)] font-semibold text-sm truncate">{match.title}</p>
  )}
  <div className="flex items-center gap-1.5 mt-0.5">
  <span className="text-[10px] font-bold text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 px-1.5 py-0.5 rounded-full">DONE</span>
  <span className="text-[var(--gc-text-3)] text-[10px] truncate">{match.venue}</span>
  </div>
  </div>

  {/* Right — clips count + reel btn */}
  <div className="flex items-center gap-2 flex-shrink-0">
  {clips.length > 0 && (
  <span className="text-[10px] font-bold text-[var(--gc-text-3)] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2 py-0.5 rounded-full">
  {clips.length} clips
  </span>
  )}
  <ReelButton match={match} />
  <button
  onClick={(e) => { e.stopPropagation(); setExpanded(v => !v); }}
  className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] flex items-center justify-center transition-all"
  >
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="2"
  className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}>
  <path d="m6 9 6 6 6-6" />
  </svg>
  </button>
  </div>
  </div>

  {/* Expandable clips section */}
  {expanded && clips.length > 0 && (
  <div className="px-4 pb-4 border-t border-[var(--gc-border)] pt-3">
  <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider mb-2.5">Highlights</p>
  <div className="flex gap-2.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
  {clips.map((clip, i) => {
  const cfg = TYPE_CFG[clip.type] ?? TYPE_CFG['4'];
  return (
  <a
  key={i}
  href={`https://www.youtube.com/watch?v=${clip.ytVideoId}&t=${clip.ytSeconds}`}
  target="_blank" rel="noreferrer"
  className="flex-shrink-0 flex flex-col gap-1.5 group/clip"
  onClick={e => e.stopPropagation()}
  >
  {/* Thumbnail */}
  <div className="relative w-28 h-16 rounded-xl overflow-hidden border border-[var(--gc-border)] group-hover/clip:border-[var(--gc-border-strong)] transition-all">
  <img
  src={`https://img.youtube.com/vi/${clip.ytVideoId}/hqdefault.jpg`}
  alt={clip.label} className="w-full h-full object-cover"
  loading="lazy"
  onError={(e)=>{ const img=e.currentTarget; if(!img.dataset.fallback){ img.dataset.fallback='1'; img.src=`https://img.youtube.com/vi/${clip.ytVideoId}/mqdefault.jpg`; } }}
  />
  {/* Play overlay */}
  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover/clip:opacity-100 transition-opacity">
  <div className="w-8 h-8 rounded-full bg-[var(--gc-glass-pill)] flex items-center justify-center">
  <svg width="12" height="12" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
  </div>
  </div>
  {/* Type badge */}
  <div className={`absolute top-1.5 left-1.5 text-[9px] font-black px-1.5 py-0.5 rounded-md border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
  {cfg.label}
  </div>
  </div>
  <span className="text-[10px] text-[var(--gc-text-3)] truncate w-28 text-center group-hover/clip:text-[var(--gc-text-2)] transition-colors">
  {clip.batter || clip.label}
  </span>
  </a>
  );
  })}
  </div>
  </div>
  )}

  {/* Empty clips expanded */}
  {expanded && clips.length === 0 && (
  <div className="px-4 pb-4 pt-3 border-t border-[var(--gc-border)]">
  <p className="text-[var(--gc-text-3)] text-xs text-center py-3">No highlight clips in this match yet</p>
  </div>
  )}
  </div>
  );
}

export default function CompletedMatchesSection({ matches, onNavigate }: { matches: Match[]; onNavigate: (id: string) => void }) {
  if (matches.length === 0) return null;

  return (
  <section id="completed-matches" className="flex flex-col gap-4">
  {/* Header */}
  <div className="flex items-center justify-between">
  <div className="flex items-center gap-3">
  <div className="w-8 h-8 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] flex items-center justify-center">
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2.5">
  <polyline points="20 6 9 17 4 12"/>
  </svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-bold text-base leading-none">Completed</h2>
  <p className="text-[var(--gc-text-3)] text-[11px] mt-0.5">Pichle {matches.length} match{matches.length > 1 ? 'es' : ''}</p>
  </div>
  </div>
  <span className="text-[10px] font-bold text-[var(--gc-text-3)] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2.5 py-1 rounded-full">
  {matches.length} Played
  </span>
  </div>

  {/* Cards */}
  <div className="flex flex-col gap-2.5">
  {matches.map((match, i) => (
  <CompletedCard key={`completed-${match.id}`} match={match} index={i} onNavigate={onNavigate} />
  ))}
  </div>
  </section>
  );
}
