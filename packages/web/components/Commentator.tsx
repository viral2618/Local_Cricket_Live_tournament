'use client';
import { useEffect, useRef, useState } from 'react';
import { CAST, HairBack, HeadArt, type CastId } from '@/components/CommentatorCast';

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
    <g transform="translate(100 30)">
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
      mouthRef.current?.setAttribute('ry', (2 + amp * 9.4).toFixed(2));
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
      <svg width="124" height="176" viewBox="0 0 120 170" data-re={reaction} className="cmt-svg" role="presentation">
        {/* Shadow stays on the ground */}
        <ellipse cx="60" cy="164" rx="23" ry="4" fill="rgba(0,0,0,0.35)" />
        <g className="cmt-body" style={{ transformBox: 'view-box', transformOrigin: '60px 163px' }}>
          <HairBack c={c} />

          {/* Legs + shoes */}
          <rect x="50" y="126" width="9" height="25" rx="4" fill={c.dark} />
          <rect x="61" y="126" width="9" height="25" rx="4" fill={c.dark} />
          <rect x="45" y="148" width="18" height="8" rx="4" fill="#eef2fa" />
          <rect x="60" y="148" width="18" height="8" rx="4" fill="#eef2fa" />
          <rect x="45" y="152.5" width="18" height="3" rx="1.5" fill={c.accent} opacity="0.85" />
          <rect x="60" y="152.5" width="18" height="3" rx="1.5" fill={c.accent} opacity="0.85" />

          {/* Torso + broadcast jersey collar */}
          <path d="M36 132 L36 105 C36 96 45 92 60 92 C75 92 84 96 84 105 L84 132 Z" fill={c.jersey} />
          <path d="M36 132 L36 120 C43 124 50 126 60 126 C70 126 77 124 84 120 L84 132 Z" fill="#000" opacity="0.16" />
          <path d="M48 92 L60 107 L72 92 L67 91 L60 100 L53 91 Z" fill={c.jerseyAlt} />
          <path d="M48 92 L60 107 L72 92" stroke={c.accent} strokeOpacity="0.55" strokeWidth="1.2" fill="none" />
          <circle cx="70" cy="113" r="3.4" fill={c.accent} opacity="0.9" />

          {/* Left arm */}
          <g className="cmt-arm cmt-arm-l" style={{ transformBox: 'view-box', transformOrigin: '42px 104px' }}>
            <path d="M42 104 C34 110 30 119 30 128" stroke={c.skin} strokeWidth="7" fill="none" strokeLinecap="round" />
            <circle cx="30" cy="129" r="4.4" fill={c.skin} />
          </g>

          {/* Right arm + microphone */}
          <g className="cmt-arm cmt-arm-r" style={{ transformBox: 'view-box', transformOrigin: '78px 104px' }}>
            <path d="M78 104 C85 98 87 89 88 83" stroke={c.skin} strokeWidth="7" fill="none" strokeLinecap="round" />
            <circle cx="88" cy="81" r="4.4" fill={c.skin} />
            <rect x="88" y="63" width="6" height="18" rx="3" fill="#39312c" />
            <ellipse cx="91" cy="59" rx="6.6" ry="8.2" fill="#4a4047" />
            <ellipse cx="89.2" cy="56.4" rx="2.2" ry="3" fill="#6b5f66" />
            <rect x="90.4" y="63" width="1.4" height="17" rx="0.7" fill={c.accent} opacity="0.6" />
          </g>

          {/* Head — same portrait as the picker card */}
          <g
            ref={headRef}
            className="cmt-head"
            style={{ transformBox: 'view-box', transformOrigin: '60px 88px', transition: 'transform 80ms linear' }}
          >
            <HeadArt c={c} mouthRef={mouthRef} animated />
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
