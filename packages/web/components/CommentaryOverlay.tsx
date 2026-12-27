'use client';
import { useEffect, useRef, useState } from 'react';
import { useCommentary } from '@/hooks/useCommentary';
import { isPlaybackFrozen, subscribeYtSync } from '@/lib/ytSync';
import Commentator from '@/components/Commentator';
import {
  getStadiumAudio,
  readSfxEnabled,
  saveSfxEnabled,
  subscribeSfxEnabled,
} from '@/lib/stadiumAudio';
import {
  CAST,
  CAST_IDS,
  MeteonetsToon,
  TOONS,
  TOON_IDS,
  normalizeCastId,
  readCommentatorId,
  readToonId,
  saveCommentatorId,
  saveToonId,
  type CastId,
  type ToonId,
} from '@/components/CommentatorCast';

interface Props { matchId: string; hasRightRail?: boolean; syncToVideo?: boolean; }

// Silence MP3 — 0.1s silent audio to unlock iOS audio session
const SILENCE_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4LjI5LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADQADMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzM////////////////////////////////////////////////////////////////AAAAAExhdmM1OC41NQAAAAAAAAAAAAAAACQAAAAAAAAAA0BHkAAAAAAAAAAAAAAAAAAAAAD/+xBkAA==';

export default function CommentaryOverlay({ matchId, hasRightRail = false, syncToVideo = false }: Props) {
  const { latest, enabled, voice, voices, setVoice } = useCommentary(matchId, { syncToVideo });
  const [charId, setCharId] = useState<CastId>('kabir');
  const [toonId, setToonId] = useState<ToonId>('wrestler');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [text, setText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestAudioUrlRef = useRef<string>('');
  const latestApiAudioUrlRef = useRef<string>('');
  const triedApiFallbackRef = useRef<boolean>(false);
  const lastPlayedKeyRef = useRef<string>('');
  const lastSfxKeyRef = useRef<string>('');
  const pendingMomentRef = useRef<{ key: string; tag?: string; excitement?: string } | null>(null);
  const lastVoiceRef = useRef<string>(voice);
  const pausedByVideoRef = useRef<boolean>(false);
  const unlockedRef = useRef<boolean>(false);
  useEffect(() => { unlockedRef.current = unlocked; }, [unlocked]);
  const API = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const cast = CAST[normalizeCastId(charId)];
  const activeToon = TOONS[toonId];

  const toggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    saveSfxEnabled(next);
    const stadium = getStadiumAudio();
    stadium.unlock();
    stadium.setEnabled(next);
  };

  const switchVoice = (nextId: CastId) => {
    setCharId(nextId);
    setVoice(nextId);
    saveCommentatorId(nextId);
  };

  const switchToon = (nextToon: ToonId) => {
    setToonId(nextToon);
    saveToonId(nextToon);
    setPickerOpen(false);
  };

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
    const syncToon = () => setToonId(readToonId());
    syncChar();
    syncToon();
    window.addEventListener('storage', syncChar);
    window.addEventListener('storage', syncToon);
    window.addEventListener('gc-commentator-change', syncChar);
    window.addEventListener('gc-toon-change', syncToon);
    return () => {
      window.removeEventListener('storage', syncChar);
      window.removeEventListener('storage', syncToon);
      window.removeEventListener('gc-commentator-change', syncChar);
      window.removeEventListener('gc-toon-change', syncToon);
    };
  }, []);

  useEffect(() => {
    if (!voices || Object.keys(voices).length === 0) return;
    const charVoice = cast.voice;
    if (voices[charVoice] && voice !== charVoice) setVoice(charVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charId]);

  useEffect(() => {
    const initial = readSfxEnabled();
    setSfxEnabled(initial);
    getStadiumAudio().setEnabled(initial);
    return subscribeSfxEnabled((next) => {
      setSfxEnabled(next);
      getStadiumAudio().setEnabled(next);
    });
  }, []);

  useEffect(() => {
    const stadium = getStadiumAudio();
    const frozen = syncToVideo && matchId ? isPlaybackFrozen(matchId) : false;
    stadium.setActive(enabled && !frozen);
    return () => { stadium.setActive(false); };
  }, [enabled, syncToVideo, matchId]);

  useEffect(() => {
    getStadiumAudio().setSpeaking(speaking);
  }, [speaking]);

  const unlockAudio = () => {
    getStadiumAudio().unlock();
    getStadiumAudio().setActive(enabled && !(syncToVideo && matchId && isPlaybackFrozen(matchId)));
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
      lastSfxKeyRef.current = '';
      pendingMomentRef.current = null;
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
    pendingMomentRef.current = { key: playKey, tag: latest.momentTag, excitement: latest.excitement };
    setText(latest.text);
    setVisible(true);
    if (timerRef.current) clearTimeout(timerRef.current);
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
      getStadiumAudio().setActive(false);
      return;
    }
    pausedByVideoRef.current = false;
    getStadiumAudio().setActive(true);
    audio.play().catch(() => setSpeaking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest, enabled, matchId, syncToVideo]);

  useEffect(() => {
    if (!syncToVideo || !matchId) return;
    const syncFreeze = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const frozen = isPlaybackFrozen(matchId);
      if (frozen) {
        getStadiumAudio().setActive(false);
        if (!audio.paused && !audio.ended) {
          pausedByVideoRef.current = true;
          audio.pause();
          setSpeaking(false);
        }
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      } else {
        getStadiumAudio().setActive(enabled);
        if (pausedByVideoRef.current && enabled && unlockedRef.current && latestAudioUrlRef.current && !audio.ended) {
          pausedByVideoRef.current = false;
          audio.play().catch(() => setSpeaking(false));
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            setVisible(false);
            setSpeaking(false);
          }, 15000);
        }
      }
    };
    return subscribeYtSync(matchId, syncFreeze);
  }, [matchId, syncToVideo, enabled]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    getStadiumAudio().dispose();
  }, []);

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
        onPlaying={() => {
          setSpeaking(true);
          const pending = pendingMomentRef.current;
          if (pending && pending.key !== lastSfxKeyRef.current) {
            lastSfxKeyRef.current = pending.key;
            getStadiumAudio().playMoment(pending.tag, pending.excitement);
          }
        }}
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

      <Commentator
        visible={visible}
        text={text}
        speaking={speaking}
        charId={charId}
        toonId={toonId}
        momentTag={latest?.momentTag}
      />

      {/* Popover grid to pick any of the 18 Meteonets Watch screen toons live */}
      {pickerOpen && (
        <div
          className={`fixed bottom-[54px] sm:bottom-[58px] left-2 right-2 sm:left-auto ${
            hasRightRail ? 'lg:right-[348px] xl:right-[380px]' : 'sm:right-2'
          } z-[60] sm:w-[390px] max-h-[58dvh] overflow-y-auto rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)]/95 backdrop-blur-xl p-3 shadow-[0_24px_60px_rgba(0,0,0,0.58)]`}
          role="dialog"
          aria-label="Choose Watch screen character"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[var(--gc-border)]">
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Watch Screen Toon</p>
              <p className="text-[11px] text-[var(--gc-text-3)] truncate">Meteonets · 18 characters</p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="min-h-[36px] px-3 rounded-lg text-[11.5px] font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] cursor-pointer shrink-0"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-3 min-[380px]:grid-cols-4 sm:grid-cols-6 gap-1.5">
            {TOON_IDS.map((id) => {
              const entry = TOONS[id];
              const active = toonId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchToon(id)}
                  aria-pressed={active}
                  title={entry.name}
                  className={`flex flex-col items-center gap-1 p-1.5 rounded-lg bg-[var(--gc-sunken)] meteo-brackets transition-colors cursor-pointer ${
                    active ? 'ring-1 ring-[var(--gc-brand)]/40' : 'hover:bg-[var(--gc-raised)]'
                  }`}
                  style={{ color: active ? entry.accent : 'var(--gc-border-strong)' }}
                >
                  <MeteonetsToon id={id} size={42} idle={active} />
                  <span className={`text-[10px] leading-none truncate max-w-full ${active ? 'text-[var(--gc-text)] font-semibold' : 'text-[var(--gc-text-2)]'}`}>
                    {entry.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!unlocked && (
        <div
          className={`fixed top-[60px] left-0 ${
            hasRightRail ? 'right-0 lg:right-[340px] xl:right-[372px]' : 'right-0'
          } flex justify-center z-50 px-4 pointer-events-none`}
        >
          <button
            type="button"
            onClick={unlockAudio}
            className="pointer-events-auto flex items-center gap-2 bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] active:scale-95 text-[var(--gc-brand-on)] text-xs font-bold px-4 min-h-[40px] rounded-full border border-black/15 transition-transform whitespace-nowrap"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', letterSpacing: '.04em' }}
          >
            Tap to enable commentary
          </button>
        </div>
      )}

      {/* Broadcast lower-third ticker — voice pair (2) + Meteonets character picker (18) */}
      <div
        className={`fixed bottom-0 left-0 ${
          hasRightRail ? 'right-0 lg:right-[340px] xl:right-[372px]' : 'right-0'
        } z-50 pointer-events-none`}
        style={{
          transform: visible ? 'translateY(0)' : 'translateY(100%)',
          transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div className="bg-[var(--gc-sunken)]/95 border-t border-[var(--gc-border-strong)] backdrop-blur-md">
          <div className="flex items-center max-w-full overflow-hidden min-h-[48px]">
            {/* Voice bug */}
            <div className="flex-shrink-0 flex items-center bg-[var(--gc-brand)] text-[var(--gc-brand-on)] px-2 sm:px-3.5 py-2.5 self-stretch">
              <span
                className="text-[10.5px] sm:text-[11px] uppercase tracking-[.05em] leading-none font-bold whitespace-nowrap"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                {cast.bug}
              </span>
            </div>

            {/* Commentary text */}
            <div className="flex-1 overflow-hidden px-2 sm:px-4 py-2 flex items-center min-w-0">
              <p className="text-[var(--gc-text)] text-[11.5px] sm:text-[13.5px] font-medium leading-snug line-clamp-2 sm:line-clamp-1">
                {text}
              </p>
            </div>

            {/* Right controls: SFX toggle + 2 voices + 18-toon picker trigger */}
            <div className="flex-shrink-0 flex items-center gap-1 px-1.5 sm:px-3 self-stretch pointer-events-auto">
              <button
                type="button"
                onClick={toggleSfx}
                aria-pressed={sfxEnabled}
                aria-label={sfxEnabled ? 'Mute stadium ambience and SFX' : 'Enable stadium ambience and SFX'}
                title={sfxEnabled ? 'Stadium Ambience & SFX: On (click to mute)' : 'Stadium Ambience & SFX: Muted (click to enable)'}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-md border transition-colors cursor-pointer shrink-0 ${
                  sfxEnabled
                    ? 'border-[var(--gc-border-strong)] bg-[var(--gc-surface)] text-[var(--gc-brand)] hover:bg-[var(--gc-raised)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-surface)]/70 text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                }`}
              >
                {sfxEnabled ? (
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </button>

              <div className="flex items-center bg-[var(--gc-surface)] rounded-md p-0.5 border border-[var(--gc-border)]">
                {CAST_IDS.map((id) => {
                  const entry = CAST[id];
                  const active = charId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => switchVoice(id)}
                      aria-pressed={active}
                      title={`Voice: ${entry.name} (${entry.voiceLabel})`}
                      className={`px-1.5 sm:px-2 min-h-[28px] rounded text-[10.5px] sm:text-[11px] font-semibold leading-none transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                          : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {entry.name}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen((o) => !o)}
                aria-expanded={pickerOpen}
                title={`Change Watch character (${activeToon.name})`}
                className="inline-flex items-center gap-1 px-1 sm:pl-1 sm:pr-2 min-h-[34px] rounded-md border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] transition-colors cursor-pointer shrink-0"
              >
                <MeteonetsToon id={toonId} size={26} speaking={speaking} />
                <span className="hidden md:inline text-[11px] font-medium text-[var(--gc-text)] whitespace-nowrap">
                  {activeToon.name}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
