'use client';
/* The landing page. The pitch: turn a gully match into a broadcast with
   nothing but the phones already at the ground. The hero is the one
   orchestrated moment on this page — everything below it stays quiet. */
import Link from 'next/link';
import { useState } from 'react';
import { Wordmark, Icon, type IconName } from '@/components/Icon';
import { Photo, type PhotoKey } from '@/components/Photo';
import { Reveal } from '@/components/Reveal';
import DemoScoreboard from '@/components/DemoScoreboard';
import { anim } from '@/lib/motion';

/* ------------------------------------------------------------------ data */

/* the demo feed's cameras — real ground footage, cut between live */
const CAMS = [
  { photo: 'batGully' as PhotoKey, label: 'MAIN' },
  { photo: 'batCrowd' as PhotoKey, label: 'STRIKER' },
  { photo: 'batWide' as PhotoKey, label: 'BOUNDARY' },
];

const TICKER = [
  'Ball-by-ball scores', 'Multi-camera streams', 'Live chat with fans',
  'Highlight reels', 'Turf booking', 'Free 24-hour pass',
];

/* the channel guide — one row per product surface, the right column plays
   back the real UI artifact so the feature is shown, not claimed */
const FEATURES: {
  icon: IconName; title: string; text: string;
  tag: 'balls' | 'cams' | 'gallery';
}[] = [
  {
    icon: 'activity', title: 'Ball-by-ball scores', tag: 'balls',
    text: 'Runs, wickets and overs land after every ball. No refresh, no waiting, no one texting the score to the group.',
  },
  {
    icon: 'camera', title: 'Your phones become cameras', tag: 'cams',
    text: 'A phone behind the boundary is a camera feed. Add as many as you hold, and cut between them as the match turns.',
  },
  {
    icon: 'users', title: 'Live chat with the gully', tag: 'gallery',
    text: 'Sledge, celebrate and settle the debate with everyone watching the same ball.',
  },
];

const STEPS = [
  { n: '01', title: 'The ground sets up', text: 'An organiser creates the match and points a phone at the pitch. No hardware, no crew.' },
  { n: '02', title: 'The match goes live', text: 'Scores, cameras and chat run like a real broadcast, roughly two seconds behind reality.' },
  { n: '03', title: 'You watch, free', text: 'Every match is free for your first 24 hours. One sign-in unlocks everything after that.' },
];

const HIGHLIGHTS: { photo: PhotoKey; type: string; over: string; label: string; dur: string }[] = [
  { photo: 'batLoft', type: '6', over: '16.4 overs', label: 'Six, over deep square leg', dur: '0:04' },
  { photo: 'batDeliver', type: 'W', over: '15.3 overs', label: 'Wicket, bowled', dur: '0:09' },
  { photo: 'batNets', type: '4', over: '15.1 overs', label: 'Four, off the pads', dur: '0:04' },
  { photo: 'batDrive', type: '6', over: '13.2 overs', label: 'Six, straight', dur: '0:04' },
];

/* a match-day gallery, tiny and honest about being a demo */
const GALLERY = [
  { me: false, name: 'Sameer', text: 'who has the stream link' },
  { me: false, name: 'Niraj', text: 'cover drive pe rockstar aaj' },
  { me: true, name: 'You', text: 'wide hai wide, dekh' },
  { me: false, name: 'Aftab', text: 'boundary camera chalu karo' },
  { me: false, name: 'Piyush', text: 'reel save ki, uncle ko bheja' },
];

const FAQS = [
  { q: 'What do I get free?', a: 'Everything, for your first 24 hours. Live streams, ball-by-ball scores, chat and highlights. No card, no commitment.' },
  { q: 'When do I need to sign in?', a: 'After your free day. One sign-in and the app is yours permanently. There is no payment wall.' },
  { q: 'How do streams reach me?', a: 'Organisers at the ground stream straight from phones over HLS. If the ground is offline, the score still ticks ball-by-ball.' },
  { q: 'Can I book a turf here too?', a: 'Yes. Nearby turfs with floodlights, parking and nets are listed with prices and directions.' },
];

