'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import CricketLogo from '@/components/CricketLogo';
import HighlightReel from '@/components/HighlightReel';

interface MatchScore {
  battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; overs: number; totalOvers: number;
  matchType: string; inning: number; target: number | null; crr: number;
}
interface Highlight {
  id: string; type: '4' | '6' | 'W' | 'NB' | 'WD'; label: string;
  ytVideoId: string; ytSeconds: number; batter: string; clipUrl?: string; created_at: string;
}
interface MatchSummary {
  matchId: string; matchTitle: string; score: MatchScore;
  highlights: Highlight[]; createdAt: string;
}

// ── Navbar ───────────────────────────────────────────────────
export function SummaryNavbar({ matchId }: { matchId: string }) {
  const router = useRouter();
  return (
  <nav className="gc-glass flex items-center justify-between px-4 md:px-5 h-14 border-b border-[var(--gc-glass-line)] sticky top-0 z-30 flex-shrink-0">
  <button onClick={() => router.back()}
  className="flex items-center gap-2 text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors group">
  <div className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] group-hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all">
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
  </div>
  <span className="text-sm font-medium hidden sm:block">Back</span>
  </button>

  <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2">
  <div className="w-8 h-8 rounded-xl bg-[var(--gc-green-tint)] border border-[var(--gc-border)] flex items-center justify-center flex-shrink-0">
  <CricketLogo size={28} />
  </div>
  <span
  className="text-[var(--gc-text)] text-[17px] leading-none hidden sm:block"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
  >
  Match Summary
  </span>
  </div>

  <button
  onClick={() => router.push(`/match/${matchId}/highlights`)}
  className="flex items-center gap-1.5 bg-[var(--gc-glass-pill)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] hover:border-[var(--gc-ochre)] px-2.5 py-1.5 rounded-full transition-all group/hl"
  >
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-ochre-ink)]">
  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
  <span className="text-[var(--gc-text-2)] text-xs font-semibold group-hover/hl:text-[var(--gc-text)] transition-colors hidden sm:block">Highlights</span>
  </button>
  </nav>
  );
}

// ── Download Reel Button ─────────────────────────────────────
function DownloadReelBtn({ clips, matchTitle }: { clips: { ytVideoId: string; ytSeconds: number; label: string; type: string }[]; matchTitle: string }) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  async function go() {
  if (status === 'loading') return;
  setStatus('loading');
  try {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  const res = await fetch(`${API}/api/reel/compile`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ clips, matchTitle, clipDuration: 10 }),
  });
  if (!res.ok) throw new Error('Failed');
  const { url } = await res.json();
  window.open(url, '_blank');
  setStatus('done');
  setTimeout(() => setStatus('idle'), 3000);
  } catch {
  setStatus('error');
  setTimeout(() => setStatus('idle'), 3000);
  }
  }

  const cfg = {
  idle:  { bg: 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)]',  icon: 'var(--gc-text-3)',    label: 'Download' },
  loading: { bg: 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)]',  icon: 'var(--gc-text-3)',    label: 'Wait...'  },
  done:  { bg: 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]',  icon: 'var(--gc-green-ink)', label: 'Done!'  },
  error:  { bg: 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]',    icon: 'var(--gc-live-ink)',  label: 'Error'  },
  }[status];

  return (
  <button onClick={go} disabled={status === 'loading'}
  className={`flex-shrink-0 flex flex-col items-center justify-center gap-1 px-4 py-3.5 rounded-2xl border transition-all disabled:opacity-60 min-w-[68px] ${cfg.bg}`}>
  {status === 'loading'
  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ stroke: cfg.icon }} strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
  : status === 'done'
  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ stroke: cfg.icon }} strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  : status === 'error'
  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ stroke: cfg.icon }} strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
  : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ stroke: cfg.icon }} strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
  }
  <span className="text-[10px] font-semibold" style={{ color: cfg.icon }}>{cfg.label}</span>
  </button>
  );
}

// ── Hero Card ────────────────────────────────────────────────
interface HeroProps {
  summary: MatchSummary;
  summaryList: MatchSummary[];
  selectedIdx: number;
  onSelectSummary: (s: MatchSummary, i: number) => void;
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
}

