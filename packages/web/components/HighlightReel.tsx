'use client';
import { useEffect, useRef, useState, useCallback } from 'react';

interface Highlight {
  id: string;
  type: '4' | '6' | 'W' | 'NB' | 'WD';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  clipUrl?: string;
}

interface Props {
  highlights: Highlight[];
  matchTitle: string;
  onClose: () => void;
}

const TYPE_CONFIG = {
  '6': { color: 'var(--gc-ochre-ink)', glow: 'color-mix(in oklab, var(--gc-ochre) 40%, transparent)', bg: 'var(--gc-ochre-tint)', borderColor: 'color-mix(in oklab, var(--gc-ochre) 31%, transparent)', label: 'SIX', emoji: '💥' },
  '4': { color: 'var(--gc-green-ink)', glow: 'color-mix(in oklab, var(--gc-green) 40%, transparent)', bg: 'var(--gc-green-tint)', borderColor: 'color-mix(in oklab, var(--gc-green) 31%, transparent)', label: 'FOUR', emoji: '🏏' },
  'W': { color: 'var(--gc-live-ink)', glow: 'color-mix(in oklab, var(--gc-live) 40%, transparent)', bg: 'var(--gc-live-tint)', borderColor: 'color-mix(in oklab, var(--gc-live) 31%, transparent)', label: 'WICKET', emoji: '🎯' },
  'NB': { color: 'var(--gc-maroon-ink)', glow: 'color-mix(in oklab, var(--gc-maroon) 40%, transparent)', bg: 'var(--gc-maroon-tint)', borderColor: 'color-mix(in oklab, var(--gc-maroon) 31%, transparent)', label: 'NO-BALL', emoji: '🚫' },
  'WD': { color: 'var(--gc-text-2)', glow: 'color-mix(in oklab, var(--gc-border-strong) 40%, transparent)', bg: 'var(--gc-sunken)', borderColor: 'color-mix(in oklab, var(--gc-border-strong) 31%, transparent)', label: 'WIDE', emoji: '↔️' },
};

const CLIP_DURATION = 8;

declare global {
  interface Window { YT: any; onYouTubeIframeAPIReady: () => void; }
}

