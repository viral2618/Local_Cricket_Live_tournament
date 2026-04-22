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
  id: string; type: '4' | '6' | 'W'; label: string;
  ytVideoId: string; ytSeconds: number; batter: string; created_at: string;
}
interface MatchSummary {
  matchId: string; matchTitle: string; score: MatchScore;
  highlights: Highlight[]; createdAt: string;
}

// ── Navbar ───────────────────────────────────────────────────
export function SummaryNavbar({ matchId }: { matchId: string }) {
  const router = useRouter();
  return (
    <nav className="flex items-center justify-between px-4 md:px-5 h-14 border-b border-white/[0.06] bg-[#08080f]/95 backdrop-blur-xl sticky top-0 z-30 flex-shrink-0">
      <button onClick={() => router.back()}
        className="flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group">
        <div className="w-8 h-8 rounded-lg bg-white/[0.04] group-hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center transition-all">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
        </div>
        <span className="text-sm font-medium hidden sm:block">Back</span>
      </button>

      <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2">
        <div className="w-8 h-8 rounded-xl bg-green-500/10 border border-green-500/15 flex items-center justify-center flex-shrink-0">
          <CricketLogo size={28} />
        </div>
        <span className="text-white font-bold text-sm hidden sm:block">Match Summary</span>
      </div>

      <button
        onClick={() => router.push(`/match/${matchId}/highlights`)}
        className="flex items-center gap-1.5 bg-white/[0.04] hover:bg-yellow-500/10 border border-white/[0.06] hover:border-yellow-500/20 px-2.5 py-1.5 rounded-full transition-all group/hl"
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
        <span className="text-zinc-400 text-xs font-semibold group-hover/hl:text-yellow-400 transition-colors hidden sm:block">Highlights</span>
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
    idle:    { bg: 'bg-white/[0.05] border-white/[0.08]',       icon: '#71717a', label: 'Download' },
    loading: { bg: 'bg-white/[0.05] border-white/[0.08]',       icon: '#71717a', label: 'Wait...'  },
    done:    { bg: 'bg-green-500/15 border-green-500/25',        icon: '#22c55e', label: 'Done!'    },
    error:   { bg: 'bg-red-500/10 border-red-500/20',            icon: '#f87171', label: 'Error'    },
  }[status];

  return (
    <button onClick={go} disabled={status === 'loading'}
      className={`flex-shrink-0 flex flex-col items-center justify-center gap-1 px-4 py-3.5 rounded-2xl border transition-all disabled:opacity-60 min-w-[68px] ${cfg.bg}`}>
      {status === 'loading'
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={cfg.icon} strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
        : status === 'done'
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={cfg.icon} strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
        : status === 'error'
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={cfg.icon} strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={cfg.icon} strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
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
            <span className="text-zinc-600 text-[10px] uppercase tracking-widest">Matches in stream ({summaryList.length})</span>
            <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {summaryList.map((s, i) => (
                <button key={s.createdAt}
                  onClick={() => onSelectSummary(s, i)}
                  className={`flex-shrink-0 flex flex-col items-start gap-0.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                    selectedIdx === i
                      ? 'bg-green-500/10 border-green-500/25 text-white'
                      : 'bg-white/[0.02] border-white/[0.06] text-zinc-500 hover:text-white'
                  }`}>
                  <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: selectedIdx === i ? '#22c55e' : '#52525b' }}>Match {i + 1}</span>
                  <span className="text-xs font-semibold truncate max-w-[120px]">{s.matchTitle}</span>
                  <span className="text-[10px] text-zinc-700">{s.score.runs}/{s.score.wickets} · {s.highlights.length} clips</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hero score card */}
        <div className="relative overflow-hidden rounded-3xl border border-white/[0.07] opacity-0 animate-float-up" style={{ animationFillMode: 'forwards', background: 'linear-gradient(135deg, #0d1f12 0%, #0a0a14 50%, #0d1220 100%)' }}>
          {/* Grid */}
          <div className="absolute inset-0 opacity-[0.025]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0,#fff 1px,transparent 1px,transparent 40px),repeating-linear-gradient(90deg,#fff 0,#fff 1px,transparent 1px,transparent 40px)' }} />
          {/* Glow */}
          <div className="absolute top-0 right-0 w-56 h-56 rounded-full opacity-[0.08] blur-3xl" style={{ background: 'radial-gradient(circle, #22c55e 0%, transparent 70%)' }} />
          {/* Top accent */}
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-green-500/40 to-transparent" />

          <div className="relative p-5 sm:p-6 flex flex-col gap-5">
            {/* Badge + title */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/20 tracking-widest">
                  {summary.score.matchType}
                </span>
                <span className="text-zinc-700 text-xs">·</span>
                <span className="text-zinc-500 text-xs">Inning {summary.score.inning}</span>
              </div>
              <h1 className="text-white font-black text-2xl sm:text-3xl leading-tight tracking-tight">{summary.matchTitle}</h1>
            </div>

            {/* Score */}
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-zinc-400 text-sm font-medium">{summary.score.battingTeam}</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-white font-black leading-none" style={{ fontSize: 'clamp(36px, 9vw, 56px)' }}>
                    {summary.score.runs}
                  </span>
                  <span className="text-zinc-500 font-bold text-2xl sm:text-3xl">/{summary.score.wickets}</span>
                </div>
                <span className="text-zinc-600 text-sm">({summary.score.overs}/{summary.score.totalOvers} ov)</span>
                {summary.score.target && (
                  <span className={`text-sm font-bold mt-0.5 ${won ? 'text-green-400' : 'text-yellow-400'}`}>
                    {won ? `Won by ${10 - summary.score.wickets} wickets 🏆` : `Target was ${summary.score.target}`}
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-2 pb-1">
                <span className="text-zinc-600 text-xs">vs</span>
                <span className="text-zinc-200 font-bold text-xl">{summary.score.bowlingTeam}</span>
                <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] px-3 py-1 rounded-full">
                  <span className="text-zinc-500 text-[10px]">CRR</span>
                  <span className="text-green-400 font-black text-xs tabular-nums">{summary.score.crr}</span>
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
              style={{ background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)', boxShadow: '0 4px 24px rgba(34,197,94,0.18)' }}>
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)' }} />
              <div className="relative flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 2 }}><polygon points="5 3 19 12 5 21 5 3"/></svg>
                </div>
                <div>
                  <p className="text-white font-bold text-sm leading-tight">Watch Highlight Reel</p>
                  <p className="text-green-300 text-xs">{reelClips.length} clips · auto-play</p>
                </div>
              </div>
              <svg className="relative text-green-300" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
            </button>
            <DownloadReelBtn clips={reelClips} matchTitle={summary.matchTitle} />
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-2.5 opacity-0 animate-float-up" style={{ animationDelay: '120ms', animationFillMode: 'forwards' }}>
          {[
            { count: foursCount,   label: 'FOURS',   color: '#60a5fa', bg: 'rgba(96,165,250,0.08)',  border: 'rgba(96,165,250,0.15)'  },
            { count: sixesCount,   label: 'SIXES',   color: '#22c55e', bg: 'rgba(34,197,94,0.08)',   border: 'rgba(34,197,94,0.15)'   },
            { count: wicketsCount, label: 'WICKETS', color: '#f87171', bg: 'rgba(248,113,113,0.08)', border: 'rgba(248,113,113,0.15)' },
          ].map(({ count, label, color, bg, border }) => (
            <div key={label} className="rounded-2xl py-3.5 flex flex-col items-center gap-1" style={{ background: bg, border: `1px solid ${border}` }}>
              <span className="font-black text-3xl sm:text-4xl leading-none tabular-nums" style={{ color }}>{count}</span>
              <span className="text-[10px] font-bold tracking-widest" style={{ color, opacity: 0.7 }}>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
