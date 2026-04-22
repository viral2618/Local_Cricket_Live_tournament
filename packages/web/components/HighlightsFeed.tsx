'use client';
import { useState } from 'react';

interface Highlight {
  id: string;
  type: '4' | '6' | 'W';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at: string;
}

const TYPE_CFG = {
  '6': { bg: 'bg-green-500/15', text: 'text-green-400', ring: 'ring-green-500/25', label: 'SIX',    activeBg: 'bg-green-500', activeTxt: 'text-white' },
  '4': { bg: 'bg-blue-500/15',  text: 'text-blue-400',  ring: 'ring-blue-500/25',  label: 'FOUR',   activeBg: 'bg-blue-500',  activeTxt: 'text-white' },
  'W': { bg: 'bg-red-500/15',   text: 'text-red-400',   ring: 'ring-red-500/25',   label: 'WICKET', activeBg: 'bg-red-500',   activeTxt: 'text-white' },
};

function fmtTime(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ── SneekPeek Modal ──────────────────────────────────────────
function SneekPeek({ h, onClose }: { h: Highlight; onClose: () => void }) {
  const [downloading, setDownloading] = useState(false);
  const cfg = TYPE_CFG[h.type];

  async function downloadClip() {
    if (downloading) return;
    setDownloading(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const url = `${API}/api/reel/stream/${h.ytVideoId}?label=${encodeURIComponent(h.label)}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `${h.label.replace(/[^a-z0-9]/gi, '_')}.mp4`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } catch {
      window.open(`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${h.ytSeconds}`, '_blank');
    } finally { setDownloading(false); }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#0f1017] border border-white/[0.09] rounded-3xl overflow-hidden shadow-2xl shadow-black/80 flex flex-col opacity-0 animate-float-up"
        style={{ animationFillMode: 'forwards' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Video */}
        <div className="relative w-full" style={{ aspectRatio: '16/9' }}>
          <iframe
            src={`https://www.youtube.com/embed/${h.ytVideoId}?autoplay=1&start=${h.ytSeconds}&rel=0&modestbranding=1&playsinline=1&controls=1`}
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            style={{ border: 'none' }}
          />
          {/* Type badge overlay */}
          <div className={`absolute top-3 left-3 text-[10px] font-black px-2 py-1 rounded-lg ${cfg.bg} ${cfg.text} border ${cfg.ring.replace('ring', 'border')}`}>
            {cfg.label}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 gap-3 border-t border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0 ring-1 ${cfg.bg} ${cfg.text} ${cfg.ring}`}>
              {h.type}
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-white text-sm font-semibold truncate">{h.label}</span>
              {h.batter && <span className="text-zinc-600 text-xs truncate">{h.batter}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={e => { e.stopPropagation(); downloadClip(); }}
              disabled={downloading}
              className="flex items-center gap-1.5 text-zinc-400 hover:text-white text-xs font-medium transition-colors disabled:opacity-50 bg-white/[0.04] border border-white/[0.07] px-2.5 py-1.5 rounded-lg hover:bg-white/[0.08]"
            >
              {downloading
                ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              }
              Download
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center transition-all"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Feed ────────────────────────────────────────────────
interface Props {
  highlights: Highlight[];
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
}

export default function HighlightsFeed({ highlights, foursCount, sixesCount, wicketsCount }: Props) {
  const [filter, setFilter] = useState<'all' | '4' | '6' | 'W'>('all');
  const [activeClip, setActiveClip] = useState<Highlight | null>(null);

  const filtered = filter === 'all' ? highlights : highlights.filter(h => h.type === filter);

  const FILTERS = [
    { key: 'all' as const, label: 'All', count: highlights.length, color: 'white' },
    { key: '6'  as const, label: 'Sixes',   count: sixesCount,   color: 'green' },
    { key: '4'  as const, label: 'Fours',   count: foursCount,   color: 'blue'  },
    { key: 'W'  as const, label: 'Wickets', count: wicketsCount, color: 'red'   },
  ];

  return (
    <>
      {activeClip && <SneekPeek h={activeClip} onClose={() => setActiveClip(null)} />}

      <div className="flex flex-col gap-4">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-1 h-5 bg-gradient-to-b from-yellow-400 to-yellow-600 rounded-full" />
            <span className="text-white font-bold text-base">Highlights</span>
          </div>
          <span className="text-zinc-600 text-xs tabular-nums">{highlights.length} moments</span>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-2 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
          {FILTERS.map(f => {
            const active = filter === f.key;
            const colorMap: Record<string, string> = {
              white: active ? 'bg-white/10 border-white/20 text-white' : 'border-white/[0.07] text-zinc-600 hover:text-zinc-300',
              green: active ? 'bg-green-500 border-green-500 text-white shadow-lg shadow-green-500/20' : 'border-white/[0.07] text-zinc-600 hover:text-green-400',
              blue:  active ? 'bg-blue-500 border-blue-500 text-white shadow-lg shadow-blue-500/20'   : 'border-white/[0.07] text-zinc-600 hover:text-blue-400',
              red:   active ? 'bg-red-500 border-red-500 text-white shadow-lg shadow-red-500/20'     : 'border-white/[0.07] text-zinc-600 hover:text-red-400',
            };
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all duration-200 ${colorMap[f.color]}`}
              >
                {f.label}
                <span className="opacity-60 tabular-nums">{f.count}</span>
              </button>
            );
          })}
        </div>

        {/* Empty */}
        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
            </div>
            <p className="text-zinc-600 text-sm">
              {highlights.length === 0
                ? 'Abhi koi highlight nahi — admin ke 4/6/W mark karne pe yahan dikhega'
                : 'Is filter mein koi highlight nahi'}
            </p>
          </div>
        )}

        {/* Cards */}
        {filtered.length > 0 && (
          <div className="flex flex-col gap-2">
            {filtered.slice().reverse().map((h, idx) => {
              const cfg = TYPE_CFG[h.type];
              return (
                <div
                  key={h.id}
                  onClick={() => h.ytVideoId && setActiveClip(h)}
                  className={`group flex items-center gap-3.5 rounded-2xl px-4 py-3.5 border transition-all duration-200 opacity-0 animate-float-up ${
                    h.ytVideoId
                      ? 'cursor-pointer hover:border-white/[0.1] hover:bg-white/[0.04]'
                      : 'cursor-default'
                  }`}
                  style={{
                    background: 'rgba(255,255,255,0.02)',
                    borderColor: 'rgba(255,255,255,0.05)',
                    animationDelay: `${idx * 30}ms`,
                    animationFillMode: 'forwards',
                  }}
                >
                  {/* Index */}
                  <span className="text-zinc-700 text-xs w-5 text-right flex-shrink-0 tabular-nums">
                    {filtered.length - idx}
                  </span>

                  {/* Type badge */}
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0 ring-1 ${cfg.bg} ${cfg.text} ${cfg.ring}`}>
                    {h.type}
                  </span>

                  {/* Info */}
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    <span className="text-white font-semibold text-sm truncate">{h.label}</span>
                    <div className="flex items-center gap-2">
                      {h.batter && <span className="text-zinc-600 text-xs truncate">{h.batter}</span>}
                      {h.batter && h.ytVideoId && <span className="text-zinc-800">·</span>}
                      {h.ytVideoId && (
                        <span className="text-zinc-700 text-xs tabular-nums">YT {fmtTime(h.ytSeconds)}</span>
                      )}
                      <span className="text-zinc-800">·</span>
                      <span className="text-zinc-700 text-xs">
                        {new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  {/* Play button */}
                  {h.ytVideoId && (
                    <div className="w-9 h-9 rounded-full bg-white/[0.04] group-hover:bg-red-500/15 border border-white/[0.06] group-hover:border-red-500/25 flex items-center justify-center transition-all flex-shrink-0">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="text-zinc-600 group-hover:text-red-400 transition-colors ml-0.5">
                        <polygon points="5 3 19 12 5 21 5 3"/>
                      </svg>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
