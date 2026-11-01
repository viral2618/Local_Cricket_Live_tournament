'use client';
import { useEffect, useRef, useState } from 'react';
import { useCommentary } from '@/hooks/useCommentary';
import Commentator from '@/components/Commentator';
import { CAST, readCommentatorId, type CastId } from '@/components/CommentatorCast';

interface Props { matchId: string; }

// Silence MP3 — 0.1s silent audio to unlock iOS audio session
const SILENCE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==';

export default function CommentaryOverlay({ matchId }: Props) {
  const { latest, enabled, voice, voices, setVoice } = useCommentary(matchId);
  const [charId, setCharId] = useState<CastId>(() => readCommentatorId());
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState('');
  const [audioSrc, setAudioSrc] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestAudioBaseUrl = useRef<string>('');
  const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
  const cast = CAST[charId] ?? CAST.virat;

  /* Profile page se pick kiya hua character — 'storage' event doosre tab
     se aane pe react karta hai; watch page fresh mount khud read karta hai */
  useEffect(() => {
    const h = () => setCharId(readCommentatorId());
    window.addEventListener('storage', h);
    return () => window.removeEventListener('storage', h);
  }, []);

  /* clone backend status — 'Meri Awaaz' pe preset fallback dikhega to batao */
  const [cloneReady, setCloneReady] = useState<boolean | null>(null);
  useEffect(() => {
    fetch(`${API}/api/voice-config`)
      .then((r) => r.json())
      .then((j: { cloneConfigured?: boolean }) => setCloneReady(!!j?.cloneConfigured))
      .catch(() => setCloneReady(null));
  }, []);

  /* Character change pe uska fix voice chalu ho, jab tak server list me ho */
  useEffect(() => {
    if (!voices || Object.keys(voices).length === 0) return;
    const charVoice = cast.voice;
    if (voices[charVoice] && voice !== charVoice) setVoice(charVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charId]);

  // Unlock iOS audio session by playing a silent MP3 directly in the user gesture call stack
  const unlockAudio = () => {
  if (unlocked) return;
  const audio = audioRef.current;
  if (!audio) return;
  audio.src = SILENCE_MP3;
  audio.play()
  .then(() => { audio.pause(); setUnlocked(true); })
  .catch(() => setUnlocked(true));
  };

  useEffect(() => {
  window.addEventListener('click', unlockAudio, { once: true });
  window.addEventListener('touchstart', unlockAudio, { once: true });
  return () => {
  window.removeEventListener('click', unlockAudio);
  window.removeEventListener('touchstart', unlockAudio);
  };
  }, [unlocked]);

  useEffect(() => {
  if (!latest || !enabled) return;
  setText(latest.text);
  setVisible(true);
  if (timerRef.current) clearTimeout(timerRef.current);
  timerRef.current = setTimeout(() => setVisible(false), 8000);

  const audio = audioRef.current;
  if (!audio) return;
  // Strip existing ?t= and store base url for voice switching
  const baseUrl = latest.audioUrl.split('?')[0];
  latestAudioBaseUrl.current = baseUrl;
  const fullUrl = `${API}${baseUrl}?t=${Date.now()}&voice=${encodeURIComponent(voice)}`;
  console.log('[CMT overlay] playing audio from:', fullUrl.replace(/[\r\n]/g, ''));
  audio.pause();
  audio.src = fullUrl;
  setAudioSrc(fullUrl);
  audio.load();
  audio.play().catch(err => console.warn('[CMT overlay] play() failed:', String(err.message).replace(/[\r\n]/g, '')));
  }, [latest]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  // Re-play current commentary in new voice when user switches voice
  useEffect(() => {
  const base = latestAudioBaseUrl.current;
  if (!base || !enabled || !unlocked) return;
  const audio = audioRef.current;
  if (!audio) return;
  const fullUrl = `${API}${base}?t=${Date.now()}&voice=${encodeURIComponent(voice)}`;
  audio.pause();
  audio.src = fullUrl;
  setAudioSrc(fullUrl);
  audio.load();
  audio.play().catch(() => {});
  }, [voice]);

  if (!enabled) return null;

  return (
  <>
  <audio ref={audioRef} style={{ display: 'none' }} playsInline />

  {/* Mascot — lip-syncs to the commentary audio, profile se pick kiya hua */}
  <Commentator visible={visible} text={text} audioRef={audioRef} audioSrc={audioSrc} charId={charId} />

  {/* Meri Awaaz select hai par backend nahi laga — kyun fallback hua clear batao */}
  {enabled && voice === 'clone' && cloneReady === false && (
    <div className="fixed bottom-[72px] left-0 right-0 flex justify-center z-50 px-4 pointer-events-none">
      <span className="bg-black/80 border border-white/15 rounded-full px-3 py-1.5 text-[10px] font-bold text-white/85 tracking-wide">
        Meri Awaaz: clone backend nahi laga — abhi preset voice chal rahi hai
      </span>
    </div>
  )}

  {/* Unlock nudge — shown until user taps */}
  {!unlocked && (
  <div className="fixed top-[60px] left-0 right-0 flex justify-center z-50 px-4 pointer-events-auto">
  <button
  onClick={unlockAudio}
  className="flex items-center gap-2 bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] active:scale-95 text-[var(--gc-text)] text-xs px-4 py-2 rounded-full border border-black/20 transition-all animate-bounce"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.04em' }}
  >
  Tap to enable AI commentary
  </button>
  </div>
  )}

  {/* Commentary bar — pinned to bottom, full width, TV-style */}
  <div
  className="fixed bottom-0 left-0 right-0 z-50 pointer-events-none"
  style={{
  transform: visible ? 'translateY(0)' : 'translateY(100%)',
  transition: 'transform 0.35s cubic-bezier(0.4,0,0.2,1)',
  }}
  >
  {/* Gradient fade above bar */}
  <div className="h-6 bg-gradient-to-t from-black/60 to-transparent" />

  <div className="bg-[var(--gc-sunken)] border-t border-[var(--gc-glass-line)]">
  <div className="flex items-center gap-0 max-w-full overflow-hidden">

  {/* Left badge — broadcast bug: selected commentator ka naam */}
  <div className="flex-shrink-0 flex items-center gap-2 bg-[var(--gc-brand)] px-3 sm:px-4 py-3 sm:py-3.5 self-stretch">
  <span
  className="text-[var(--gc-text)] text-[11px] uppercase tracking-[.06em] leading-none"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
  >
  {cast.bug}
  </span>
  <span
  className="hidden sm:block text-[var(--gc-text)] text-[11px] uppercase tracking-[.06em] leading-none"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
  >
  AI
  </span>
  </div>

  {/* Label pill */}
  <div className="flex-shrink-0 bg-[var(--gc-brand-tint)] border-r border-[var(--gc-glass-line)] px-2 sm:px-3 py-3 sm:py-3.5 self-stretch flex items-center">
  <span className="text-[var(--gc-live-ink)] font-bold text-[9px] sm:text-[10px] uppercase tracking-widest whitespace-nowrap">Commentary</span>
  </div>

  {/* Scrolling text */}
  <div className="flex-1 overflow-hidden px-3 sm:px-4 py-3 sm:py-3.5 flex items-center min-w-0">
  <p className="text-[var(--gc-text)] text-xs sm:text-sm font-medium leading-snug line-clamp-2 sm:line-clamp-1">
  {text}
  </p>
  </div>

  {/* Right — voice picker + mic pulse */}
  <div className="flex-shrink-0 flex items-center gap-2 px-2 sm:px-3 self-stretch pointer-events-auto">
  {unlocked && Object.keys(voices).length > 0 && (
  <select
  value={voice}
  onChange={e => setVoice(e.target.value)}
  className="bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] text-[var(--gc-text-2)] text-[9px] font-bold rounded-md px-1.5 py-1 outline-none cursor-pointer max-w-[90px] sm:max-w-[120px]"
  >
  {Object.entries(voices).map(([key, v]) => (
  <option key={key} value={key}>{v.label}</option>
  ))}
  </select>
  )}
  <span className="gc-live-dot flex-shrink-0" />
  </div>

  </div>
  </div>
  </div>

  </>
  );
}