/* ------------------------------------------------------------------ bits */

/* the scorer's vocabulary as ball chips */
function BallChips() {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {[
        { label: '1', cls: 'run' },
        { label: '4', cls: '4' },
        { label: '6', cls: '6' },
      ].map((b) => (
        <i key={b.cls} className={`gc-ball gc-ball--${b.cls} gc-ball--sm`}>{b.label}</i>
      ))}
    </span>
  );
}

/* camera slots, the feed's channel strip */
function CamPills() {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {['C1', 'C2', 'C3'].map((l, i) => (
        <i
          key={i}
          className="h-[22px] px-2 inline-flex items-center rounded-[6px] text-[9.5px] font-bold tracking-[.08em] border"
          style={
            i === 0
              ? { background: 'var(--gc-text)', color: 'var(--gc-bg)', borderColor: 'transparent' }
              : { background: 'var(--gc-raised)', color: 'var(--gc-text-2)', borderColor: 'var(--gc-border)' }
          }
        >
          {l}
        </i>
      ))}
    </span>
  );
}

/* two borrowed faces, the gallery's cohort */
function FaceRings() {
  return (
    <span className="flex items-center" aria-hidden="true">
      {[0, 1].map((i) => (
        <span
          key={i}
          className={`${i === 1 ? '-ml-2.5' : ''} w-8 h-8 grid place-items-center rounded-full border-2 font-anton text-[11px] tracking-[.02em]`}
          style={{
            background: i === 0 ? 'var(--gc-green-tint)' : 'var(--gc-ochre-tint)',
            color: i === 0 ? 'var(--gc-green-ink)' : 'var(--gc-ochre-ink)',
            borderColor: i === 0 ? 'var(--gc-green)' : 'var(--gc-ochre)',
            zIndex: 1 - i,
          }}
        >
          {i === 0 ? 'S' : 'A'}
        </span>
      ))}
    </span>
  );
}

function FeatureTag({ tag }: { tag: 'balls' | 'cams' | 'gallery' }) {
  if (tag === 'balls') return <BallChips />;
  if (tag === 'cams') return <CamPills />;
  return <FaceRings />;
}

