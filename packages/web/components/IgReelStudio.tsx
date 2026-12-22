'use client';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Highlight, ClipPaddingMode, formatClipRange, getHighlightWindow } from '@/lib/highlightClip';
import {
  REEL_PRESETS,
  ReelPresetId,
  ReelDurationTarget,
  ReelClipItem,
  ReelOptions,
  getReelPreset,
  curateBestMoments,
  getClipScreenDuration,
  buildReelTimeline,
  generateIgCaption,
  preloadReelThumbnails,
  renderReelFrame,
  scheduleReelAudio,
  exportReelVideo,
} from '@/lib/reelStudio';

interface Props {
  matchId?: string;
  highlights: Highlight[];
  matchTitle: string;
  venue?: string;
  onClose: () => void;
  onWatchClips?: () => void;
}

type EditorTab = 'style' | 'clips' | 'export';

export default function IgReelStudio({
  matchId,
  highlights,
  matchTitle,
  venue,
  onClose,
  onWatchClips,
}: Props) {
  const [tab, setTab] = useState<EditorTab>('style');
  const [presetId, setPresetId] = useState<ReelPresetId>('icymi_poster');
  const [targetDuration, setTargetDuration] = useState<ReelDurationTarget>(30);
  const [hookLine1, setHookLine1] = useState('IN CASE YOU');
  const [hookLine2, setHookLine2] = useState('MISSED IT');
  const [ctaLine, setCtaLine] = useState('FOLLOW FOR MORE');
  const [showCaptions, setShowCaptions] = useState(true);
  const [showScorebug, setShowScorebug] = useState(true);
  const [showTransitions, setShowTransitions] = useState(true);
  const [showAudioBars, setShowAudioBars] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);

  const [clips, setClips] = useState<ReelClipItem[]>(() =>
    curateBestMoments(highlights, 'icymi_poster', 30)
  );
  const [thumbs, setThumbs] = useState<Map<string, HTMLImageElement | null>>(() => new Map());
  const [thumbsLoaded, setThumbsLoaded] = useState(false);

  // Playback state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const timeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportedFilename, setExportedFilename] = useState('');
  const exportAbortRef = useRef<AbortController | null>(null);
  const [captionCopied, setCaptionCopied] = useState(false);
  const [serverClipperReady, setServerClipperReady] = useState<boolean | null>(null);

  const preset = useMemo(() => getReelPreset(presetId), [presetId]);

  const matchUrl = useMemo(() => {
    if (!matchId) return undefined;
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/match/${matchId}/watch?src=reel`;
    }
    return `https://gullycast.app/match/${matchId}/watch?src=reel`;
  }, [matchId]);

  const options = useMemo<ReelOptions>(
    () => ({
      presetId,
      hookLine1,
      hookLine2,
      ctaLine,
      matchTitle,
      matchUrl,
      venue,
      showCaptions,
      showScorebug,
      showTransitions,
      showAudioBars,
      audioEnabled,
      targetDurationSec: targetDuration,
    }),
    [
      presetId,
      hookLine1,
      hookLine2,
      ctaLine,
      matchTitle,
      matchUrl,
      venue,
      showCaptions,
      showScorebug,
      showTransitions,
      showAudioBars,
      audioEnabled,
      targetDuration,
    ]
  );

  const timeline = useMemo(() => buildReelTimeline(clips, preset), [clips, preset]);
  const igCaption = useMemo(
    () => generateIgCaption(options, timeline.activeClips),
    [options, timeline.activeClips]
  );

  // Preload thumbnails once
  useEffect(() => {
    let active = true;
    preloadReelThumbnails(highlights).then((map) => {
      if (!active) return;
      setThumbs(new Map(map));
      setThumbsLoaded(true);
    });
    return () => { active = false; };
  }, [highlights]);

  // Check if server-side MP4 clipper (yt-dlp + ffmpeg) is enabled
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    fetch(`${API}/api/reel/status`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.serverClipperAvailable === 'boolean') {
          setServerClipperReady(d.serverClipperAvailable);
        }
      })
      .catch(() => setServerClipperReady(false));
  }, []);

  // Cleanup object URL on unmount / replace
  useEffect(() => {
    return () => {
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
    };
  }, [exportedUrl]);

  // Stop live Web Audio cleanly
  const stopLiveAudio = useCallback(() => {
    stopAudioRef.current?.();
    stopAudioRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const startLiveAudio = useCallback(
    (offsetSec: number) => {
      stopLiveAudio();
      if (!audioEnabled || typeof AudioContext === 'undefined') return;
      try {
        const ctx = new AudioContext();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        audioCtxRef.current = ctx;
        stopAudioRef.current = scheduleReelAudio(
          ctx,
          ctx.destination,
          timeline,
          preset,
          ctx.currentTime + 0.04,
          offsetSec
        );
      } catch {
        // Autoplay policy can block AudioContext until first user gesture
      }
    },
    [audioEnabled, timeline, preset, stopLiveAudio]
  );

  // Paint single frame helper
  const paintFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderReelFrame(ctx, canvas.width, canvas.height, t, timeline, options, thumbs);
    },
    [timeline, options, thumbs]
  );

  // Live preview animation loop
  useEffect(() => {
    if (exporting) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopLiveAudio();
      return;
    }

    paintFrame(timeRef.current);

    if (!playing) {
      stopLiveAudio();
      return;
    }

    lastFrameRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;
      let next = timeRef.current + dt;
      if (next >= timeline.totalDurationSec) {
        next = 0;
        if (audioEnabled) startLiveAudio(0);
      }
      timeRef.current = next;
      setCurrentTime(next);
      paintFrame(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, exporting, timeline, options, thumbs, paintFrame, stopLiveAudio, startLiveAudio, audioEnabled]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopLiveAudio();
      exportAbortRef.current?.abort();
    };
  }, [stopLiveAudio]);

  // Escape closes studio (unless exporting)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, exporting]);

  const applyPreset = (id: ReelPresetId) => {
    const nextPreset = getReelPreset(id);
    setPresetId(id);
    setClips((prev) =>
      prev.map((c) => ({
        ...c,
        durationSec: getClipScreenDuration(nextPreset.clipDurationSec, c.trimMode),
      }))
    );
    timeRef.current = 0;
    setCurrentTime(0);
    if (playing && audioEnabled) startLiveAudio(0);
  };

  const runAutoBestMoments = (dur: ReelDurationTarget = targetDuration) => {
    setTargetDuration(dur);
    setClips(curateBestMoments(highlights, presetId, dur));
    timeRef.current = 0;
    setCurrentTime(0);
    setPlaying(true);
    if (audioEnabled) startLiveAudio(0);
  };

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      stopLiveAudio();
    } else {
      setPlaying(true);
      if (audioEnabled) startLiveAudio(timeRef.current);
    }
  };

  const toggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (!next) stopLiveAudio();
    else if (playing) startLiveAudio(timeRef.current);
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const t = Number(e.target.value) || 0;
    timeRef.current = t;
    setCurrentTime(t);
    paintFrame(t);
    if (playing && audioEnabled) startLiveAudio(t);
  };

  const toggleClipSelected = (id: string) => {
    setClips((prev) => {
      const selectedCount = prev.filter((c) => c.selected).length;
      return prev.map((c) => {
        if (c.highlight.id !== id) return c;
        if (c.selected && selectedCount <= 1) return c; // keep at least 1 clip active
        return { ...c, selected: !c.selected };
      });
    });
  };

  const moveClip = (idx: number, dir: -1 | 1) => {
    setClips((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = prev.slice();
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const updateClipTrim = (id: string, trimMode: ClipPaddingMode) => {
    setClips((prev) =>
      prev.map((c) =>
        c.highlight.id === id
          ? { ...c, trimMode, durationSec: getClipScreenDuration(preset.clipDurationSec, trimMode) }
          : c
      )
    );
  };

  const updateClipCaption = (id: string, caption: string) => {
    setClips((prev) =>
      prev.map((c) => (c.highlight.id === id ? { ...c, caption } : c))
    );
  };

  const handleExport = async () => {
    if (exporting || timeline.activeClips.length === 0) return;
    setExportError(null);
    setExportProgress(0);
    setPlaying(false);
    stopLiveAudio();

    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
      setExportedUrl(null);
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);

    try {
      const result = await exportReelVideo(
        timeline,
        options,
        thumbs,
        (pct) => setExportProgress(pct),
        controller.signal
      );
      const url = URL.createObjectURL(result.blob);
      setExportedUrl(url);
      setExportedFilename(result.filename);

      // Auto-trigger browser download
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setExportError(
          'Is browser me direct video recording support nahi hua. Chrome / Safari latest me try karein ya exact clips open karein.'
        );
      }
    } finally {
      setExporting(false);
      exportAbortRef.current = null;
    }
  };

  const cancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(igCaption);
      setCaptionCopied(true);
      window.setTimeout(() => setCaptionCopied(false), 2200);
    } catch {}
  };

  const formatSec = (sec: number) => {
    const s = Math.max(0, sec);
    return `${s.toFixed(1)}s`;
  };

  const typeBadgeStyle = (type: string) => {
    if (type === '6') return { bg: 'var(--gc-ochre-tint)', fg: 'var(--gc-ochre-ink)', border: 'var(--gc-ochre)', text: '6' };
    if (type === 'W') return { bg: 'var(--gc-live-tint)', fg: 'var(--gc-live-ink)', border: 'var(--gc-live)', text: 'W' };
    if (type === '4') return { bg: 'var(--gc-green-tint)', fg: 'var(--gc-green-ink)', border: 'var(--gc-green)', text: '4' };
    return { bg: 'var(--gc-sunken)', fg: 'var(--gc-text-2)', border: 'var(--gc-border-strong)', text: type };
  };

  return (
    <div className="fixed inset-0 z-[200] bg-[var(--gc-bg)]/95 backdrop-blur-md flex flex-col overflow-hidden">
      {/* Top Studio Header */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b border-[var(--gc-border)] bg-[var(--gc-surface)] flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-[var(--gc-bg)] font-black text-xs"
            style={{ background: preset.accent }}
          >
            9:16
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-sm text-[var(--gc-text)] truncate">
              IG Reel Studio · {matchTitle}
            </span>
            <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums truncate">
              {timeline.activeClips.length} best moments · {formatSec(timeline.totalDurationSec)} total · {preset.name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setTab('export')}
            className="hidden sm:flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-xs font-bold text-[#090C12] transition-transform active:scale-95"
            style={{ background: preset.accent }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Export Reel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!exporting) onClose();
            }}
            disabled={exporting}
            aria-label="Close IG Reel Studio"
            className="w-10 h-10 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text)] disabled:opacity-40"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* LEFT: Live 9:16 Vertical Preview Stage */}
        <section className="flex-shrink-0 lg:flex-1 flex flex-col items-center justify-center gap-3 p-4 sm:p-6 bg-[var(--gc-sunken)]/60 border-b lg:border-b-0 lg:border-r border-[var(--gc-border)]">
          <div className="relative w-full max-w-[270px] sm:max-w-[300px] lg:max-w-[330px] aspect-[9/16] rounded-[24px] overflow-hidden border-2 border-[var(--gc-border-strong)] shadow-2xl bg-black">
            <canvas
              ref={canvasRef}
              width={540}
              height={960}
              onClick={togglePlay}
              className="w-full h-full block cursor-pointer"
            />
            {!thumbsLoaded && (
              <div className="pointer-events-none absolute top-3 right-3 text-[10px] font-semibold text-white/80 bg-black/70 px-2 py-0.5 rounded">
                Loading frames…
              </div>
            )}
            {exporting && (
              <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-3 p-5 text-center">
                <div className="w-12 h-12 rounded-full border-2 border-white/20 border-t-[var(--gc-ochre)] animate-spin" />
                <p className="text-white font-bold text-sm">Rendering 9:16 Reel…</p>
                <span className="text-2xl font-black tabular-nums" style={{ color: preset.accent }}>
                  {exportProgress}%
                </span>
                <button
                  type="button"
                  onClick={cancelExport}
                  className="px-4 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Transport Bar */}
          <div className="w-full max-w-[330px] flex flex-col gap-2">
            <input
              type="range"
              min={0}
              max={Math.max(0.5, timeline.totalDurationSec)}
              step={0.05}
              value={Math.min(currentTime, timeline.totalDurationSec)}
              onChange={handleScrub}
              aria-label="Reel timeline scrubber"
              className="w-full accent-[var(--gc-ochre)] cursor-pointer"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause preview' : 'Play preview'}
                  className="h-10 px-4 rounded-xl text-xs font-bold text-[#090C12] flex items-center gap-1.5 active:scale-95 transition-transform"
                  style={{ background: preset.accent }}
                >
                  {playing ? (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                      Pause
                    </>
                  ) : (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={toggleAudio}
                  aria-label={audioEnabled ? 'Mute beat audio' : 'Unmute beat audio'}
                  className="h-10 w-10 rounded-xl bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text)] flex items-center justify-center"
                >
                  {audioEnabled ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <line x1="23" y1="9" x2="17" y2="15" />
                      <line x1="17" y1="9" x2="23" y2="15" />
                    </svg>
                  )}
                </button>
              </div>
              <span className="text-xs font-semibold text-[var(--gc-text-2)] tabular-nums">
                {formatSec(currentTime)} / {formatSec(timeline.totalDurationSec)}
              </span>
            </div>
          </div>
        </section>

        {/* RIGHT: Editor Controls Panel */}
        <section className="flex-1 lg:max-w-[520px] xl:max-w-[560px] flex flex-col min-h-0 bg-[var(--gc-surface)]">
          {/* Segmented Editor Tabs */}
          <div className="grid grid-cols-3 border-b border-[var(--gc-border)] bg-[var(--gc-raised)] flex-shrink-0">
            {([
              { id: 'style', label: 'Style & Hook' },
              { id: 'clips', label: `Clips (${timeline.activeClips.length})` },
              { id: 'export', label: 'Export & IG' },
            ] as const).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`h-12 text-xs font-bold tracking-[0.04em] border-b-2 transition-colors ${
                    active
                      ? 'text-[var(--gc-text)] border-[var(--gc-ochre)] bg-[var(--gc-surface)]'
                      : 'text-[var(--gc-text-3)] border-transparent hover:text-[var(--gc-text)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Panel Body */}
          <div className="flex-1 lg:overflow-y-auto p-4 sm:p-5 flex flex-col gap-5">
            {tab === 'style' && (
              <>
                {/* Auto Best Moments Bar */}
                <div className="rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[var(--gc-text)]">
                        Auto Best Moments Cut
                      </span>
                      <span className="text-[11px] text-[var(--gc-text-3)]">
                        Top 6s, Wickets &amp; 4s ranked automatically with hook-first IG pacing.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAutoBestMoments(targetDuration)}
                      className="h-9 px-3 rounded-lg bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold active:scale-95 transition-transform"
                    >
                      Re-Pick Best
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {([15, 30, 45] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => runAutoBestMoments(d)}
                        className={`h-10 rounded-lg text-xs font-bold border transition-colors ${
                          targetDuration === d
                            ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                            : 'bg-[var(--gc-surface)] text-[var(--gc-text-2)] border-[var(--gc-border)]'
                        }`}
                      >
                        {d}s Reel
                      </button>
                    ))}
                  </div>
                </div>

                {/* Trending Edit Presets */}
                <div className="flex flex-col gap-2">
                  <label className="text-[11px] font-bold tracking-[0.08em] text-[var(--gc-text-3)] uppercase">
                    Trending IG Edit Styles
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {REEL_PRESETS.map((p) => {
                      const active = p.id === presetId;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => applyPreset(p.id)}
                          className={`text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                            active
                              ? 'border-[var(--gc-text)] bg-[var(--gc-raised)] shadow-sm'
                              : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)]'
                          }`}
                        >
                          <span
                            className="w-4 h-10 rounded-full flex-shrink-0"
                            style={{ background: `linear-gradient(180deg, ${p.accent}, ${p.bgTop})` }}
                          />
                          <div className="flex flex-col min-w-0 gap-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--gc-text)] truncate">
                                {p.name}
                              </span>
                              <span className="text-[10px] font-semibold text-[var(--gc-text-3)] tabular-nums flex-shrink-0">
                                {p.bpm} BPM
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--gc-text-3)] leading-snug">
                              {p.tagline}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Editable Hook & CTA Copy */}
                <div className="flex flex-col gap-3">
                  <label className="text-[11px] font-bold tracking-[0.08em] text-[var(--gc-text-3)] uppercase">
                    Hook Intro &amp; Outro Text
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={hookLine1}
                      maxLength={22}
                      onChange={(e) => setHookLine1(e.target.value)}
                      placeholder="IN CASE YOU"
                      className="h-11 px-3 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-sm font-semibold text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-ochre)]"
                    />
                    <input
                      type="text"
                      value={hookLine2}
                      maxLength={22}
                      onChange={(e) => setHookLine2(e.target.value)}
                      placeholder="MISSED IT"
                      className="h-11 px-3 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-sm font-semibold text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-ochre)]"
                    />
                  </div>
                  <input
                    type="text"
                    value={ctaLine}
                    maxLength={28}
                    onChange={(e) => setCtaLine(e.target.value)}
                    placeholder="FOLLOW FOR MORE"
                    className="h-11 px-3 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-sm font-semibold text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-ochre)]"
                  />
                </div>

                {/* Layer Toggles */}
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Kinetic Captions', val: showCaptions, set: setShowCaptions },
                    { label: 'Match Scorebug', val: showScorebug, set: setShowScorebug },
                    { label: 'Flash Transitions', val: showTransitions, set: setShowTransitions },
                    { label: 'Beat Visualizer', val: showAudioBars, set: setShowAudioBars },
                    { label: 'Synthesized Beat Audio', val: audioEnabled, set: (v: boolean) => { setAudioEnabled(v); if (!v) stopLiveAudio(); else if (playing) startLiveAudio(timeRef.current); } },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => item.set(!item.val)}
                      className={`h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors ${
                        item.val
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/60 text-[var(--gc-text)]'
                          : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0 ml-2"
                        style={{ background: item.val ? 'var(--gc-ochre)' : 'var(--gc-border-strong)' }}
                      />
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'clips' && (
              <div className="flex flex-col gap-3">
                <p className="text-xs text-[var(--gc-text-3)]">
                  Top clip opens the reel right after your hook. Toggle, reorder, adjust pacing, or customize captions below.
                </p>

                {clips.map((c, idx) => {
                  const badge = typeBadgeStyle(c.highlight.type);
                  const win = getHighlightWindow(c.highlight, c.trimMode);
                  return (
                    <div
                      key={c.highlight.id}
                      className={`rounded-xl border p-3 flex flex-col gap-2.5 transition-opacity ${
                        c.selected
                          ? 'bg-[var(--gc-raised)] border-[var(--gc-border-strong)]'
                          : 'bg-[var(--gc-sunken)]/50 border-[var(--gc-border)] opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleClipSelected(c.highlight.id)}
                            aria-label={c.selected ? 'Remove clip from reel' : 'Include clip in reel'}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center flex-shrink-0 text-xs font-black ${
                              c.selected
                                ? 'bg-[var(--gc-ochre)] text-[var(--gc-bg)] border-[var(--gc-ochre)]'
                                : 'bg-[var(--gc-surface)] text-transparent border-[var(--gc-border-strong)]'
                            }`}
                          >
                            ✓
                          </button>
                          <span
                            className="w-7 h-7 rounded-lg border flex items-center justify-center text-xs font-black flex-shrink-0"
                            style={{ background: badge.bg, color: badge.fg, borderColor: badge.border }}
                          >
                            {badge.text}
                          </span>
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-bold text-[var(--gc-text)] truncate">
                              {c.highlight.label}
                            </span>
                            <span className="text-[10px] text-[var(--gc-text-3)] tabular-nums">
                              Score {c.score} · {formatClipRange(win.startSec, win.endSec)} · In reel {c.durationSec.toFixed(1)}s
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => moveClip(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move clip up"
                            className="w-8 h-8 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text)] disabled:opacity-30 flex items-center justify-center"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => moveClip(idx, 1)}
                            disabled={idx === clips.length - 1}
                            aria-label="Move clip down"
                            className="w-8 h-8 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text)] disabled:opacity-30 flex items-center justify-center"
                          >
                            ↓
                          </button>
                        </div>
                      </div>

                      {c.selected && (
                        <div className="flex flex-col gap-2 pl-9">
                          <input
                            type="text"
                            value={c.caption}
                            maxLength={48}
                            onChange={(e) => updateClipCaption(c.highlight.id, e.target.value)}
                            className="h-9 px-2.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-ochre)]"
                            placeholder="On-screen kinetic caption"
                          />
                          <div className="flex items-center gap-1.5">
                            {([
                              { k: 'tight', label: 'Tight' },
                              { k: 'standard', label: 'Standard' },
                              { k: 'extended', label: 'Long' },
                            ] as const).map((m) => (
                              <button
                                key={m.k}
                                type="button"
                                onClick={() => updateClipTrim(c.highlight.id, m.k)}
                                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border ${
                                  c.trimMode === m.k
                                    ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                                    : 'bg-[var(--gc-surface)] text-[var(--gc-text-3)] border-[var(--gc-border)]'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'export' && (
              <div className="flex flex-col gap-4">
                <div className="rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--gc-text)]">
                      Download 9:16 Vertical IG Reel
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--gc-text-3)] tabular-nums">
                      720×1280 · 30fps · {formatSec(timeline.totalDurationSec)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--gc-text-2)] leading-relaxed">
                    Hook intro, ranked best moments, trending {preset.name} color grade, kinetic captions, transitions, scorebug aur synthesized beat audio ke saath direct browser me render hoke download hoga.
                  </p>

                  {exporting ? (
                    <div className="flex flex-col gap-2">
                      <div className="w-full h-2.5 rounded-full bg-[var(--gc-sunken)] overflow-hidden">
                        <div
                          className="h-full transition-all duration-150"
                          style={{ width: `${exportProgress}%`, background: preset.accent }}
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--gc-text-2)] tabular-nums">
                          Rendering frame stream… {exportProgress}%
                        </span>
                        <button
                          type="button"
                          onClick={cancelExport}
                          className="text-xs font-bold text-[var(--gc-live-ink)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={timeline.activeClips.length === 0}
                      className="h-12 w-full rounded-xl font-bold text-sm text-[#090C12] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-45"
                      style={{ background: preset.accent }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      Export &amp; Download Reel
                    </button>
                  )}

                  {exportError && (
                    <p className="text-xs text-[var(--gc-live-ink)] font-medium">{exportError}</p>
                  )}

                  {exportedUrl && (
                    <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/40">
                      <span className="text-xs font-semibold text-[var(--gc-green-ink)] truncate">
                        Ready: {exportedFilename}
                      </span>
                      <a
                        href={exportedUrl}
                        download={exportedFilename}
                        className="text-xs font-bold underline text-[var(--gc-text)] flex-shrink-0"
                      >
                        Save Again
                      </a>
                    </div>
                  )}

                  {serverClipperReady === false && (
                    <p className="text-[11px] text-[var(--gc-text-3)]">
                      Note: Server-side raw YouTube MP4 slicing (`yt-dlp`) yahan enabled nahi hai, isliye studio direct browser me animated 9:16 match reel export karta hai (YouTube frames + graphics + beat audio).
                    </p>
                  )}
                </div>

                {/* Ready-to-Post IG Caption & Hashtags */}
                <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--gc-text)] uppercase tracking-[0.06em]">
                      Ready-to-Post IG Caption
                    </span>
                    <button
                      type="button"
                      onClick={copyCaption}
                      className="h-8 px-3 rounded-lg bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] text-xs font-bold text-[var(--gc-text)]"
                    >
                      {captionCopied ? 'Copied!' : 'Copy Caption'}
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--gc-text-2)] bg-[var(--gc-sunken)] rounded-lg p-3 border border-[var(--gc-border)] max-h-48 overflow-y-auto leading-relaxed">
                    {igCaption}
                  </pre>
                </div>

                {onWatchClips && (
                  <button
                    type="button"
                    onClick={() => {
                      stopLiveAudio();
                      onWatchClips();
                    }}
                    className="h-11 w-full rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] text-xs font-bold text-[var(--gc-text)] hover:bg-[var(--gc-sunken)] transition-colors"
                  >
                    Watch Exact Clipped YouTube Moments
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
