'use client';
import { useEffect, useRef, useState } from 'react';
import { useCommentary } from '@/hooks/useCommentary';

interface Props { matchId: string; }

// Silence MP3 — 0.1s silent audio to unlock iOS audio session
const SILENCE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==';

export default function CommentaryOverlay({ matchId }: Props) {
  const { latest, enabled, voice, voices, setVoice } = useCommentary(matchId);
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestAudioBaseUrl = useRef<string>('');
  const API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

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
    audio.load();
    audio.play().catch(() => {});
  }, [voice]);

  if (!enabled) return null;

  return (
    <>
      <audio ref={audioRef} style={{ display: 'none' }} playsInline />

      {/* Unlock nudge — shown until user taps */}
      {!unlocked && (
        <div className="fixed top-[60px] left-0 right-0 flex justify-center z-50 px-4 pointer-events-auto">
          <button
            onClick={unlockAudio}
            className="flex items-center gap-2 bg-green-500 hover:bg-green-400 active:scale-95 text-black font-bold text-xs px-4 py-2 rounded-full shadow-lg shadow-green-500/30 transition-all animate-bounce"
          >
            🎙️ Tap to enable AI Commentary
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

        <div className="bg-gradient-to-r from-[#0a0a14] via-[#0d0d1a] to-[#0a0a14] border-t border-white/[0.08]">
          <div className="flex items-center gap-0 max-w-full overflow-hidden">

            {/* Left badge */}
            <div className="flex-shrink-0 flex items-center gap-2 bg-green-500 px-3 sm:px-4 py-3 sm:py-3.5 self-stretch">
              <span className="text-base sm:text-lg">🎙️</span>
              <div className="hidden sm:flex flex-col leading-none">
                <span className="text-black font-black text-[9px] uppercase tracking-widest">AI</span>
                <span className="text-black font-black text-[9px] uppercase tracking-widest">Live</span>
              </div>
            </div>

            {/* Label pill */}
            <div className="flex-shrink-0 bg-green-500/15 border-r border-white/[0.06] px-2 sm:px-3 py-3 sm:py-3.5 self-stretch flex items-center">
              <span className="text-green-400 font-bold text-[9px] sm:text-[10px] uppercase tracking-widest whitespace-nowrap">Commentary</span>
            </div>

            {/* Scrolling text */}
            <div className="flex-1 overflow-hidden px-3 sm:px-4 py-3 sm:py-3.5 flex items-center min-w-0">
              <p className="text-white text-xs sm:text-sm font-medium leading-snug line-clamp-2 sm:line-clamp-1">
                {text}
              </p>
            </div>

            {/* Right — voice picker + mic pulse */}
            <div className="flex-shrink-0 flex items-center gap-2 px-2 sm:px-3 self-stretch pointer-events-auto">
              {unlocked && Object.keys(voices).length > 0 && (
                <select
                  value={voice}
                  onChange={e => setVoice(e.target.value)}
                  className="bg-black/60 border border-green-500/30 text-green-400 text-[9px] font-bold rounded-md px-1.5 py-1 outline-none cursor-pointer max-w-[90px] sm:max-w-[120px]"
                >
                  {Object.entries(voices).map(([key, v]) => (
                    <option key={key} value={key}>{v.label}</option>
                  ))}
                </select>
              )}
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse flex-shrink-0" />
            </div>

          </div>
        </div>
      </div>

    </>
  );
}
