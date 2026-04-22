'use client';
import { useState } from 'react';

interface Highlight {
  id: string; type: '4' | '6' | 'W'; label: string;
  ytVideoId: string; ytSeconds: number; batter: string; created_at: string;
}

const TYPE_CFG = {
  '6': { bg: 'rgba(34,197,94,0.1)',   color: '#22c55e', label: 'SIX',    ringColor: 'rgba(34,197,94,0.2)'   },
  '4': { bg: 'rgba(96,165,250,0.1)',  color: '#60a5fa', label: 'FOUR',   ringColor: 'rgba(96,165,250,0.2)'  },
  'W': { bg: 'rgba(248,113,113,0.1)', color: '#f87171', label: 'WICKET', ringColor: 'rgba(248,113,113,0.2)' },
};

function fmtTime(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function DownloadBtn({ ytVideoId, ytSeconds, label }: { ytVideoId: string; ytSeconds: number; label: string }) {
  const [loading, setLoading] = useState(false);
  async function go(e: React.MouseEvent) {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${API}/api/reel/compile`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips: [{ ytVideoId, ytSeconds, label, type: 'clip' }], matchTitle: label, clipDuration: 15 }),
      });
      if (!res.ok) throw new Error();
      const { url } = await res.json();
      window.open(url, '_blank');
    } catch { window.open(`https://www.youtube.com/watch?v=${ytVideoId}&t=${ytSeconds}`, '_blank'); }
    finally { setLoading(false); }
  }
  return (
    <button onClick={go} disabled={loading}
      className="flex items-center gap-1.5 text-zinc-500 hover:text-white text-xs font-medium transition-colors disabled:opacity-50 bg-white/[0.04] border border-white/[0.07] px-2.5 py-1.5 rounded-lg hover:bg-white/[0.08]">
      {loading
        ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
        : <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      }
      Download
    </button>
  );
}

function ClipModal({ h, onClose }: { h: Highlight; onClose: () => void }) {
  const cfg = TYPE_CFG[h.type];
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md" onClick={onClose}>
      <div className="w-full max-w-lg bg-[#0f1017] border border-white/[0.08] rounded-3xl overflow-hidden shadow-2xl flex flex-col opacity-0 animate-float-up"
        style={{ animationFillMode: 'forwards' }} onClick={e => e.stopPropagation()}>
        <div className="relative w-full" style={{ aspectRatio: '16/9' }}>
          <iframe
            src={`https://www.youtube.com/embed/${h.ytVideoId}?autoplay=1&start=${h.ytSeconds}&rel=0&modestbranding=1&controls=1&playsinline=1`}
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen style={{ border: 'none' }}
          />
          <div className="absolute top-3 left-3 text-[10px] font-black px-2 py-1 rounded-lg"
            style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.ringColor}` }}>
            {cfg.label}
          </div>
        </div>
        <div className="flex items-center justify-between px-4 py-3 gap-2 border-t border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0"
              style={{ background: cfg.bg, color: cfg.color, outline: `1px solid ${cfg.ringColor}` }}>
              {h.type}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-white text-sm font-semibold truncate">{h.label}</span>
              {h.batter && <span className="text-zinc-600 text-xs">{h.batter}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <DownloadBtn ytVideoId={h.ytVideoId} ytSeconds={h.ytSeconds} label={h.label} />
            <button onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center transition-all">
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

interface Props {
  highlights: Highlight[];
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
}

export default function SummaryHighlightsFeed({ highlights, foursCount, sixesCount, wicketsCount }: Props) {
  const [filter, setFilter] = useState<'all' | '4' | '6' | 'W'>('all');
  const [activeClip, setActiveClip] = useState<Highlight | null>(null);

  const filtered = filter === 'all' ? highlights : highlights.filter(h => h.type === filter);

  const FILTERS = [
    { key: 'all' as const, label: 'All',     count: highlights.length, activeStyle: 'bg-white/10 border-white/20 text-white' },
    { key: '6'  as const, label: 'Sixes',   count: sixesCount,        activeStyle: 'bg-green-500 border-green-500 text-white shadow-lg shadow-green-500/20' },
    { key: '4'  as const, label: 'Fours',   count: foursCount,        activeStyle: 'bg-blue-500 border-blue-500 text-white shadow-lg shadow-blue-500/20'   },
    { key: 'W'  as const, label: 'Wickets', count: wicketsCount,      activeStyle: 'bg-red-500 border-red-500 text-white shadow-lg shadow-red-500/20'     },
  ];

  if (highlights.length === 0) return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
      <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
        </svg>
      </div>
      <p className="text-zinc-700 text-sm">Is match mein koi highlight record nahi hua</p>
    </div>
  );

  return (
    <>
      {activeClip && <ClipModal h={activeClip} onClose={() => setActiveClip(null)} />}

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
          {FILTERS.map(f => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all duration-200 ${
                filter === f.key ? f.activeStyle : 'border-white/[0.07] text-zinc-600 hover:text-zinc-300 bg-transparent'
              }`}>
              {f.label}
              <span className="opacity-60 tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>

        {/* List */}
        <div className="flex flex-col gap-2">
          {filtered.map((h, idx) => {
            const cfg = TYPE_CFG[h.type];
            return (
              <div key={h.id}
                onClick={() => h.ytVideoId && setActiveClip(h)}
                className={`group flex items-center gap-3.5 rounded-2xl px-4 py-3.5 border transition-all duration-200 opacity-0 animate-float-up ${
                  h.ytVideoId ? 'cursor-pointer hover:border-white/[0.1]' : 'cursor-default'
                }`}
                style={{
                  background: 'rgba(255,255,255,0.02)',
                  borderColor: 'rgba(255,255,255,0.05)',
                  animationDelay: `${idx * 25}ms`,
                  animationFillMode: 'forwards',
                }}
                onMouseEnter={e => h.ytVideoId && ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.04)')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.02)')}
              >
                <span className="text-zinc-700 text-xs w-4 text-right flex-shrink-0 tabular-nums">{idx + 1}</span>

                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0"
                  style={{ background: cfg.bg, color: cfg.color, outline: `1px solid ${cfg.ringColor}` }}>
                  {h.type}
                </div>

                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                  <span className="text-white font-semibold text-sm truncate">{h.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded tracking-widest"
                      style={{ background: cfg.bg, color: cfg.color }}>
                      {cfg.label}
                    </span>
                    {h.ytVideoId && <span className="text-zinc-700 text-xs tabular-nums">YT {fmtTime(h.ytSeconds)}</span>}
                  </div>
                </div>

                {h.ytVideoId && (
                  <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all group-hover:scale-110"
                    style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="#71717a" style={{ marginLeft: 2 }}>
                      <polygon points="5 3 19 12 5 21 5 3"/>
                    </svg>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
