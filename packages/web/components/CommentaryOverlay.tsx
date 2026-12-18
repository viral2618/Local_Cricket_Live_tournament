'use client';
import { useEffect, useRef, useState } from 'react';
import { useCommentary } from '@/hooks/useCommentary';
import Commentator from '@/components/Commentator';
import { CAST, readCommentatorId, type CastId } from '@/components/CommentatorCast';

interface Props {
  matchId: string;
  hasRightRail?: boolean;
  commentaryLang?: 'en' | 'hi';
  onToggleLang?: () => void;
}

// Silence MP3 — 0.1s silent audio to unlock iOS/mobile audio session
const SILENCE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==';

export default function CommentaryOverlay({ matchId, hasRightRail = false, commentaryLang, onToggleLang }: Props) {
  const { latest, enabled, voice, voices, setVoice } = useCommentary(matchId);
  const [charId, setCharId] = useState<CastId>(() => readCommentatorId());
  const [visible, setVisible] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [text, setText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestAudioBaseUrl = useRef<string>('');
  const API = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const cast = CAST[charId] ?? CAST.virat;

  const isHiVoice = voice.startsWith('hi-');
  const effectiveLang: 'en' | 'hi' = commentaryLang ?? (isHiVoice ? 'hi' : 'en');

  useEffect(() => {
    const syncChar = () => setCharId(readCommentatorId());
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked]);

  const playStreamUrl = (baseUrl: string, chosenVoice: string, chosenLang: 'en' | 'hi', mood = 'steady') => {
    const audio = audioRef.current;
    if (!audio) return;
    const fullUrl = `${API}${baseUrl}?t=${Date.now()}&voice=${encodeURIComponent(chosenVoice)}&lang=${chosenLang}&mood=${encodeURIComponent(mood)}`;
    audio.pause();
    audio.src = fullUrl;
    audio.load();
    audio.play().catch(() => setSpeaking(false));
  };

  useEffect(() => {
    if (!latest || !enabled) return;
    const caption = effectiveLang === 'hi'
      ? (latest.textHi || latest.text)
      : (latest.textEn || latest.text);
    setText(caption);
    setVisible(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setVisible(false);
      setSpeaking(false);
    }, 8500);

    const baseUrl = latest.audioUrl.split('?')[0];
    latestAudioBaseUrl.current = baseUrl;
    playStreamUrl(baseUrl, voice, effectiveLang, latest.mood || 'steady');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  useEffect(() => {
    if (latest) {
      const caption = effectiveLang === 'hi'
        ? (latest.textHi || latest.text)
        : (latest.textEn || latest.text);
      setText(caption);
    }
    const base = latestAudioBaseUrl.current;
    if (!base || !enabled || !unlocked) return;
    playStreamUrl(base, voice, effectiveLang, latest?.mood || 'steady');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice, effectiveLang]);

  if (!enabled) return null;

  return (
    <>
      <audio
        ref={audioRef}
        style={{ display: 'none' }}
        playsInline
        onPlaying={() => setSpeaking(true)}
        onPause={() => setSpeaking(false)}
        onEnded={() => setSpeaking(false)}
        onError={() => setSpeaking(false)}
      />

      <Commentator visible={visible} text={text} speaking={speaking} charId={charId} />

      {!unlocked && (
        <div
          className={`fixed top-[60px] left-0 ${
            hasRightRail ? 'right-0 lg:right-[320px] xl:right-[340px]' : 'right-0'
          } flex justify-center z-50 px-4 pointer-events-none`}
        >
          <button
            type="button"
            onClick={unlockAudio}
            className="pointer-events-auto flex items-center gap-2 bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] active:scale-95 text-[var(--gc-bg)] text-xs font-bold px-4 min-h-[44px] rounded-full border border-black/15 transition-transform whitespace-nowrap shadow-md"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', letterSpacing: '.04em' }}
          >
            Tap to enable Hindi / AI commentary
          </button>
        </div>
      )}

      {/* Sleek broadcast lower-third ticker — pinned to bottom, clear of right chat rail on desktop */}
      <div
        className={`fixed bottom-0 left-0 ${
          hasRightRail ? 'right-0 lg:right-[320px] xl:right-[340px]' : 'right-0'
        } z-50 pointer-events-none`}
        style={{
          transform: visible ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div className="bg-[var(--gc-sunken)] border-t border-[var(--gc-border-strong)]">
          <div className="flex items-center max-w-full overflow-hidden min-h-[48px]">
            {/* Broadcast bug */}
            <div className="flex-shrink-0 flex items-center gap-1.5 bg-[var(--gc-brand)] text-[var(--gc-bg)] px-2.5 sm:px-3.5 py-3 self-stretch">
              <span
                className="text-[11px] uppercase tracking-[.06em] leading-none font-bold whitespace-nowrap"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                {cast.bug}
              </span>
              <span className="hidden sm:inline text-[10px] font-bold opacity-75 leading-none">AI</span>
            </div>

            {/* Scrolling / clipped commentary text */}
            <div className="flex-1 overflow-hidden px-2.5 sm:px-4 py-1.5 flex items-center min-w-0">
              <p className="text-[var(--gc-text)] text-xs sm:text-[13.5px] font-medium leading-snug line-clamp-2 sm:line-clamp-1">
                {text}
              </p>
            </div>

            {/* Right — language pill + voice picker + live speaking dot */}
            <div className="flex-shrink-0 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 self-stretch pointer-events-auto">
              {onToggleLang && (
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="min-h-[36px] px-2 rounded-md border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] text-[11px] font-bold text-[var(--gc-brand)] whitespace-nowrap"
                  title="Switch Hindi / English commentary"
                >
                  {effectiveLang === 'hi' ? 'HI' : 'EN'}
                </button>
              )}
              {unlocked && Object.keys(voices).length > 0 && (
                <select
                  aria-label="Commentary voice"
                  value={voice}
                  onChange={(e) => {
                    const nextV = e.target.value;
                    setVoice(nextV);
                    if (nextV.startsWith('hi-') && effectiveLang !== 'hi' && onToggleLang) {
                      onToggleLang();
                    }
                  }}
                  className="bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] text-[var(--gc-text-2)] text-[11px] font-semibold rounded-md px-2 min-h-[36px] outline-none cursor-pointer max-w-[96px] sm:max-w-[140px]"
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
