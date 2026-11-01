'use client';
import { useState } from 'react';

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

/* Poster tint map — home HighlightsGrid jaisa (FOUR=green, SIX=ochre, WICKET=live) */
const TYPE_CFG = {
  '6': { bg: 'var(--gc-ochre-tint)', text: 'var(--gc-ochre-ink)', border: 'var(--gc-ochre)', label: 'SIX' },
  '4': { bg: 'var(--gc-green-tint)', text: 'var(--gc-green-ink)', border: 'var(--gc-green)', label: 'FOUR' },
  'W': { bg: 'var(--gc-live-tint)', text: 'var(--gc-live-ink)', border: 'var(--gc-live)', label: 'WICKET' },
  'NB': { bg: 'var(--gc-maroon-tint)', text: 'var(--gc-maroon-ink)', border: 'var(--gc-maroon)', label: 'NO-BALL' },
  'WD': { bg: 'var(--gc-sunken)', text: 'var(--gc-text-2)', border: 'var(--gc-border-strong)', label: 'WIDE' },
};

function fmtTime(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ── SneekPeek Modal ──────────────────────────────────────────
function SneekPeek({ h, onClose }: { h: Highlight; onClose: () => void }) {
  const [downloading, setDownloading] = useState(false);
  const cfg = TYPE_CFG[h.type];
  const isClip = !h.ytVideoId && !!h.clipUrl;

  async function downloadClip() {
  if (downloading) return;
  setDownloading(true);
  try {
  const a = document.createElement('a');
  if (isClip) {
  a.href = h.clipUrl!;
  a.download = `${h.label.replace(/[^a-z0-9]/gi, '_')}.${h.clipUrl?.split('.').pop() || 'webm'}`;
  a.target = '_blank';
  } else {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  const url = `${API}/api/reel/stream/${h.ytVideoId}?label=${encodeURIComponent(h.label)}`;
  a.href = url;
  a.download = `${h.label.replace(/[^a-z0-9]/gi, '_')}.mp4`;
  }
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  } catch {
  if (!isClip) window.open(`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${h.ytSeconds}`, '_blank');
  } finally { setDownloading(false); }
  }

  return (
  <div
  className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-5 bg-black/70"
  onClick={onClose}
  >
  <div
  className="w-full max-w-md bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-3xl overflow-hidden shadow-2xl shadow-black/80 flex flex-col opacity-0 animate-float-up"
  style={{ animationFillMode: 'forwards' }}
  onClick={e => e.stopPropagation()}
  >
  {/* Video */}
  <div className="relative w-full" style={{ aspectRatio: '16/9' }}>
  {isClip ? (
  <video
  src={h.clipUrl}
  className="absolute inset-0 w-full h-full bg-black"
  controls
  autoPlay
  playsInline
  />
  ) : (
  <iframe
  src={`https://www.youtube.com/embed/${h.ytVideoId}?autoplay=1&start=${h.ytSeconds}&rel=0&modestbranding=1&playsinline=1&controls=1`}
  className="absolute inset-0 w-full h-full"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowFullScreen
  style={{ border: 'none' }}
  />
  )}
  {/* Type badge overlay — broadcast bug */}
  <div
  className="absolute top-3 left-3 text-[10px] px-2 py-1 rounded-[4px] border"
  style={{ background: 'var(--gc-bg)', color: cfg.text, borderColor: cfg.border, fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, letterSpacing: '.06em' }}
  >
  {cfg.label}
  </div>
  </div>

  {/* Footer */}
  <div className="flex items-center justify-between px-4 py-3 gap-3 border-t border-[var(--gc-border)]">
  <div className="flex items-center gap-2.5 min-w-0">
  <span className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0 border" style={{ background: cfg.bg, color: cfg.text, borderColor: cfg.border }}>
  {h.type}
  </span>
  <div className="flex flex-col min-w-0">
  <span className="text-[var(--gc-text)] text-sm font-semibold truncate">{h.label}</span>
  {h.batter && <span className="text-[var(--gc-text-3)] text-xs truncate">{h.batter}</span>}
  </div>
  </div>
  <div className="flex items-center gap-2 flex-shrink-0">
  <button
  onClick={e => { e.stopPropagation(); downloadClip(); }}
  disabled={downloading}
  className="flex items-center gap-1.5 text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-xs font-medium transition-colors disabled:opacity-50 bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] px-2.5 py-1.5 rounded-lg hover:bg-[var(--gc-glass-lens)]"
  >
  {downloading
  ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
  : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
  }
  Download
  </button>
  <button
  onClick={onClose}
  className="w-8 h-8 rounded-xl bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all text-[var(--gc-text)]"
  >
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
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
  { key: 'all'  as const, label: 'All',     count: highlights.length },
  { key: '6'    as const, label: 'Sixes',   count: sixesCount,    ink: 'var(--gc-ochre-ink)', bg: 'var(--gc-ochre)' },
  { key: '4'    as const, label: 'Fours',   count: foursCount,    ink: 'var(--gc-green-ink)', bg: 'var(--gc-green)' },
  { key: 'W'    as const, label: 'Wickets', count: wicketsCount,  ink: 'var(--gc-live-ink)',  bg: 'var(--gc-live)' },
  ];

  return (
  <>
  {activeClip && <SneekPeek h={activeClip} onClose={() => setActiveClip(null)} />}

  <div className="flex flex-col gap-4">

  {/* Header */}
  <div className="flex items-center justify-between">
  <div className="flex items-center gap-2.5">
  <div className="w-1 h-5 rounded-full bg-gradient-to-b from-[var(--gc-ochre)] to-[var(--gc-brand)]" />
  <span
  className="text-[var(--gc-text)] text-[17px] leading-none"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
  >
  Highlights
  </span>
  </div>
  <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{highlights.length} moments</span>
  </div>

  {/* Filter tabs */}
  <div className="flex gap-2 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
  {FILTERS.map(f => {
  const active = filter === f.key;
  return (
  <button
  key={f.key}
  onClick={() => setFilter(f.key)}
  className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all duration-200 ${
  f.key === 'all'
  ? active
    ? 'bg-[var(--gc-glass-lens)] border-[var(--gc-border-strong)] text-[var(--gc-text)]'
    : 'border-[var(--gc-glass-line)] text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
  : active
    ? 'text-[var(--gc-text)]'
    : 'border-[var(--gc-glass-line)] text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
  }`}
  style={f.key !== 'all' && active ? { background: f.bg, borderColor: f.bg } : undefined}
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
  <div className="w-14 h-14 rounded-2xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text-3)]">
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
  </div>
  <p className="text-[var(--gc-text-3)] text-sm">
  {highlights.length === 0
  ? 'No highlights yet — They appear here as soon as a six, four or wicket is recorded.'
  : 'No highlights in this filter'}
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
  onClick={() => (h.ytVideoId || h.clipUrl) && setActiveClip(h)}
  className={`group flex items-center gap-3.5 rounded-2xl px-4 py-3.5 border border-[var(--gc-border)] transition-all duration-200 opacity-0 animate-float-up ${
  (h.ytVideoId || h.clipUrl)
  ? 'cursor-pointer hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)]'
  : 'cursor-default'
  }`}
  style={{
  background: 'var(--gc-surface)',
  animationDelay: `${idx * 30}ms`,
  animationFillMode: 'forwards',
  }}
  >
  {/* Index — warm numeral */}
  <span
  className="w-5 text-right flex-shrink-0 tabular-nums text-[var(--gc-text-3)]"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 15 }}
  >
  {filtered.length - idx}
  </span>

  {/* Type badge */}
  <span className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black flex-shrink-0 border" style={{ background: cfg.bg, color: cfg.text, borderColor: cfg.border }}>
  {h.type}
  </span>

  {/* Info */}
  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
  <span className="text-[var(--gc-text)] font-semibold text-sm truncate">{h.label}</span>
  <div className="flex items-center gap-2">
  {h.batter && <span className="text-[var(--gc-text-3)] text-xs truncate">{h.batter}</span>}
  {h.batter && h.ytVideoId && <span className="text-[var(--gc-border-strong)]">·</span>}
  {h.ytVideoId && (
  <span className="text-[var(--gc-text-3)] text-xs tabular-nums">YT {fmtTime(h.ytSeconds)}</span>
  )}
  {!h.ytVideoId && h.clipUrl && (
  <span className="text-[var(--gc-green-ink)] text-xs tabular-nums">⏺ WebRTC clip</span>
  )}
  <span className="text-[var(--gc-border-strong)]">·</span>
  <span className="text-[var(--gc-text-3)] text-xs">
  {new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
  </span>
  </div>
  </div>

  {/* Play button */}
  {(h.ytVideoId || h.clipUrl) && (
  <div className="w-9 h-9 rounded-full bg-[var(--gc-glass-field)] group-hover:bg-[var(--gc-brand-tint)] border border-[var(--gc-glass-line)] group-hover:border-[var(--gc-brand)] flex items-center justify-center transition-all flex-shrink-0">
  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="text-[var(--gc-text-3)] group-hover:text-[var(--gc-brand)] transition-colors ml-0.5">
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
