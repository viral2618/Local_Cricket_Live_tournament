'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import {
  ballChipText,
  computeBallsRemaining,
  computeRrr,
  getLegalBalls,
} from '@/lib/scoring';

interface MatchMeta {
  id: string;
  title: string;
  venue?: string;
  team_home?: string;
  team_away?: string;
}

interface SponsorAd {
  id: string;
  title: string;
  advertiser_name?: string;
  image_url?: string;
}

function OverlayContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const hideAds = searchParams.get('ads') === '0';

  const score = useLiveScore(id, { syncToVideo: false });
  const [match, setMatch] = useState<MatchMeta | null>(null);
  const [ads, setAds] = useState<SponsorAd[]>([]);
  const [adIdx, setAdIdx] = useState(0);
  const [flash, setFlash] = useState<{ text: string; tone: string } | null>(null);
  const prevSeqRef = useRef<number>(-1);

  // Make html/body fully transparent for OBS Browser Source
  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, []);

  useEffect(() => {
    apiFetch(`/api/matches/${id}`, { cache: 'no-store' })
      .then((m) => setMatch(m))
      .catch(() => {});
    if (!hideAds) {
      apiFetch('/api/advertisements?active=true')
        .then((rows) => {
          if (Array.isArray(rows)) setAds(rows);
        })
        .catch(() => {});
    }
  }, [id, hideAds]);

  useEffect(() => {
    if (ads.length <= 1) return;
    const timer = setInterval(() => setAdIdx((i) => (i + 1) % ads.length), 12000);
    return () => clearInterval(timer);
  }, [ads.length]);

  useEffect(() => {
    if (!score) return;
    const seq = score.seq ?? 0;
    if (prevSeqRef.current === -1) {
      prevSeqRef.current = seq;
      return;
    }
    if (seq === prevSeqRef.current) return;
    prevSeqRef.current = seq;

    const latest = score.lastBalls?.[score.lastBalls.length - 1];
    if (!latest) return;
    let nextFlash: { text: string; tone: string } | null = null;
    if (latest === '6' || latest === 'FH-6' || latest === 'NB+6') {
      nextFlash = { text: 'MASSIVE SIX!', tone: '#7a4e8c' };
    } else if (latest === '4' || latest === 'FH-4' || latest === 'NB+4') {
      nextFlash = { text: 'CRACKING FOUR!', tone: '#254e94' };
    } else if (latest === 'W' || latest === 'RO' || latest.startsWith('RO+')) {
      nextFlash = { text: latest.startsWith('RO') ? 'RUN OUT!' : 'WICKET!', tone: '#9e2a2b' };
    } else if (latest === 'NB' || latest.startsWith('NB+')) {
      nextFlash = { text: 'NO BALL · FREE HIT', tone: '#b04a26' };
    }
    if (nextFlash) {
      setFlash(nextFlash);
      const t = setTimeout(() => setFlash(null), 2400);
      return () => clearTimeout(t);
    }
  }, [score?.seq, score?.lastBalls]);

  if (!score) return null;

  const legalBalls = getLegalBalls(score);
  const ballsLeft = computeBallsRemaining(score.totalOvers || 20, legalBalls);
  const need = score.target != null ? Math.max(0, score.target - score.runs) : null;
  const rrr = computeRrr(score.target, score.runs, score.totalOvers || 20, legalBalls);
  const currentAd = !hideAds && ads.length > 0 ? ads[adIdx % ads.length] : null;
  const recentBalls = (score.lastBalls || []).slice(-6);

  return (
    <div className="fixed inset-0 pointer-events-none select-none overflow-hidden font-sans">
      {/* Top-right rotating sponsor bug */}
      {currentAd && (
        <div className="absolute top-5 right-6 flex items-center gap-2.5 bg-[#12100e]/92 border border-[#f3ece0]/15 rounded-[10px] px-3.5 py-2 text-[#f3ece0]">
          <span className="text-[10px] uppercase tracking-[.16em] text-[#d9a441] font-bold whitespace-nowrap">
            Sponsored
          </span>
          <span className="w-px h-3.5 bg-[#f3ece0]/20" />
          <span className="text-[12.5px] font-semibold truncate max-w-[240px]">
            {currentAd.advertiser_name || currentAd.title}
          </span>
        </div>
      )}

      {/* Boundary / Wicket flash strip above lower third */}
      {flash && (
        <div className="absolute bottom-[98px] left-6 right-6 flex justify-center">
          <div
            className="px-6 py-2 rounded-[8px] border border-white/30 text-white font-black tracking-[.14em] uppercase text-[20px] shadow-lg"
            style={{ background: flash.tone }}
          >
            {flash.text}
          </div>
        </div>
      )}

      {/* TV-style lower-third scoreboard bar */}
      <div className="absolute bottom-5 left-6 right-6 max-w-[1280px] mx-auto">
        <div className="grid grid-cols-[auto_1fr_auto] items-stretch bg-[#14110f]/95 border border-[#f3ece0]/18 rounded-[12px] overflow-hidden text-[#f3ece0]">
          {/* Left: Team + Big Score */}
          <div className="flex items-center gap-4 px-5 py-3 bg-[#1e1915] border-r border-[#f3ece0]/12">
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#e05252]" />
                <span className="text-[11px] uppercase tracking-[.16em] text-[#b8ac9c] font-bold whitespace-nowrap">
                  {score.battingTeam || match?.team_home || 'LIVE'}
                </span>
                {score.freeHit && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#d9a441] text-[#1c1406]">
                    Free Hit
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className="text-[32px] font-black leading-none tabular-nums tracking-tight">
                  {score.runs}/{score.wickets}
                </span>
                <span className="text-[14px] font-semibold text-[#b8ac9c] tabular-nums whitespace-nowrap">
                  ({score.overs}/{score.totalOvers})
                </span>
              </div>
            </div>
          </div>

          {/* Center: Batters + Chase/CRR */}
          <div className="flex items-center justify-between gap-6 px-5 py-2.5 min-w-0">
            <div className="flex items-center gap-5 min-w-0">
              {score.batter1Name && (
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[14px] font-bold text-white truncate max-w-[150px]">
                    {score.batter1Name}*
                  </span>
                  <span className="text-[14px] font-black text-[#f0d194] tabular-nums whitespace-nowrap">
                    {score.batter1Runs}
                    <span className="text-[11.5px] font-medium text-[#b8ac9c] ml-1">({score.batter1Balls})</span>
                  </span>
                </div>
              )}
              {score.batter2Name && (
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[13.5px] font-semibold text-[#d3c8b8] truncate max-w-[140px]">
                    {score.batter2Name}
                  </span>
                  <span className="text-[13.5px] font-bold text-[#d3c8b8] tabular-nums whitespace-nowrap">
                    {score.batter2Runs}
                    <span className="text-[11.5px] font-medium text-[#8b8073] ml-1">({score.batter2Balls})</span>
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 text-[12.5px] shrink-0 tabular-nums">
              {score.inning === 2 && need != null && !score.matchOver ? (
                <span className="font-bold text-[#f0d194] whitespace-nowrap">
                  Need {need} off {ballsLeft} · RRR {rrr.toFixed(2)}
                </span>
              ) : score.resultText ? (
                <span className="font-bold text-[#52c27f] whitespace-nowrap">{score.resultText}</span>
              ) : (
                <span className="text-[#b8ac9c] font-semibold whitespace-nowrap">
                  CRR <b className="text-white">{(score.crr ?? 0).toFixed(2)}</b>
                </span>
              )}
            </div>
          </div>

          {/* Right: Bowler + This Over */}
          <div className="flex items-center gap-4 px-5 py-2.5 bg-[#1a1613] border-l border-[#f3ece0]/12">
            {score.bowlerName && (
              <div className="text-right">
                <div className="text-[12.5px] font-bold text-white truncate max-w-[130px]">{score.bowlerName}</div>
                <div className="text-[11.5px] text-[#b8ac9c] tabular-nums whitespace-nowrap">
                  {score.bowlerWickets}-{score.bowlerRuns} ({score.bowlerOvers})
                </div>
              </div>
            )}
            <div className="flex items-center gap-1">
              {recentBalls.map((b, i) => (
                <span
                  key={i}
                  className={`min-w-[26px] h-[26px] px-1 rounded-[6px] text-[11px] font-black grid place-items-center tabular-nums ${
                    b === '6' || b === 'FH-6' || b === 'NB+6'
                      ? 'bg-[#2f9e63] text-white'
                      : b === '4' || b === 'FH-4' || b === 'NB+4'
                        ? 'bg-[#2563eb] text-white'
                        : b === 'W' || b === 'RO' || b.startsWith('RO+')
                          ? 'bg-[#c93b3b] text-white'
                          : 'bg-[#2a241f] text-[#e5dccf] border border-white/10'
                  }`}
                >
                  {ballChipText(b)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ObsOverlayPage() {
  return (
    <Suspense fallback={null}>
      <OverlayContent />
    </Suspense>
  );
}