export function SummaryHeroCard({ summary, summaryList, selectedIdx, onSelectSummary, foursCount, sixesCount, wicketsCount }: HeroProps) {
  const [reelOpen, setReelOpen] = useState(false);
  const reelClips = summary.highlights.filter(h => h.ytVideoId);
  const won = summary.score.target !== null && summary.score.runs >= summary.score.target;

  return (
  <>
  {reelOpen && (
  <HighlightReel highlights={summary.highlights} matchTitle={summary.matchTitle} onClose={() => setReelOpen(false)} />
  )}

  <div className="flex flex-col gap-4">

  {/* Match selector */}
  {summaryList.length > 1 && (
  <div className="flex flex-col gap-2">
  <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Matches in stream ({summaryList.length})</span>
  <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
  {summaryList.map((s, i) => (
  <button key={s.createdAt}
  onClick={() => onSelectSummary(s, i)}
  className={`flex-shrink-0 flex flex-col items-start gap-0.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
  selectedIdx === i
  ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-text)]'
  : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
  }`}>
  <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: selectedIdx === i ? 'var(--gc-green-ink)' : 'var(--gc-text-3)' }}>Match {i + 1}</span>
  <span className="text-xs font-semibold truncate max-w-[120px]">{s.matchTitle}</span>
  <span className="text-[10px] text-[var(--gc-text-3)]">{s.score.runs}/{s.score.wickets} · {s.highlights.length} clips</span>
  </button>
  ))}
  </div>
  </div>
  )}

  {/* Hero score card */}
  <div
  className="relative overflow-hidden rounded-3xl border border-[var(--gc-border)] opacity-0 animate-float-up"
  style={{ animationFillMode: 'forwards', background: 'linear-gradient(135deg, var(--gc-raised) 0%, var(--gc-sunken) 50%, var(--gc-surface) 100%)' }}
  >
  {/* Grid */}
  <div className="absolute inset-0 opacity-[0.025]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 1px,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 1px,transparent 40px)' }} />
  {/* Glow */}
  <div className="absolute top-0 right-0 w-56 h-56 rounded-full opacity-[0.08] blur-3xl" style={{ background: 'radial-gradient(circle, var(--gc-green) 0%, transparent 70%)' }} />
  {/* Top accent */}
  <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[var(--gc-green)]/40 to-transparent" />

  <div className="relative p-5 sm:p-6 flex flex-col gap-5">
  {/* Badge + title */}
  <div className="flex flex-col gap-2">
  <div className="flex items-center gap-2">
  <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border border-[var(--gc-green)] tracking-widest">
  {summary.score.matchType}
  </span>
  <span className="text-[var(--gc-text-3)] text-xs">·</span>
  <span className="text-[var(--gc-text-3)] text-xs">Inning {summary.score.inning}</span>
  </div>
  <h1
  className="text-[var(--gc-text)] leading-[1.02]"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 'clamp(24px, 5vw, 34px)', letterSpacing: '.01em' }}
  >
  {summary.matchTitle}
  </h1>
  </div>

  {/* Score */}
  <div className="flex items-end justify-between gap-4">
  <div className="flex flex-col gap-1">
  <span className="text-[var(--gc-text-2)] text-sm font-medium">{summary.score.battingTeam}</span>
  <div className="flex items-baseline gap-1.5">
  <span
  className="text-[var(--gc-text)] leading-none tabular-nums"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 'clamp(36px, 9vw, 56px)', letterSpacing: '.01em' }}
  >
  {summary.score.runs}
  </span>
  <span
  className="text-[var(--gc-text-3)] text-2xl sm:text-3xl leading-none"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
  >
  /{summary.score.wickets}
  </span>
  </div>
  <span className="text-[var(--gc-text-3)] text-sm tabular-nums">({summary.score.overs}/{summary.score.totalOvers} ov)</span>
  {summary.score.target && (
  <span className={`text-sm font-bold mt-0.5 ${won ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-ochre-ink)]'}`}>
  {won ? `Won by ${10 - summary.score.wickets} wickets 🏆` : `Target was ${summary.score.target}`}
  </span>
  )}
  </div>
  <div className="flex flex-col items-end gap-2 pb-1">
  <span className="text-[var(--gc-text-3)] text-xs">vs</span>
  <span className="text-[var(--gc-text-2)] font-bold text-xl">{summary.score.bowlingTeam}</span>
  <div className="flex items-center gap-1.5 bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] px-3 py-1 rounded-full">
  <span className="text-[var(--gc-text-3)] text-[10px]">CRR</span>
  <span className="text-[var(--gc-green-ink)] font-black text-xs tabular-nums">{summary.score.crr}</span>
  </div>
  </div>
  </div>
  </div>
  </div>

  {/* Watch Reel + Download */}
  {reelClips.length > 0 && (
  <div className="flex gap-3 opacity-0 animate-float-up" style={{ animationDelay: '80ms', animationFillMode: 'forwards' }}>
  <button onClick={() => setReelOpen(true)}
  className="flex-1 relative overflow-hidden rounded-2xl flex items-center justify-between px-5 py-4 transition-all active:scale-[0.99] group"
  style={{ background: 'linear-gradient(135deg, var(--gc-green) 0%, color-mix(in oklab, var(--gc-green) 82%, black) 100%)', boxShadow: '0 4px 24px rgba(79,138,91,0.18)' }}>
  <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'linear-gradient(135deg, color-mix(in oklab, var(--gc-green) 92%, white) 0%, var(--gc-green) 100%)' }} />
  <div className="relative flex items-center gap-3">
  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0 text-[#fff8f2]">
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: 2 }}><polygon points="5 3 19 12 5 21 5 3"/></svg>
  </div>
  <div>
  <p className="text-[#fff8f2] font-bold text-sm leading-tight">Watch Highlight Reel</p>
  <p className="text-[#dfeadb] text-xs">{reelClips.length} clips · auto-play</p>
  </div>
  </div>
  <svg className="relative text-[#dfeadb]" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
  </button>
  <DownloadReelBtn clips={reelClips} matchTitle={summary.matchTitle} />
  </div>
  )}

  {/* Stats row — poster tint map */}
  <div className="grid grid-cols-3 gap-2.5 opacity-0 animate-float-up" style={{ animationDelay: '120ms', animationFillMode: 'forwards' }}>
  {[
  { count: foursCount,   label: 'FOURS',   ink: 'var(--gc-green-ink)',  tint: 'var(--gc-green-tint)'  },
  { count: sixesCount,   label: 'SIXES',   ink: 'var(--gc-ochre-ink)',  tint: 'var(--gc-ochre-tint)'  },
  { count: wicketsCount, label: 'WICKETS', ink: 'var(--gc-live-ink)',   tint: 'var(--gc-live-tint)'   },
  ].map(({ count, label, ink, tint }) => (
  <div key={label} className="rounded-2xl py-3.5 flex flex-col items-center gap-1 border border-[var(--gc-border)]" style={{ background: tint }}>
  <span
  className="text-3xl sm:text-4xl leading-none tabular-nums"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, color: ink }}
  >
  {count}
  </span>
  <span className="text-[10px] font-bold tracking-widest" style={{ color: ink, opacity: 0.7 }}>{label}</span>
  </div>
  ))}
  </div>
  </div>
  </>
  );
}
