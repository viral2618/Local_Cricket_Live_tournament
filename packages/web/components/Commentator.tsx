'use client';
import { useEffect, useRef, useState } from 'react';
import { CAST, type CastId } from '@/components/CommentatorCast';

type Reaction = 'idle' | 'talk' | 'celebrate' | 'big' | 'shock';

interface Props {
  visible: boolean;
  text: string;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  audioSrc: string;
  charId?: string;
}

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Broadcast phrasing straight from the commentary prompt — match keywords
function detectReaction(text: string): Reaction {
  if (/\bwicket|out |caught|bowled|lbw|stumped|review|appeal/i.test(text)) return 'shock';
  if (/\bsix|maximum|over the ropes|massive|cleared/i.test(text)) return 'big';
  if (/\bfour|boundary|cracks|pierces/i.test(text)) return 'celebrate';
  return 'talk';
}

// Mouth flapping when the real envelope is unavailable — still feels alive
function pseudoAmp(t: number): number {
  const gate = Math.sin(t * 2.1 + 1.3) > -0.35 ? 1 : 0.08;
  return gate * (0.2 + 0.62 * Math.abs(Math.sin(t * 8.7) * Math.sin(t * 3.1 + 2)));
}

/* moment badge — 6!/4!/W! caption near head, reaction ke saath pop up */
function Burst({ label, bg, ink = '#fff' }: { label: string; bg: string; ink?: string }) {
  return (
    <g transform="translate(86 22)">
      <rect x="-15" y="-11" width="34" height="22" rx="11" fill={bg} opacity="0.95" />
      <text
        x="2"
        y="5.5"
        textAnchor="middle"
        fontSize="13"
        fontWeight="900"
        fill={ink}
        style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
      >
        {label}
      </text>
    </g>
  );
}

// Precompute a 46ms-step RMS envelope from the MP3 — no MediaElementSource,
// so playback stays through the browser and nothing gets CORS-tainted
async function buildEnvelope(url: string, ac: AudioContext): Promise<number[] | null> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) return null;
  const ab = await res.arrayBuffer();
  const buf = await ac.decodeAudioData(ab);
  const ch = buf.getChannelData(0);
  const block = Math.max(1, Math.floor(buf.sampleRate * 0.046));
  const blocks = Math.ceil(ch.length / block);
  const env = new Array<number>(blocks);
  let max = 1e-6;
  for (let i = 0; i < blocks; i++) {
    const start = i * block;
    const end = Math.min(start + block, ch.length);
    let sum = 0;
    for (let j = start; j < end; j++) sum += ch[j] * ch[j];
    const rms = Math.sqrt(sum / (end - start));
    env[i] = rms;
    if (rms > max) max = rms;
  }
  for (let i = 0; i < blocks; i++) env[i] = Math.min(1, Math.pow(env[i] / max, 0.7));
  return env;
}