export default function HighlightReel({ highlights, matchTitle, onClose }: Props) {
  const clips = highlights.filter((h) => h.ytVideoId);
  const playerRef = useRef<any>(null);
  const progressRafRef = useRef<number | null>(null);
  const clipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Refs to avoid stale closures
  const clipsRef = useRef(clips);
  const currentIdxRef = useRef(0);
  const durationRef = useRef(CLIP_DURATION);
  const clipStartTimeRef = useRef<number | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [clipProgress, setClipProgress] = useState(0);
  const [fade, setFade] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
  const [overlayAnim, setOverlayAnim] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [duration, setDuration] = useState(CLIP_DURATION);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => { clipsRef.current = clips; }, [clips]);
  useEffect(() => { currentIdxRef.current = currentIdx; }, [currentIdx]);
  useEffect(() => { durationRef.current = duration; }, [duration]);

  const currentClip = clips[currentIdx];
  const cfg = currentClip ? TYPE_CONFIG[currentClip.type] : null;

  function triggerOverlay() {
  setShowOverlay(true);
  setOverlayAnim(false);
  requestAnimationFrame(() => requestAnimationFrame(() => setOverlayAnim(true)));
  setTimeout(() => setShowOverlay(false), 2200);
  }

  function startClipTimer() {
  // Clear any existing timer
  if (clipTimerRef.current) clearTimeout(clipTimerRef.current);
  if (progressRafRef.current) cancelAnimationFrame(progressRafRef.current);

  const startTime = Date.now();
  clipStartTimeRef.current = startTime;

  // Progress bar RAF
  const tick = () => {
  const elapsed = (Date.now() - startTime) / 1000;
  const pct = Math.min((elapsed / durationRef.current) * 100, 100);
  setClipProgress(pct);
  if (pct < 100) progressRafRef.current = requestAnimationFrame(tick);
  };
  progressRafRef.current = requestAnimationFrame(tick);

  // Auto-advance timer — fires exactly at duration
  clipTimerRef.current = setTimeout(() => {
  const idx = currentIdxRef.current;
  const len = clipsRef.current.length;
  if (idx + 1 >= len) {
  setPlaying(false);
  setClipProgress(100);
  } else {
  loadClip(idx + 1);
  }
  }, durationRef.current * 1000);
  }

  function stopClipTimer() {
  if (clipTimerRef.current) { clearTimeout(clipTimerRef.current); clipTimerRef.current = null; }
  if (progressRafRef.current) { cancelAnimationFrame(progressRafRef.current); progressRafRef.current = null; }
  }

  useEffect(() => {
  if (window.YT?.Player) { setYtReady(true); return; }
  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
  window.onYouTubeIframeAPIReady = () => setYtReady(true);
  return () => { window.onYouTubeIframeAPIReady = () => {}; };
  }, []);

  useEffect(() => {
  if (!ytReady || !clips.length) return;
  const clip = clips[0];
  playerRef.current = new window.YT.Player('yt-reel-player', {
  videoId: clip.ytVideoId,
  playerVars: { autoplay: 1, start: clip.ytSeconds, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, fs: 0 },
  events: {
  onReady: (e: any) => { e.target.playVideo(); },
  onStateChange: (e: any) => {
  if (e.data === window.YT.PlayerState.PLAYING) {
  setPlaying(true);
  // Start timer only when video ACTUALLY starts playing — accurate clip cutting
  startClipTimer();
  triggerOverlay();
  }
  if (e.data === window.YT.PlayerState.PAUSED) {
  setPlaying(false);
  stopClipTimer();
  }
  if (e.data === window.YT.PlayerState.BUFFERING) {
  // Stop timer while buffering — resume on PLAYING
  stopClipTimer();
  }
  },
  },
  });
  return () => {
  stopClipTimer();
  playerRef.current?.destroy?.();
  };
  }, [ytReady]);

  const loadClip = useCallback((idx: number) => {
  const currentClips = clipsRef.current;
  if (!playerRef.current || !currentClips[idx]) return;
  stopClipTimer();
  setFade(false);
  setShowOverlay(false);
  setClipProgress(0);
  setTimeout(() => {
  const clip = currentClips[idx];
  // seekTo + loadVideoById — ensures exact timestamp
  playerRef.current.loadVideoById({ videoId: clip.ytVideoId, startSeconds: clip.ytSeconds });
  setCurrentIdx(idx);
  currentIdxRef.current = idx;
  setFade(true);
  }, 200);
  }, []);

  const goNext = useCallback(() => {
  const idx = currentIdxRef.current;
  const len = clipsRef.current.length;
  if (idx + 1 >= len) { setPlaying(false); setClipProgress(100); return; }
  loadClip(idx + 1);
  }, [loadClip]);

  const goPrev = useCallback(() => {
  loadClip(Math.max(0, currentIdxRef.current - 1));
  }, [loadClip]);

  const togglePlay = () => {
  if (!playerRef.current) return;
  if (playing) {
  playerRef.current.pauseVideo();
  } else {
  if (currentIdxRef.current >= clipsRef.current.length - 1 && clipProgress >= 100) {
  loadClip(0);
  } else {
  playerRef.current.playVideo();
  }
  }
  };

  async function downloadClip(clip: { ytVideoId: string; ytSeconds: number; label: string }) {
  if (downloading) return;
  setDownloading(true);
  try {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  const res = await fetch(`${API}/api/reel/compile`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ clips: [{ ytVideoId: clip.ytVideoId, ytSeconds: clip.ytSeconds, label: clip.label, type: 'clip' }], matchTitle: clip.label, clipDuration: 15 }),
  });
  if (!res.ok) throw new Error('Failed');
  const { url } = await res.json();
  window.open(url, '_blank');
  } catch { window.open(`https://www.youtube.com/watch?v=${clip.ytVideoId}&t=${clip.ytSeconds}`, '_blank'); }
  finally { setDownloading(false); }
  }

  if (!clips.length) {
  return (
  <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
  <div className="flex flex-col items-center gap-4 text-center px-8">
   <div className="w-16 h-16 rounded-full bg-white/5 border border-[var(--gc-border)] flex items-center justify-center">
   <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
  </div>
   <p className="text-[var(--gc-text-2)] text-sm">None of these highlights has a video ID yet</p>
  <button onClick={onClose} className="text-white bg-white/10 hover:bg-white/20 px-5 py-2.5 rounded-xl text-sm transition-colors">Close</button>
  </div>
  </div>
  );
  }

  return (
  <div className="fixed inset-0 z-50 bg-black flex flex-col select-none">

  {/* YouTube Player */}
  <div className="absolute inset-0" style={{ opacity: fade ? 1 : 0, transition: 'opacity 0.2s ease' }}>
  <div id="yt-reel-player" className="w-full h-full" />
  </div>

  {/* Gradient overlays */}
  <div className="absolute inset-0 pointer-events-none">
  <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/85 via-black/40 to-transparent" />
  <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black via-black/70 to-transparent" />
  </div>

  {/* ── TOP BAR ── */}
  <div className="relative z-10 flex items-center justify-between px-5 pt-5">
  <div className="flex items-center gap-3">
   <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: cfg?.bg, border: '1px solid var(--gc-border)' }}>
   <svg width="14" height="14" viewBox="0 0 24 24" fill={cfg?.color || 'var(--gc-green-ink)'}><polygon points="5 3 19 12 5 21 5 3"/></svg>
   </div>
  <div className="flex flex-col">
  <span className="text-white font-bold text-sm leading-tight tracking-tight">{matchTitle}</span>
   <span className="text-[var(--gc-text-3)] text-xs">Highlight Reel · {clips.length} clips</span>
  </div>
  </div>
  <div className="flex items-center gap-2">
  {currentClip && (
  <button
  onClick={(e) => { e.stopPropagation(); downloadClip(currentClip); }}
  disabled={downloading}
  title="Download"
  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors  disabled:opacity-50"
  >
  {downloading
  ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
  }
  </button>
  )}
  <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors ">
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  </button>
  </div>
  </div>

  {/* ── CLIP TYPE OVERLAY ── */}
  {cfg && currentClip && showOverlay && (
  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
  <div
  className="flex flex-col items-center gap-3"
  style={{
  opacity: overlayAnim ? 0 : 1,
  transform: overlayAnim ? 'scale(1.15)' : 'scale(1)',
  transition: 'opacity 0.6s ease 1.4s, transform 0.6s ease 1.4s',
  }}
  >
  <div
  className="px-10 py-4 rounded-2xl flex flex-col items-center gap-1"
  style={{
   background: `linear-gradient(135deg, ${cfg.bg} 0%, rgba(0,0,0,0.3) 100%)`,
   border: `1.5px solid ${cfg.borderColor}`,
  boxShadow: `0 0 40px ${cfg.glow}, 0 0 80px ${cfg.glow}40`,
  }}
  >
  <span className="text-6xl leading-none">{cfg.emoji}</span>
  <span className="font-black text-5xl tracking-[0.15em] leading-none mt-1" style={{ color: cfg.color, textShadow: `0 0 30px ${cfg.glow}` }}>
  {cfg.label}
  </span>
  </div>
   <div className="px-5 py-2 rounded-full bg-black/60  border border-[var(--gc-border)]">
  <span className="text-white font-semibold text-base tracking-wide">{currentClip.batter}</span>
  </div>
  </div>
  </div>
  )}

  {/* ── BOTTOM CONTROLS ── */}
  <div className="relative z-10 mt-auto flex flex-col gap-4 px-5 pb-8">

  {/* Current clip info */}
  {currentClip && cfg && (
  <div className="flex items-center gap-2.5">
  <span className="text-xs font-black px-3 py-1 rounded-full tracking-widest flex-shrink-0"    style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.borderColor}` }}>
  {cfg.label}
  </span>
  <span className="text-white text-sm font-medium truncate flex-1">{currentClip.label}</span>
   <span className="text-[var(--gc-text-3)] text-xs flex-shrink-0 tabular-nums">{currentIdx + 1} / {clips.length}</span>
  </div>
  )}

  {/* Segmented progress bar */}
  <div className="flex gap-1">
  {clips.map((_, i) => (
  <button key={i} onClick={() => loadClip(i)} className="flex-1 h-1 rounded-full overflow-hidden bg-white/15 relative">
  <div
  className="absolute inset-y-0 left-0 rounded-full"
  style={{
  width: i < currentIdx ? '100%' : i === currentIdx ? `${clipProgress}%` : '0%',
   background: cfg?.color || 'var(--gc-green-ink)',
  transition: i === currentIdx ? 'none' : 'width 0.2s',
  }}
  />
  </button>
  ))}
  </div>

  {/* Clip duration pills */}
  <div className="flex items-center gap-2">
   <span className="text-[var(--gc-text-3)] text-xs">Duration</span>
  <div className="flex gap-1.5 ml-1">
  {[5, 8, 12, 15].map((s) => (
  <button
  key={s}
  onClick={() => setDuration(s)}
  className="text-xs px-2.5 py-1 rounded-lg font-semibold transition-all"
   style={duration === s
   ? { background: cfg?.bg, border: `1px solid ${cfg?.borderColor}`, color: cfg?.color }
   : { background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)', color: 'var(--gc-text-3)' }
   }
  >
  {s}s
  </button>
  ))}
  </div>
  </div>

  {/* Main controls row */}
  <div className="flex items-center justify-between">
   <button onClick={goPrev} disabled={currentIdx === 0} className="w-12 h-12 rounded-full bg-white/8 hover:bg-white/15 disabled:opacity-20 flex items-center justify-center transition-all border border-[var(--gc-border)]">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="15 18 9 12 15 6"/><line x1="9" y1="18" x2="9" y2="6"/></svg>
  </button>

  <button
  onClick={togglePlay}
  className="rounded-full flex items-center justify-center transition-all active:scale-95"
   style={{ width: 72, height: 72, background: `linear-gradient(135deg, ${cfg?.color || 'var(--gc-green-ink)'} 0%, color-mix(in oklab, ${cfg?.color || 'var(--gc-green)'} 80%, transparent) 100%)`, boxShadow: `0 0 24px ${cfg?.glow || 'color-mix(in oklab, var(--gc-green) 50%, transparent)'}, 0 4px 16px rgba(0,0,0,0.4)` }}
  >
  {playing
  ? <svg width="22" height="22" viewBox="0 0 24 24" fill="white"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
  : <svg width="22" height="22" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 3 }}><polygon points="5 3 19 12 5 21 5 3"/></svg>
  }
  </button>

   <button onClick={goNext} disabled={currentIdx >= clips.length - 1} className="w-12 h-12 rounded-full bg-white/8 hover:bg-white/15 disabled:opacity-20 flex items-center justify-center transition-all border border-[var(--gc-border)]">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="9 18 15 12 9 6"/><line x1="15" y1="18" x2="15" y2="6"/></svg>
  </button>
  </div>

  {/* Clip strip */}
  <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
  {clips.map((h, i) => {
  const c = TYPE_CONFIG[h.type];
  const active = i === currentIdx;
  return (
  <button key={h.id} onClick={() => loadClip(i)} className="flex-shrink-0 flex flex-col items-center gap-1.5 transition-all" style={{ opacity: active ? 1 : 0.4 }}>
   <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl transition-all" style={{ background: active ? c.bg : 'rgba(255,255,255,0.04)', border: `1.5px solid ${active ? c.borderColor : 'rgba(255,255,255,0.08)'}`, boxShadow: active ? `0 0 12px ${c.glow}` : 'none' }}>
  {c.emoji}
  </div>
   <span className="text-[10px] font-bold tracking-wider" style={{ color: active ? c.color : 'var(--gc-border-strong)' }}>{c.label.slice(0, 3)}</span>
  </button>
  );
  })}
  </div>

  </div>
  </div>
  );
}
