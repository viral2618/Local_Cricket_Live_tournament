'use client';
import { useEffect, useRef, useState } from 'react';
import { useCommentary } from '@/hooks/useCommentary';
import { isPlaybackFrozen, subscribeYtSync } from '@/lib/ytSync';
import Commentator from '@/components/Commentator';
import { CAST, readCommentatorId, type CastId } from '@/components/CommentatorCast';

interface Props { matchId: string; hasRightRail?: boolean; syncToVideo?: boolean; }

// Silence MP3 — 0.1s silent audio to unlock iOS audio session
const SILENCE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==';

export default function CommentaryOverlay({ matchId, hasRightRail = false, syncToVideo = false }: Props) {
  const { latest, enabled, voice, voices, setVoice } = useCommentary(matchId, { syncToVideo });
  const [charId, setCharId] = useState<CastId>('virat');
  const [visible, setVisible] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [text, setText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestAudioUrlRef = useRef<string>('');
  const latestApiAudioUrlRef = useRef<string>('');
  const triedApiFallbackRef = useRef<boolean>(false);
  const lastPlayedKeyRef = useRef<string>('');
  const lastVoiceRef = useRef<string>(voice);
  const pausedByVideoRef = useRef<boolean>(false);
  const unlockedRef = useRef<boolean>(false);
  useEffect(() => { unlockedRef.current = unlocked; }, [unlocked]);
  const API = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const cast = CAST[charId] ?? CAST.virat;

  const isExternalCdnUrl = (rawUrl: string) =>
    /^https?:\/\//i.test(rawUrl) && !rawUrl.includes('/commentary/') && (!API || !rawUrl.startsWith(API));

  const buildAudioUrl = (rawAudioUrl: string, selectedVoice: string) => {
    const trimmed = rawAudioUrl.trim();
    if (!trimmed) return '';
    if (isExternalCdnUrl(trimmed)) return trimmed;
    const abs = /^https?:\/\//i.test(trimmed) ? trimmed : `${API}${trimmed}`;
    try {
      const u = new URL(abs, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
      u.searchParams.set('voice', selectedVoice);
      if (!u.searchParams.has('clip')) u.searchParams.set('t', String(Date.now()));
      return /^https?:\/\//i.test(trimmed) ? u.toString() : `${API}${u.pathname}${u.search}`;
    } catch {
      const sep = abs.includes('?') ? '&' : '?';
      return `${abs}${sep}voice=${encodeURIComponent(selectedVoice)}`;
    }
  };

  useEffect(() => {
    const syncChar = () => setCharId(readCommentatorId());
    syncChar();
    window.addEventListener('storage', syncChar);
    window.addEventListener('gc-commentator-change', syncChar);
    return () => {
      window.removeEventListener('storage', syncChar);
      window.removeEventListener('gc-commentator-change', syncChar);
    };
  }, []);

  useEffect(() => {
    if (!voices || Object.keys(voices).length === 0) return;
    const charVoice = cast.voice;
    if (voices[charVoice] && voice !== charVoice) setVoice(charVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charId]);

  const unlockAudio = () => {
    if (unlocked) return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = SILENCE_MP3;
    audio.play()
      .then(() => {
        audio.pause();
        setUnlocked(true);
        const pendingUrl = latestAudioUrlRef.current;
        if (pendingUrl && enabled) {
          audio.src = buildAudioUrl(pendingUrl, voice);
          audio.load();
          audio.play().catch(() => setSpeaking(false));
        }
      })
      .catch(() => setUnlocked(true));
  };

  useEffect(() => {
    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('touchstart', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  useEffect(() => {
    if (!latest || !enabled) {
      if (timerRef.current) clearTimeout(timerRef.current);
      latestAudioUrlRef.current = '';
      latestApiAudioUrlRef.current = '';
      lastPlayedKeyRef.current = '';
      pausedByVideoRef.current = false;
      setVisible(false);
      setSpeaking(false);
      setText('');
      if (audioRef.current) audioRef.current.pause();
      return;
    }
    const playKey = latest.id || `${latest.ytSeconds ?? 'live'}:${latest.audioUrl}`;
    if (playKey === lastPlayedKeyRef.current) return;
    lastPlayedKeyRef.current = playKey;
    setText(latest.text);
    setVisible(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    // 15s safety ceiling so long clips aren't cut off mid-sentence; onEnded hides sooner.
    timerRef.current = setTimeout(() => {
      setVisible(false);
      setSpeaking(false);
    }, 15000);

    const audio = audioRef.current;
    if (!audio) return;
    latestAudioUrlRef.current = latest.audioUrl;
    latestApiAudioUrlRef.current = latest.apiAudioUrl || '';
    triedApiFallbackRef.current = false;
    const fullUrl = buildAudioUrl(latest.audioUrl, voice);
    if (!fullUrl) return;
    audio.pause();
    audio.src = fullUrl;
    audio.load();
    if (syncToVideo && isPlaybackFrozen(matchId)) {
      pausedByVideoRef.current = true;
      setSpeaking(false);
      return;
    }
    pausedByVideoRef.current = false;
    audio.play().catch(() => setSpeaking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest, enabled, matchId, syncToVideo]);

  // Pause commentary audio automatically when viewer pauses/buffers video, and resume on play
  useEffect(() => {
    if (!syncToVideo || !matchId) return;
    const syncFreeze = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const frozen = isPlaybackFrozen(matchId);
      if (frozen) {
        if (!audio.paused && !audio.ended) {
          pausedByVideoRef.current = true;
          audio.pause();
          setSpeaking(false);
        }
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      } else if (pausedByVideoRef.current && enabled && unlockedRef.current && latestAudioUrlRef.current && !audio.ended) {
        pausedByVideoRef.current = false;
        audio.play().catch(() => setSpeaking(false));
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          setVisible(false);
          setSpeaking(false);
        }, 15000);
      }
    };
    return subscribeYtSync(matchId, syncFreeze);
  }, [matchId, syncToVideo, enabled]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  useEffect(() => {
    if (lastVoiceRef.current === voice) return;
    lastVoiceRef.current = voice;
    const pendingUrl = latestApiAudioUrlRef.current || latestAudioUrlRef.current;
    if (!pendingUrl || !enabled || !unlocked) return;
    const audio = audioRef.current;
    if (!audio) return;
    const fullUrl = buildAudioUrl(pendingUrl, voice);
    if (!fullUrl) return;
    audio.pause();
    audio.src = fullUrl;
    audio.load();
    audio.play().catch(() => setSpeaking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice]);

  if (!enabled) return null;

  return (
    <>
      <audio
        ref={audioRef}
        style={{ display: 'none' }}
        playsInline
        onPlaying={() => setSpeaking(true)}
        onPause={() => setSpeaking(false)}
        onEnded={() => {
          setSpeaking(false);
          pausedByVideoRef.current = false;
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            setVisible(false);
          }, 1200);
        }}
        onError={() => {
          const audio = audioRef.current;
          const fallback = latestApiAudioUrlRef.current;
          if (audio && fallback && !triedApiFallbackRef.current && fallback !== latestAudioUrlRef.current) {
            triedApiFallbackRef.current = true;
            audio.src = buildAudioUrl(fallback, voice);
            audio.load();
            audio.play().catch(() => setSpeaking(false));
            return;
          }
          setSpeaking(false);
        }}
      />

      <Commentator visible={visible} text={text} speaking={speaking} charId={charId} />

      {!unlocked && (
        <div
          className={`fixed top-[60px] left-0 ${
            hasRightRail ? 'right-0 lg:right-[340px] xl:right-[372px]' : 'right-0'
          } flex justify-center z-50 px-4 pointer-events-none`}
        >
          <button
            type="button"
            onClick={unlockAudio}
            className="pointer-events-auto flex items-center gap-2 bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] active:scale-95 text-[var(--gc-bg)] text-xs font-bold px-4 min-h-[40px] rounded-full border border-black/15 transition-transform whitespace-nowrap"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', letterSpacing: '.04em' }}
          >
            Tap to enable AI commentary
          </button>
        </div>
      )}

      {/* Sleek broadcast lower-third ticker — pinned to bottom, clear of right chat rail on desktop */}
      <div
        className={`fixed bottom-0 left-0 ${
          hasRightRail ? 'right-0 lg:right-[340px] xl:right-[372px]' : 'right-0'
        } z-50 pointer-events-none`}
        style={{
          transform: visible ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div className="bg-[var(--gc-sunken)] border-t border-[var(--gc-border-strong)]">
          <div className="flex items-center max-w-full overflow-hidden min-h-[46px]">
            {/* Broadcast bug */}
            <div className="flex-shrink-0 flex items-center gap-1.5 bg-[var(--gc-brand)] text-[var(--gc-bg)] px-3 sm:px-3.5 py-3 self-stretch">
              <span
                className="text-[11px] uppercase tracking-[.06em] leading-none font-bold whitespace-nowrap"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                {cast.bug}
              </span>
              <span className="hidden sm:inline text-[10px] font-bold opacity-75 leading-none">AI</span>
            </div>

            {/* Scrolling / clipped commentary text */}
            <div className="flex-1 overflow-hidden px-3 sm:px-4 py-2 flex items-center min-w-0">
              <p className="text-[var(--gc-text)] text-xs sm:text-[13.5px] font-medium leading-snug line-clamp-2 sm:line-clamp-1">
                {text}
              </p>
            </div>

            {/* Right — voice picker + live speaking dot */}
            <div className="flex-shrink-0 flex items-center gap-2 px-2.5 sm:px-3 self-stretch pointer-events-auto">
              {unlocked && Object.keys(voices).length > 0 && (
                <select
                  aria-label="Commentary voice"
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] text-[var(--gc-text-2)] text-[11px] font-semibold rounded-md px-2 py-1 outline-none cursor-pointer max-w-[105px] sm:max-w-[130px]"
                >
                  {Object.entries(voices).map(([key, v]) => (
                    <option key={key} value={key}>{v.label}</option>
                  ))}
                </select>
              )}
              <span className="gc-live-dot flex-shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
