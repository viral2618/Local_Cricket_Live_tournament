'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import HighlightsScoreboard from '@/components/HighlightsScoreboard';
import HighlightsFeed from '@/components/HighlightsFeed';
import HighlightReel from '@/components/HighlightReel';
import Watermark from '@/components/Watermark';

interface Match { id: string; title: string; venue: string; status: string; }
interface Highlight {
  id: string;
  type: '4' | '6' | 'W' | 'NB' | 'WD';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  clipUrl?: string;
  created_at: string;
}

export default function HighlightsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const score = useLiveScore(id);
  const [match, setMatch] = useState<Match | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [mounted, setMounted] = useState(false);
  const [showReel, setShowReel] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
  }, [id]);

  // REST fetch — initial load
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    fetch(`${API}/api/highlights/${id}`)
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) {
          setHighlights(prev => JSON.stringify(prev) !== JSON.stringify(data) ? data : prev);
        }
      }).catch(() => {});
  }, [id]);

  // Socket — live updates
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = appSocket(API);
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:get', { matchId: id });
    });
    socket.on('highlight:list', (list: Highlight[]) => setHighlights(list));
    return () => { socket.disconnect(); };
  }, [id]);

  const matchEnded =
    match?.status === 'completed' ||
    (!!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target || score.wickets >= 10 || score.overs >= score.totalOvers
    ));

  const fours   = highlights.filter(h => h.type === '4');
  const sixes   = highlights.filter(h => h.type === '6');
  const wickets = highlights.filter(h => h.type === 'W');
  const reelClips = highlights.filter(h => h.ytVideoId);

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">

      <div className="relative flex-1 flex flex-col">
        <Watermark />

      <HighlightsNavbar
        matchId={id}
        matchTitle={mounted ? (match?.title ?? null) : null}
        matchEnded={!!matchEnded}
        isLive={!!score}
        mounted={mounted}
      />

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-6">

        {/* Match header */}
        <div className="flex flex-col gap-1 opacity-0 animate-fade-in" style={{ animationFillMode: 'forwards' }}>
          <h1 className="font-anton text-[clamp(26px,5vw,38px)] leading-none tracking-[0.01em]">
            {mounted ? (match?.title || 'Match Highlights') : 'Match Highlights'}
          </h1>
          {match?.venue && (
            <p className="text-[var(--gc-text-3)] text-sm flex items-center gap-1.5">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
              </svg>
              {match.venue}
            </p>
          )}
        </div>

        {/* ── COMPLETED MATCH BANNER ── */}
        {mounted && matchEnded && (
          <div className="relative overflow-hidden rounded-2xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] opacity-0 animate-float-up" style={{ animationFillMode: 'forwards' }}>
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[var(--gc-green)]/40 to-transparent" />
            <div className="px-4 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 flex items-center justify-center flex-shrink-0">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
                <div>
                  <p className="text-[var(--gc-text)] font-bold text-sm leading-tight">Match Khatam Hua</p>
                  <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Full scorecard and summary</p>
                </div>
              </div>
              <button
                onClick={() => router.push(`/match/${id}/summary`)}
                className="flex-shrink-0 flex items-center gap-1.5 bg-[var(--gc-green)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-xs px-3.5 py-2 rounded-xl transition-all active:scale-95"
              >
                Summary
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="m9 18 6-6-6-6"/>
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* ── SCOREBOARD / STATS ── */}
        {score ? (
          <HighlightsScoreboard
            score={score}
            foursCount={fours.length}
            sixesCount={sixes.length}
            wicketsCount={wickets.length}
          />
        ) : matchEnded ? (
          /* Completed — show highlight stats only, no live scoreboard */
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { count: fours.length,   label: 'FOURS',   color: 'text-[var(--gc-slate-ink)]',  bg: 'bg-[var(--gc-slate-tint)]',  border: 'border-[var(--gc-slate)]/25'  },
              { count: sixes.length,   label: 'SIXES',   color: 'text-[var(--gc-green-ink)]', bg: 'bg-[var(--gc-green-tint)]', border: 'border-[var(--gc-green)]/25' },
              { count: wickets.length, label: 'WICKETS', color: 'text-[var(--gc-live-ink)]',   bg: 'bg-[var(--gc-live-tint)]',   border: 'border-[var(--gc-live)]/25'   },
            ].map(({ count, label, color, bg, border }) => (
              <div key={label} className={`${bg} border ${border} rounded-2xl py-3 flex flex-col items-center gap-1`}>
                <span className={`${color} font-gc-display font-bold text-3xl tabular-nums leading-none`}>{count}</span>
                <span className={`${color} text-[10px] font-bold tracking-widest opacity-70`}>{label}</span>
              </div>
            ))}
          </div>
        ) : (
          /* Live match — score still loading */
          <div className="flex justify-center py-12">
            <div className="relative w-10 h-10">
              <div className="absolute inset-0 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
              <div className="absolute inset-1.5 border-2 border-transparent border-b-[var(--gc-green)] rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.7s' }} />
            </div>
          </div>
        )}

        {/* Watch Reel button */}
        {mounted && reelClips.length > 0 && (
          <button
            onClick={() => setShowReel(true)}
            className="w-full flex items-center justify-center gap-2.5 py-3.5 rounded-2xl font-bold text-sm transition-all hover:scale-[1.01] active:scale-[0.99]"
            style={{ background: 'linear-gradient(135deg, var(--gc-ochre-ink) 0%, var(--gc-ochre) 100%)', boxShadow: '0 4px 20px rgba(217, 164, 65, 0.22)' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            <span className="text-[var(--gc-bg)] font-black">Watch Highlight Reel ({reelClips.length} clips)</span>
          </button>
        )}

        {/* Highlights feed */}
        {mounted && (
          <HighlightsFeed
            highlights={highlights}
            foursCount={fours.length}
            sixesCount={sixes.length}
            wicketsCount={wickets.length}
          />
        )}

        {/* Full-screen Highlight Reel */}
        {showReel && (
          <HighlightReel
            highlights={highlights}
            matchTitle={match?.title || 'Match Highlights'}
            onClose={() => setShowReel(false)}
          />
        )}
      </div>
      </div>
    </div>
  );
}
