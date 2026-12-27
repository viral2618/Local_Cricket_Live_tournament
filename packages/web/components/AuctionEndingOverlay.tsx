'use client';

import { useEffect } from 'react';
import type { AuctionStream } from '@/lib/auction';

interface AuctionEndingOverlayProps {
  stream: AuctionStream;
  viewerCount: number;
  messageCount: number;
  onClose: () => void;
}

const CONFETTI_PIECES = [
  { left: '6%', delay: '0s', dur: '3.8s', color: '#f5b83d', rot: '22deg', size: 'w-2.5 h-4' },
  { left: '14%', delay: '0.3s', dur: '4.2s', color: '#2dd4bf', rot: '-18deg', size: 'w-2 h-3' },
  { left: '22%', delay: '0.1s', dur: '3.5s', color: '#f8fafc', rot: '40deg', size: 'w-2 h-2.5' },
  { left: '31%', delay: '0.5s', dur: '4.4s', color: '#fb923c', rot: '-35deg', size: 'w-2.5 h-3.5' },
  { left: '40%', delay: '0.2s', dur: '3.9s', color: '#c084fc', rot: '12deg', size: 'w-2 h-4' },
  { left: '49%', delay: '0.6s', dur: '4.1s', color: '#2dd4bf', rot: '-26deg', size: 'w-2.5 h-3' },
  { left: '58%', delay: '0.15s', dur: '3.7s', color: '#f5b83d', rot: '32deg', size: 'w-2 h-3.5' },
  { left: '66%', delay: '0.45s', dur: '4.5s', color: '#c084fc', rot: '-14deg', size: 'w-2.5 h-2.5' },
  { left: '75%', delay: '0.05s', dur: '3.6s', color: '#2dd4bf', rot: '28deg', size: 'w-2 h-4' },
  { left: '84%', delay: '0.35s', dur: '4.0s', color: '#fb923c', rot: '-42deg', size: 'w-2.5 h-3' },
  { left: '92%', delay: '0.25s', dur: '4.3s', color: '#f5b83d', rot: '16deg', size: 'w-2 h-3.5' },
  { left: '26%', delay: '0.9s', dur: '4.6s', color: '#c084fc', rot: '50deg', size: 'w-2 h-3' },
  { left: '71%', delay: '0.8s', dur: '4.1s', color: '#fb923c', rot: '-20deg', size: 'w-2.5 h-3' },
  { left: '46%', delay: '1.1s', dur: '3.9s', color: '#f8fafc', rot: '15deg', size: 'w-2 h-3' },
];