export default function Commentator({ visible, text, audioRef, audioSrc, charId = 'virat' }: Props) {
  const c = CAST[(charId as CastId)] ?? CAST.virat;
  const [reaction, setReaction] = useState<Reaction>('idle');
  const mouthRef = useRef<SVGEllipseElement | null>(null);
  const headRef = useRef<SVGGElement | null>(null);
  const envRef = useRef<number[] | null>(null);
  const envKeyRef = useRef('');
  const acRef = useRef<AudioContext | null>(null);
  const audioRefProp = audioRef;

  function context(): AudioContext {
    if (!acRef.current) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      acRef.current = new Ctor();
    }
    return acRef.current;
  }

  // Gesture per commentary line (4/6/W energy), settle back to talk
  useEffect(() => {
    if (!text) { setReaction('idle'); return; }
    const r = detectReaction(text);
    setReaction(r);
    const hold = r === 'big' ? 1700 : 1150;
    const t = setTimeout(() => setReaction('talk'), hold);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => { if (!visible) setReaction('idle'); }, [visible]);

  // Fetch + decode the exact audio the user hears; keyed by URL so voice switches re-pack
  useEffect(() => {
    if (!audioSrc || reduceMotion()) return;
    if (envKeyRef.current === audioSrc) return;
    envKeyRef.current = audioSrc;
    envRef.current = null;
    let dead = false;
    (async () => {
      try { const env = await buildEnvelope(audioSrc, context()); if (!dead) envRef.current = env; }
      catch { if (!dead) envRef.current = null; }
    })();
    return () => { dead = true; };
  }, [audioSrc]);

  // Drive mouth + head from envelope (audio.currentTime) or pseudo clock
  useEffect(() => {
    if (reduceMotion()) {
      mouthRef.current?.setAttribute('ry', '4.2');
      return;
    }
    let raf = 0;
    let amp = 0;
    const t0 = performance.now();
    const step = () => {
      let target = 0;
      if (visible) {
        const a = audioRefProp.current;
        const synced = !!(a && a.currentSrc && !a.paused && a.currentTime > 0.03 && envRef.current);
        if (synced) {
          const idx = Math.min(envRef.current!.length - 1, Math.floor(a!.currentTime / (a!.duration > 0 ? a!.duration / envRef.current!.length : 0.046)));
          target = envRef.current![idx] ?? 0;
        } else {
          target = pseudoAmp((performance.now() - t0) / 1000);
        }
      }
      amp += (target - amp) * (target > amp ? 0.55 : 0.22);
      amp = Math.max(0, Math.min(1, amp));
      mouthRef.current?.setAttribute('ry', (2 + amp * 9.6).toFixed(2));
      headRef.current?.style.setProperty('transform', `translateY(${(-amp * 1.8).toFixed(2)}px)`);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visible, audioSrc, text, audioRefProp]);

  return (
    <div
      aria-hidden="true"
      className={`fixed z-[45] bottom-[64px] left-1.5 sm:left-3 pointer-events-none select-none transition-all duration-500 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      }`}
    >
      <svg width="108" height="146" viewBox="0 0 110 146" data-re={reaction} className="cmt-svg" role="presentation">
        {/* Shadow stays on the ground */}
        <ellipse cx="55" cy="141" rx="24" ry="4" fill="rgba(0,0,0,0.35)" />
        <g className="cmt-body" style={{ transformBox: 'view-box', transformOrigin: '55px 140px' }}>
          {/* Legs + shoes */}
          <rect x="44" y="110" width="8" height="16" rx="3" fill={c.dark} />
          <rect x="58" y="110" width="8" height="16" rx="3" fill={c.dark} />
          <rect x="40" y="124" width="14" height="7" rx="3.5" fill="#efe6da" />
          <rect x="56" y="124" width="14" height="7" rx="3.5" fill="#efe6da" />
          {/* Torso */}
          <rect x="36" y="84" width="38" height="32" rx="11" fill={c.jersey} />
          <rect x="47" y="97" width="16" height="7" rx="3.5" fill={c.jerseyAlt} opacity="0.55" />
          {/* Left arm */}
          <g className="cmt-arm cmt-arm-l" style={{ transformBox: 'view-box', transformOrigin: '40px 90px' }}>
            <path d="M40 90 C 31 96 27 103 27 112" stroke={c.skin} strokeWidth="6" fill="none" strokeLinecap="round" />
            <circle cx="27" cy="113" r="4.2" fill={c.skin} />
          </g>
          {/* Right arm + mic */}
          <g className="cmt-arm cmt-arm-r" style={{ transformBox: 'view-box', transformOrigin: '70px 90px' }}>
            <path d="M70 90 C 76 84 77 78 76 71" stroke={c.skin} strokeWidth="6" fill="none" strokeLinecap="round" />
            <circle cx="76" cy="70" r="4" fill={c.skin} />
            <rect x="73" y="54" width="6" height="16" rx="3" fill="#39312c" />
            <ellipse cx="76" cy="51" rx="6.5" ry="8" fill="#4a4047" />
            <ellipse cx="74.4" cy="48.6" rx="2.2" ry="3" fill="#6b5f66" />
          </g>
          {/* Head */}
          <g ref={headRef} className="cmt-head" style={{ transformBox: 'view-box', transformOrigin: '55px 84px', transition: 'transform 80ms linear' }}>
            {c.longHair && (
              <path d="M35 52 C 31 20 79 20 75 52 L 75 62 L 69 62 L 69 40 L 41 40 L 41 62 L 35 62 Z" fill={c.dark} />
            )}
            <rect x="50" y="76" width="10" height="10" rx="4" fill={c.skinShade} />
            <circle cx="38" cy="50" r="3.4" fill={c.skinShade} />
            <rect x="38" y="28" width="34" height="38" rx="15" fill={c.skin} />
            {/* Cap ya hair — character ka signature */}
            {c.capKind !== 'none' && (
              <>
                <path d="M36 38 C 36 23 74 23 74 38 L 74 40 L 36 40 Z" fill={c.cap} />
                {c.capKind === 'cap' && (
                  <>
                    <rect x="31" y="37" width="17" height="5" rx="2.5" fill="#000" opacity="0.22" />
                    <circle cx="55" cy="26" r="2.6" fill={c.cap} />
                    <circle cx="55" cy="26" r="2.6" fill="#000" opacity="0.18" />
                  </>
                )}
              </>
            )}
            {/* Brows */}
            <g className="cmt-brow" style={{ transformBox: 'view-box', transformOrigin: '47px 45px', transition: 'transform 180ms ease' }}>
              <rect x="43" y="44" width="9" height="2.4" rx="1.2" fill={c.dark} transform="rotate(-5 47.5 45)" />
            </g>
            <g className="cmt-brow" style={{ transformBox: 'view-box', transformOrigin: '64px 45px', transition: 'transform 180ms ease' }}>
              <rect x="59" y="44" width="9" height="2.4" rx="1.2" fill={c.dark} transform="rotate(5 63.5 45)" />
            </g>
            {c.bindi && <circle cx="55" cy="47.4" r="1.2" fill="#8e2f4f" />}
            {/* cheek blush — face ko zinda look */}
            <ellipse cx="43" cy="57" rx="3" ry="1.8" fill="#d4744f" opacity="0.22" />
            <ellipse cx="67" cy="57" rx="3" ry="1.8" fill="#d4744f" opacity="0.22" />
            {/* Eyes — sclera ke saath wide read */}
            <g className="cmt-eyes" style={{ transformBox: 'view-box' }}>
              <ellipse cx="47.5" cy="52" rx="3.4" ry="3.6" fill="#fff" />
              <ellipse cx="62.5" cy="52" rx="3.4" ry="3.6" fill="#fff" />
              <circle cx="47.5" cy="52" r="2.5" fill="#221b18" />
              <circle cx="62.5" cy="52" r="2.5" fill="#221b18" />
              <circle cx="48.4" cy="51.1" r="0.8" fill="#fff" />
              <circle cx="63.4" cy="51.1" r="0.8" fill="#fff" />
            </g>
            {/* nose */}
            <ellipse cx="55" cy="53.4" rx="1.7" ry="2.6" fill={c.skinShade} opacity="0.55" />
            {c.glasses && (
              <g fill="rgba(255,255,255,0.10)" stroke={c.dark} strokeWidth="1.8">
                <circle cx="47.5" cy="52.4" r="5.2" />
                <circle cx="62.5" cy="52.4" r="5.2" />
                <line x1="52.7" y1="52.4" x2="57.3" y2="52.4" />
                <line x1="42.3" y1="51.6" x2="38.4" y2="50.4" />
                <line x1="67.7" y1="51.6" x2="71.6" y2="50.4" />
              </g>
            )}
            {/* Mouth — ry driven live */}
            <ellipse ref={mouthRef} cx="55" cy="59" rx="7" ry="2.2" fill="#3a2320" />
            <ellipse cx="55" cy="61.6" rx="3.2" ry="1.8" fill="#7b3f38" opacity="0.5" />
            {c.mustache && (
              <path d="M48.6 55.6 Q 55 59.4 61.4 55.6 Q 55 61.6 48.6 55.6 Z" fill={c.dark} />
            )}
            {c.beard && (
              <>
                <path d="M42 60.5 Q 55 68.5 68 60.5 L 68 63 Q 55 71.5 42 63 Z" fill={c.dark} />
                <rect x="38.6" y="54" width="3.4" height="10.5" rx="1.7" fill={c.dark} />
                <rect x="68" y="54" width="3.4" height="10.5" rx="1.7" fill={c.dark} />
              </>
            )}
            {c.earrings && (
              <>
                <circle cx="37" cy="54.4" r="1.4" fill="#e6b23c" />
                <circle cx="73" cy="54.4" r="1.4" fill="#e6b23c" />
              </>
            )}
          </g>
          {/* Moment badges — 6/4/W caption, reaction ke saath pop */}
          {reaction === 'big' && <Burst label="6!" bg="var(--gc-live)" />}
          {reaction === 'celebrate' && <Burst label="4!" bg="var(--gc-brand)" />}
          {reaction === 'shock' && <Burst label="W!" bg="var(--gc-ochre)" ink="#26201c" />}
        </g>
      </svg>
    </div>
  );
}