export default function Landing() {
  const [cam, setCam] = useState(0);

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] overflow-x-clip">

      {/* ── top bar ── */}
      <header className="sticky top-0 z-40 h-14 border-b border-[var(--gc-border)] bg-[var(--gc-bg)]">
        <div className="mx-auto max-w-[1180px] h-full px-4 sm:px-5 flex items-center gap-4">
          <Wordmark size="md" />
          <nav className="hidden md:flex items-center gap-5 ml-6 text-[13.5px] text-[var(--gc-text-2)]">
            <a href="#features" className="hover:text-[var(--gc-text)] transition-colors">Features</a>
            <a href="#how" className="hover:text-[var(--gc-text)] transition-colors">How it works</a>
            <a href="#faq" className="hover:text-[var(--gc-text)] transition-colors">FAQ</a>
          </nav>
          <span className="grow" />
          <Link href="/login" className="text-[13.5px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors min-h-[44px] leading-[44px] hidden sm:block">
            Sign in
          </Link>
          <Link
            href="/login"
            className="gc-btn gc-btn--primary shrink-0"
            style={{ minHeight: 38, padding: '0 14px', fontSize: 13.5 }}
          >
            Start free
          </Link>
        </div>
      </header>

      {/* ── hero: the one orchestrated entrance on the page ── */}
      <section className="relative mx-auto max-w-[1180px] px-4 sm:px-5 pt-12 pb-16 grid lg:grid-cols-[1.02fr_0.98fr] gap-12 lg:gap-6 items-center">
        <span
          aria-hidden="true"
          className="gc-outline gc-score pointer-events-none select-none absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap"
          style={{ fontSize: 'clamp(90px, 16vw, 210px)', opacity: 0.5, letterSpacing: '.02em' }}
        >
          GULLYCAST
        </span>

        <div className="relative lg:z-10 flex flex-col gap-6">
          <span className="gc-badge gc-badge--live w-fit opacity-0 animate-float-up" style={anim(0)}>
            <i className="gc-live-dot" />
            Free 24-hour pass, no card needed
          </span>

          <h1
            className="uppercase leading-[0.94] opacity-0 animate-float-up [text-wrap:balance] lg:-mr-12"
            style={{
              ...anim(70),
              fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
              fontWeight: 700, fontSize: 'clamp(46px, 8vw, 106px)', letterSpacing: '.005em',
            }}
          >
            Your gully.<br /><span className="gc-outline-strong">Your broadcast.</span>
          </h1>

          <p className="text-[16px] leading-relaxed text-[var(--gc-text-2)] max-w-[46ch] opacity-0 animate-float-up" style={anim(140)}>
            Local cricket, streamed like the big league. Ball-by-ball scores,
            cameras from every phone at the ground, and live chat from the gully.
          </p>

          <div className="flex flex-wrap gap-3 opacity-0 animate-float-up" style={anim(210)}>
            <Link href="/login" className="gc-btn gc-btn--primary group" style={{ minHeight: 52, padding: '0 22px', fontSize: 16.5 }}>
              <span>Start free pass</span>
              <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                <Icon name="arrowR" size={18} strokeWidth={2.5} />
              </span>
            </Link>
            <Link href="/home" className="gc-btn gc-btn--secondary" style={{ minHeight: 52, padding: '0 22px', fontSize: 16.5 }}>
              <Icon name="play" size={16} />
              Watch a match
            </Link>
          </div>

          <p className="text-[12.5px] text-[var(--gc-text-3)] opacity-0 animate-fade-in" style={anim(270)}>
            No card. No spam. One sign-in after your free day.
          </p>
        </div>

        {/* the feed frame — lights up last, like a broadcast cutting to air */}
        <div className="relative opacity-0 animate-float-up" style={anim(320)}>
          <div className="gc-card relative overflow-hidden">

            {/* viewfinder brackets — fixed to the frame, the feed cuts beneath */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-[10px] z-20">
              <i className="absolute left-0 top-0 w-4 h-4 border-l-2 border-t-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute right-0 top-0 w-4 h-4 border-r-2 border-t-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute left-0 bottom-0 w-4 h-4 border-l-2 border-b-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute right-0 bottom-0 w-4 h-4 border-r-2 border-b-2 border-[rgba(243,236,224,.5)]" />
            </span>

            {/* one camera switch = one keyed mount, so the fade reads as a cut */}
            <div key={cam} className="animate-fade-in relative">
              <Photo
                photo={CAMS[cam].photo}
                alt={`Gully cricket from the ${CAMS[cam].label.toLowerCase()} camera`}
                w={1280} h={880} ratio="16/11" scrim="soft" lazy={false}
              />

              <span className="absolute left-4 top-4 z-10 flex items-center gap-1.5 h-6 px-2 rounded-[6px] bg-[rgba(21,18,16,.72)] border border-[rgba(243,236,224,.25)] animate-score-pill">
                <i className="gc-live-dot" style={{ width: 6, height: 6 }} />
                <span className="text-[10px] font-bold tracking-[.14em] text-[#f3ece0]">REC</span>
              </span>

              <span className="absolute right-4 top-4 z-10 flex gap-1.5">
                {CAMS.map((c, i) => (
                  <button
                    key={c.photo}
                    onClick={() => setCam(i)}
                    aria-pressed={i === cam}
                    aria-label={`Camera ${i + 1}: ${c.label.toLowerCase()}`}
                    className={`h-6 px-2 rounded-[6px] text-[10px] font-bold tracking-[.08em] border transition-colors ${
                      i === cam
                        ? 'bg-[rgba(243,236,224,.92)] text-[#151210] border-transparent'
                        : 'bg-[rgba(21,18,16,.72)] text-[rgba(243,236,224,.7)] border-[rgba(243,236,224,.25)] hover:text-[#f3ece0]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </span>
            </div>

            {/* the score bug lives outside the cut, so the over keeps ticking */}
            <div className="animate-fade-in" style={anim(620)}><DemoScoreboard /></div>
          </div>

          <span className="absolute -bottom-3 left-5 gc-badge gc-badge--ghost bg-[var(--gc-surface)]">
            <Icon name="eye" size={12} />Demo, goes live when the ground does
          </span>
        </div>
      </section>

      {/* ── ticker ── */}
      <div className="border-y border-[var(--gc-border)] bg-[var(--gc-surface)] overflow-hidden py-3.5" aria-hidden="true">
        <div className="animate-ticker flex w-max items-center gap-10">
          {[...TICKER, ...TICKER, ...TICKER, ...TICKER].map((t, i) => (
            <span
              key={i}
              className="flex items-center gap-10 whitespace-nowrap text-[13px] uppercase tracking-[.18em] text-[var(--gc-text-3)]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600 }}
            >
              <Icon name="ball" size={13} />{t}
            </span>
          ))}
        </div>
      </div>

      {/* ── statement ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 py-20 text-center">
        <Reveal>
          <p
            className="leading-[1.06] [text-wrap:balance]"
            style={{
              fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
              fontWeight: 700, fontSize: 'clamp(32px, 5vw, 60px)',
            }}
          >
            No stadium. No budget.<br /><span className="gc-chalk">Still a broadcast.</span>
          </p>
        </Reveal>
        <Reveal delay={120}>
          <p className="text-[14.5px] text-[var(--gc-text-2)] max-w-[52ch] mx-auto mt-5">
            Gullycast gives your neighbourhood ground the same scoreboard, cameras
            and commentary desk a big stadium gets, for the price of a phone you already own.
          </p>
        </Reveal>
      </section>

      {/* ── the channel guide: what the product actually hands you ── */}
      <section id="features" className="mx-auto max-w-[1180px] px-4 sm:px-5 pb-16 scroll-mt-16">
        <Reveal>
          <div className="flex items-baseline justify-between gap-3 mb-8">
            <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>Everything a match needs</h2>
            <Link href="/home" className="gc-section-action hidden sm:inline-flex">See it live<Icon name="chevR" size={15} /></Link>
          </div>
        </Reveal>
        <div className="flex flex-col">
          {FEATURES.map((f, i) => (
            <Reveal key={f.tag} delay={i * 90}>
              <div className="grid grid-cols-[44px_1fr] sm:grid-cols-[44px_1fr_auto] items-center gap-x-5 border-b border-[var(--gc-border)] py-5">
                <span
                  className="w-11 h-11 grid place-items-center rounded-full border sm:justify-self-start justify-self-stretch bg-[var(--gc-live-tint)] border-[var(--gc-border-strong)] text-[var(--gc-live-ink)]"
                >
                  <Icon name={f.icon} size={20} />
                </span>
                <div className="flex flex-col gap-1 min-w-0">
                  <h3 className="gc-h2">{f.title}</h3>
                  <p className="text-[13.5px] leading-relaxed text-[var(--gc-text-2)] max-w-[62ch]">{f.text}</p>
                </div>
                <span className="hidden sm:grid place-items-center px-2">
                  <FeatureTag tag={f.tag} />
                </span>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── rundown sheet: setup to broadcast in three real steps ── */}
      <section id="how" className="border-y border-[var(--gc-border)] bg-[var(--gc-surface)] scroll-mt-14">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
          <Reveal>
            <h2 className="gc-h1 mb-10" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>From the pitch to your screen</h2>
          </Reveal>
          <div className="flex flex-col">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 110}>
                <div className="grid sm:grid-cols-[86px_240px_1fr] items-start gap-x-8 gap-y-1 border-b border-[var(--gc-border)] py-7 last:border-b-0">
                  <span className="gc-score text-[44px] leading-none text-[var(--gc-ochre-ink)]">{s.n}</span>
                  <h3 className="gc-h3 pt-2">{s.title}</h3>
                  <p className="text-[13.5px] leading-relaxed text-[var(--gc-text-2)] max-w-[58ch] pt-2.5">{s.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── reels: the product cuts every match, watch them here ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
        <Reveal>
          <div className="flex items-baseline justify-between gap-3 mb-8">
            <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>Highlights worth replaying</h2>
            <Link href="/home" className="gc-section-action hidden sm:inline-flex">Open the feed<Icon name="chevR" size={15} /></Link>
          </div>
        </Reveal>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {HIGHLIGHTS.map((h, i) => (
            <Reveal key={h.over + h.type} delay={i * 70}>
              <article className={`gc-card overflow-hidden ${i === 0 ? 'sm:col-span-2' : ''}`}>
                <div className="relative">
                  <Photo photo={h.photo} w={i === 0 ? 900 : 480} ratio="16/9" scrim="soft" />
                  <span className="absolute inset-0 grid place-items-center">
                    <span className="opacity-90 group-hover:opacity-100 w-9 h-9 rounded-full grid place-items-center bg-[rgba(21,18,16,.74)] border border-[rgba(243,236,224,.3)] text-[#f3ece0] transition-transform">
                      <Icon name="play" size={16} />
                    </span>
                  </span>
                  <span className="absolute right-2 bottom-2 gc-badge bg-[rgba(21,18,16,.8)] text-[#f3ece0] border border-[rgba(243,236,224,.2)]">
                    {h.dur}
                  </span>
                </div>
                <div className="p-3">
                  <div className="text-[13.5px] font-semibold gc-truncate">{h.label}</div>
                  <div className="text-[11.5px] text-[var(--gc-text-3)]">{h.over}</div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── the gallery tray: chat, wearing the product's own bubbles ── */}
      <section className="border-y border-[var(--gc-border)] bg-[var(--gc-surface)]">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16 grid lg:grid-cols-[1fr_0.9fr] gap-10 items-center">
          <Reveal>
            <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>The gully watches together</h2>
            <p className="text-[14.5px] text-[var(--gc-text-2)] max-w-[50ch] mt-4">
              Every match carries its own gallery. Talk while the ball is still in the air:
              one thread for the sixes, the wide calls and the umpire's life choices.
            </p>
          </Reveal>
          <Reveal delay={140}>
            <div className="gc-card p-5 flex flex-col gap-2.5 max-w-[520px] lg:ml-auto w-full">
              {GALLERY.map((m, i) => (
                <Reveal key={i} delay={200 + i * 90}>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold px-1 text-[var(--gc-text-3)]">{m.name}</span>
                    <div
                      className={`px-3 py-2 text-[14px] leading-[1.4] border w-fit max-w-full ${
                        m.me
                          ? 'self-end bg-[var(--gc-brand-press)] text-[#fff8f2] border-[var(--gc-brand-press)] rounded-[12px] rounded-tr-[4px]'
                          : 'bg-[var(--gc-raised)] text-[var(--gc-text)] border-[var(--gc-border)] rounded-[12px] rounded-tl-[4px]'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── organisers: the desk behind the broadcast ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
        <Reveal>
          <article className="gc-card overflow-hidden grid lg:grid-cols-[1fr_0.9fr]">
            <div className="p-6 sm:p-9 flex flex-col gap-4 justify-center">
              <span className="gc-badge gc-badge--ochre w-fit">Organiser access</span>
              <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>
                Run the show.<br /><span className="gc-chalk">Every ball.</span>
              </h2>
              <p className="text-[14px] text-[var(--gc-text-2)] max-w-[44ch]">
                One desk for the whole match day: schedule, cameras, score console and ad slots.
              </p>
              <Link
                href="/login"
                className="gc-btn gc-btn--ochre group w-fit"
                style={{ minHeight: 48, padding: '0 20px' }}
              >
                <Icon name="whistle" size={16} />
                <span>Become an organiser</span>
                <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                  <Icon name="arrowR" size={16} />
                </span>
              </Link>
            </div>
            <div className="border-t lg:border-t-0 lg:border-l border-[var(--gc-border)] bg-[var(--gc-sunken)] p-6 sm:p-9 flex flex-col justify-center gap-3.5">
              {['Create and schedule matches', 'Run multi-camera streams', 'Control live scores', 'Manage advertisements'].map((f, i) => (
                <div key={f} className="flex items-center gap-3">
                  <span className="w-[22px] h-[22px] grid place-items-center rounded-full border shrink-0 bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]">
                    <svg className="gc-draw" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" style={{ animationDelay: `${180 + i * 90}ms` }}>
                      <path d="M2 6.2 5 9l5-6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="text-[14px] text-[var(--gc-text-2)]">{f}</span>
                </div>
              ))}
            </div>
          </article>
        </Reveal>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="mx-auto max-w-[760px] px-4 sm:px-5 pb-16 scroll-mt-16">
        <Reveal>
          <h2 className="gc-h1 mb-8" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>Questions, answered</h2>
        </Reveal>
        <div className="flex flex-col gap-3">
          {FAQS.map((f) => (
            <details key={f.q} className="gc-card group">
              <summary className="flex items-center justify-between gap-3 p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="text-[14.5px] font-semibold">{f.q}</span>
                <Icon
                  name="chevD" size={16}
                  className="shrink-0 text-[var(--gc-text-3)] transition-transform duration-200 group-open:rotate-180"
                />
              </summary>
              <p className="px-4 pb-4 text-[13.5px] leading-relaxed text-[var(--gc-text-2)]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── final CTA ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 pb-20">
        <Reveal>
          <div className="gc-card relative overflow-hidden p-10 sm:p-14 text-center flex flex-col items-center gap-5">
            <span className="gc-stitch absolute top-0 left-0 right-0" aria-hidden="true" />
            <span className="gc-badge gc-badge--live w-fit"><i className="gc-live-dot" />Free for 24 hours</span>
            <h2
              className="leading-[1.04] [text-wrap:balance]"
              style={{
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 700, fontSize: 'clamp(30px, 4.4vw, 52px)',
              }}
            >
              Made for the ground,<br />not the boardroom.
            </h2>
            <p className="text-[14.5px] text-[var(--gc-text-2)] max-w-[46ch]">
              Start your free pass today. If the cricket is good, you will stay, and that is the whole business model.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/login" className="gc-btn gc-btn--primary group" style={{ minHeight: 52, padding: '0 22px', fontSize: 16.5 }}>
                <span>Start free pass</span>
                <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                  <Icon name="arrowR" size={18} strokeWidth={2.5} />
                </span>
              </Link>
              <Link href="/home" className="gc-btn gc-btn--ghost" style={{ minHeight: 52, padding: '0 22px', fontSize: 16.5 }}>
                Browse first
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── footer ── */}
      <footer className="border-t border-[var(--gc-border)] overflow-hidden">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-5 pt-10 pb-6 flex flex-col items-center gap-6">
          <span
            aria-hidden="true"
            className="gc-outline gc-score select-none leading-none text-center"
            style={{ fontSize: 'clamp(64px, 12vw, 150px)', letterSpacing: '.02em' }}
          >
            GULLYCAST
          </span>
          <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[var(--gc-border)]">
            <Wordmark size="sm" />
            <p className="text-[12px] text-[var(--gc-text-3)] text-center">
              Your local cricket, your own broadcast. &copy; 2026 Gullycast.
            </p>
            <div className="flex items-center gap-4 text-[12px] text-[var(--gc-text-3)]">
              <span className="hover:text-[var(--gc-text-2)] cursor-pointer transition-colors">Terms</span>
              <span className="hover:text-[var(--gc-text-2)] cursor-pointer transition-colors">Privacy</span>
              <Link href="/login" className="hover:text-[var(--gc-text-2)] transition-colors">Sign in</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