export default function AuctionEndingOverlay({
  stream,
  viewerCount,
  messageCount,
  onClose,
}: AuctionEndingOverlayProps) {
  const teams = Array.isArray(stream.teams) ? stream.teams : [];
  const totalPlayers = teams.reduce((sum, t) => sum + (Array.isArray(t.players) ? t.players.length : 0), 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Auction complete"
      className="fixed inset-0 z-[1000] flex items-center justify-center overflow-hidden bg-[#120f17] p-4 sm:p-6"
    >
      {/* Full-bleed attached iridescent marble artwork with subtle GPU drift */}
      <img
        src="/assets/aistudio/image_4db3ed2c.png"
        alt=""
        aria-hidden="true"
        decoding="async"
        fetchPriority="high"
        className="gc-auction-bg pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95"
      />
      {/* Measured scrim keeps the swirling colors vivid while guaranteeing readable contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(65% 60% at 50% 50%, rgba(16, 12, 24, 0.34) 0%, rgba(12, 10, 18, 0.62) 100%)',
        }}
      />

      {/* Lightweight GPU-only celebration animations */}
      <style>{`
        @keyframes gcAuctionBgDrift {
          0% { transform: scale(1.04) translate3d(0, 0, 0); }
          50% { transform: scale(1.1) translate3d(-1.5%, -1%, 0); }
          100% { transform: scale(1.04) translate3d(0, 0, 0); }
        }
        @keyframes gcAuctionFall {
          0% { transform: translate3d(0, -12vh, 0) rotate(0deg); opacity: 0; }
          12% { opacity: 0.92; }
          85% { opacity: 0.8; }
          100% { transform: translate3d(0, 108vh, 0) rotate(540deg); opacity: 0; }
        }
        @keyframes gcAuctionCardPop {
          0% { transform: scale(0.92) translate3d(0, 22px, 0); opacity: 0; }
          100% { transform: scale(1) translate3d(0, 0, 0); opacity: 1; }
        }
        @keyframes gcAuctionTrophyRise {
          0% { transform: scale(0.6) translate3d(0, 14px, 0); opacity: 0; }
          60% { transform: scale(1.08) translate3d(0, -2px, 0); opacity: 1; }
          100% { transform: scale(1) translate3d(0, 0, 0); opacity: 1; }
        }
        .gc-auction-bg {
          animation: gcAuctionBgDrift 18s ease-in-out infinite;
          will-change: transform;
        }
        @media (prefers-reduced-motion: reduce) {
          .gc-auction-confetti, .gc-auction-pop, .gc-auction-trophy, .gc-auction-bg {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
          .gc-auction-confetti {
            display: none !important;
          }
        }
      `}</style>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {CONFETTI_PIECES.map((c, idx) => (
          <span
            key={idx}
            className={`gc-auction-confetti absolute -top-6 rounded-sm ${c.size}`}
            style={{
              left: c.left,
              backgroundColor: c.color,
              transform: `rotate(${c.rot})`,
              animation: `gcAuctionFall ${c.dur} cubic-bezier(0.25, 0.46, 0.45, 0.94) ${c.delay} infinite`,
            }}
          />
        ))}
      </div>

      {/* Frosted Translucent Finale Card */}
      <div
        className="gc-auction-pop relative z-10 w-full max-w-lg overflow-hidden rounded-[28px] border border-white/25 bg-[#16121e]/68 p-6 text-center shadow-[0_32px_90px_-16px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-2xl sm:p-8"
        style={{ animation: 'gcAuctionCardPop 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close finale"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/18 bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        {/* Trophy Emblem */}
        <div
          className="gc-auction-trophy mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#f5b83d]/45 bg-[#f5b83d]/18 text-[#f5b83d] shadow-[0_12px_36px_-10px_rgba(245,184,61,0.55)]"
          style={{ animation: 'gcAuctionTrophyRise 580ms cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
        >
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z" />
          </svg>
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-[#5eead4]">
          Auction Complete
        </p>
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {stream.title}
        </h2>
        <p className="mt-1.5 text-sm text-white/70">
          Thank you for watching live. Full replay is ready right below.
        </p>

        {/* Real Summary Strip */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl border border-white/12 bg-black/30 p-3.5">
          <div>
            <p className="text-lg font-bold tabular-nums text-white">{teams.length}</p>
            <p className="text-[11px] text-white/60">Teams</p>
          </div>
          <div className="border-x border-white/10">
            <p className="text-lg font-bold tabular-nums text-[#f5b83d]">{totalPlayers}</p>
            <p className="text-[11px] text-white/60">Players</p>
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-[#5eead4]">{messageCount}</p>
            <p className="text-[11px] text-white/60">Messages</p>
          </div>
        </div>

        {/* Final Teams & Player Cards Recap */}
        {teams.length > 0 && (
          <div className="mt-4 max-h-56 overflow-y-auto rounded-2xl border border-white/14 bg-black/30 p-3 text-left [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.22)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/22">
            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/60">
              Final Teams &amp; Player Cards
            </p>
            <div className="space-y-3">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="overflow-hidden rounded-xl border border-white/12 bg-white/[0.04]"
                >
                  <div
                    className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2"
                    style={{ borderLeftWidth: 3, borderLeftColor: t.color }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-[#181614]"
                        style={{ backgroundColor: t.color }}
                      >
                        {t.shortCode.slice(0, 2)}
                      </span>
                      <span className="truncate text-xs font-bold text-white">{t.name}</span>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold tabular-nums text-white/65">
                      {t.players?.length || 0} {(t.players?.length || 0) === 1 ? 'player' : 'players'}
                    </span>
                  </div>
                  {t.players && t.players.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 p-2">
                      {t.players.map((p, idx) => (
                        <div
                          key={p.id}
                          className="flex min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5"
                        >
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-black text-[#181614]"
                            style={{ backgroundColor: t.color }}
                          >
                            {p.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[11px] font-semibold leading-tight text-white">
                              {p.name}
                            </p>
                            <p className="text-[9px] tabular-nums text-white/45">
                              #{String(idx + 1).padStart(2, '0')} · {t.shortCode}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {viewerCount > 0 && (
          <p className="mt-3 text-[11px] tabular-nums text-white/50">
            {viewerCount} watching now
          </p>
        )}

        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-12 flex-1 items-center justify-center rounded-full bg-white px-6 text-sm font-bold text-[#181614] transition-transform active:scale-[0.98]"
          >
            Watch Replay
          </button>
        </div>
      </div>
    </div>
  );
}
