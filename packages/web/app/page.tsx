'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Wordmark, Icon, type IconName } from '@/components/Icon';
import { Photo, type PhotoKey } from '@/components/Photo';
import { Reveal, useInView } from '@/components/Reveal';
import DemoScoreboard from '@/components/DemoScoreboard';
import { anim, useCountUp } from '@/lib/motion';

/* ------------------------------------------------------------------ data */

/* the demo viewfinder's cameras — real ground footage, three angles */
const CAMS = [
  { photo: 'batGully', label: 'MAIN' },
  { photo: 'batCrowd', label: 'STRIKER' },
  { photo: 'batWide', label: 'BOUNDARY' },
];

const TICKER = [
  'Ball-by-ball scores', 'Multi-camera streams', 'Live chat with fans',
  'Highlight reels', 'Turf booking', 'Free 24-hour pass',
];

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'activity', title: 'Ball-by-ball scores', text: 'Every run, wicket and over from your local ground — updated live, no refresh, no waiting.' },
  { icon: 'camera', title: 'Multi-camera streams', text: 'Two phones behind the boundary become a broadcast. Switch angles as the match turns.' },
  { icon: 'users', title: 'Live chat with the gully', text: 'Sledge, celebrate and settle debates with everyone watching the same ball.' },
];

const STEPS = [
  { n: '01', title: 'The ground sets up', text: 'An organiser creates the match and points a phone at the pitch. No hardware, no crew.' },
  { n: '02', title: 'The match goes live', text: 'Scores stream ball-by-ball and cameras switch like a real broadcast — 2 seconds behind reality.' },
  { n: '03', title: 'You watch, free', text: 'Every match is free for your first 24 hours. One sign-in unlocks it all after that.' },
];

const HIGHLIGHTS: { photo: PhotoKey; type: string; over: string; label: string; dur: string }[] = [
  { photo: 'batLoft', type: '6', over: '16.4 overs', label: 'Six, over deep square leg', dur: '0:04' },
  { photo: 'batDeliver', type: 'W', over: '15.3 overs', label: 'Wicket, bowled', dur: '0:09' },
  { photo: 'batNets', type: '4', over: '15.1 overs', label: 'Four, off the pads', dur: '0:04' },
  { photo: 'batDrive', type: '6', over: '13.2 overs', label: 'Six, straight', dur: '0:04' },
];

const FAQS = [
  { q: 'What do I get free?', a: 'Everything, for your first 24 hours — live streams, ball-by-ball scores, chat and highlights. No card, no commitment.' },
  { q: 'When do I need to sign in?', a: 'After your free day. One sign-in and the app is yours permanently — there is no payment wall.' },
  { q: 'How do streams reach me?', a: 'Organisers at the ground stream straight from phones over HLS. If the ground is offline, the score still ticks ball-by-ball.' },
  { q: 'Can I book a turf here too?', a: 'Yes — nearby turfs with floodlights, parking and nets are listed with prices and directions.' },
];

/* ------------------------------------------------------------------ bits */

function Stat({ val, label, delay }: { val: string; label: string; delay: number }) {
  const { ref, inView } = useInView<HTMLDivElement>(0.4);
  const shown = useCountUp(val, 1100, inView);
  return (
    <div ref={ref} className="text-center opacity-0 animate-fade-in" style={anim(delay)}>
      <p className="gc-score text-[38px] sm:text-[46px]" style={{ color: 'var(--gc-text)' }}>{shown}</p>
      <p className="text-[11.5px] uppercase tracking-[.12em] text-[var(--gc-text-3)] mt-1">{label}</p>
    </div>
  );
}

function SectionHead({ id, kicker, title, sub }: {
  id?: string; kicker?: string; title: string; sub?: string;
}) {
  return (
    <Reveal className="flex flex-col gap-2 mb-8 scroll-mt-20" >
      <div id={id} className="scroll-mt-20">
        {kicker && (
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[var(--gc-text-3)] mb-2">{kicker}</p>
        )}
        <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>{title}</h2>
        {sub && <p className="text-[14.5px] text-[var(--gc-text-2)] max-w-[54ch] mt-2">{sub}</p>}
      </div>
    </Reveal>
  );
}

/* ---------------------------------------------------------------- landing */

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
          <Link href="/login" className="text-[13.5px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">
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

      {/* ── hero ── */}
      <section className="relative mx-auto max-w-[1180px] px-4 sm:px-5 pt-12 pb-16 grid lg:grid-cols-[1.02fr_0.98fr] gap-12 lg:gap-6 items-center">
        {/* giant outlined wordmark behind everything — flat, typographic */}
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
            Free 24-hour pass &middot; no card needed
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
            Local cricket, streamed like the big league — ball-by-ball scores,
            multi-camera video and live chat, straight from the ground near you.
          </p>

          <div className="flex flex-wrap gap-3 opacity-0 animate-float-up" style={anim(210)}>
            <Link href="/login" className="gc-btn gc-btn--primary group" style={{ minHeight: 52, padding: '0 24px', fontSize: 16.5 }}>
              <span>Start free pass</span>
              <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                <Icon name="arrowR" size={18} strokeWidth={2.5} />
              </span>
            </Link>
            <Link href="/home" className="gc-btn gc-btn--secondary" style={{ minHeight: 52, padding: '0 24px', fontSize: 16.5 }}>
              <Icon name="play" size={16} />
              Explore the feed
            </Link>
          </div>

          <p className="text-[12.5px] text-[var(--gc-text-3)] opacity-0 animate-fade-in" style={anim(280)}>
            No card. No spam. One sign-in after your free day.
          </p>
        </div>

        {/* the product in motion — a live feed frame over real ground footage */}
        <div className="relative opacity-0 animate-float-up" style={anim(160)}>
          <div className="gc-card relative overflow-hidden">

            {/* viewfinder brackets — fixed to the frame, the feed cuts beneath */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-[10px] z-20">
              <i className="absolute left-0 top-0 w-4 h-4 border-l-2 border-t-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute right-0 top-0 w-4 h-4 border-r-2 border-t-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute left-0 bottom-0 w-4 h-4 border-l-2 border-b-2 border-[rgba(243,236,224,.5)]" />
              <i className="absolute right-0 bottom-0 w-4 h-4 border-r-2 border-b-2 border-[rgba(243,236,224,.5)]" />
            </span>

            {/* one camera cut = one keyed remount, so the fade reads like a broadcast cut */}
            <div key={cam} className="animate-fade-in relative">
              <Photo
                photo={CAMS[cam].photo}
                alt={`Gully cricket live — ${CAMS[cam].label.toLowerCase()} camera`}
                w={1280} h={880} ratio="16/11" scrim="soft" lazy={false}
              />

              {/* REC — burned into the feed */}
              <span className="absolute left-4 top-4 z-10 flex items-center gap-1.5 h-6 px-2 rounded-[6px] bg-[rgba(21,18,16,.72)] border border-[rgba(243,236,224,.25)]">
                <i className="gc-live-dot" style={{ width: 6, height: 6 }} />
                <span className="text-[10px] font-bold tracking-[.14em] text-[#f3ece0]">REC</span>
              </span>

              {/* camera switcher — cuts between real angles */}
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

              <DemoScoreboard />
            </div>
          </div>

          <span className="absolute -bottom-3 left-5 gc-badge gc-badge--ghost bg-[var(--gc-surface)]">
            <Icon name="eye" size={12} />Demo &middot; stream starts when the ground does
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
            and commentary desk the big stadiums get — for the price of a phone you already own.
          </p>
        </Reveal>
      </section>

      {/* ── features ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 pb-16">
        <SectionHead
          id="features"
          kicker="What you get"
          title="Everything a match needs"
          sub="Built for the way gully cricket actually happens — one phone, one ground, everyone watching."
        />
        <div className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 90}>
              <article className="gc-card p-5 h-full flex flex-col gap-3 transition-colors hover:border-[var(--gc-border-strong)] group">
                <span className="w-11 h-11 grid place-items-center rounded-[10px] bg-[var(--gc-brand-tint)] border border-[var(--gc-brand)] text-[var(--gc-live-ink)] transition-transform duration-200 group-hover:-translate-y-0.5">
                  <Icon name={f.icon} size={20} />
                </span>
                <h3 className="gc-h3">{f.title}</h3>
                <p className="text-[13.5px] leading-relaxed text-[var(--gc-text-2)]">{f.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── how it works ── */}
      <section className="border-y border-[var(--gc-border)] bg-[var(--gc-surface)]">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
          <SectionHead id="how" kicker="How it works" title="From the pitch to your screen" />
          <div className="grid gap-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 110}>
                <div className="flex flex-col gap-3 relative">
                  <span className="gc-score text-[52px] leading-none text-[var(--gc-ochre-ink)]">{s.n}</span>
                  <h3 className="gc-h3">{s.title}</h3>
                  <p className="text-[13.5px] leading-relaxed text-[var(--gc-text-2)]">{s.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── highlights preview ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
        <SectionHead
          kicker="Reels"
          title="Highlights worth replaying"
          sub="Every match cuts its own reel — fours, sixes and wickets, clipped and ready before the stumps are pulled."
        />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {HIGHLIGHTS.map((h, i) => (
            <Reveal key={h.over + h.type} delay={i * 80}>
              <article className="gc-card overflow-hidden group">
                <div className="relative">
                  <Photo photo={h.photo} w={420} ratio="16/9" scrim="soft" />
                  <span className="absolute inset-0 grid place-items-center">
                    <span className="w-9 h-9 rounded-full grid place-items-center bg-[rgba(21,18,16,.74)] border border-[rgba(243,236,224,.3)] text-[#f3ece0] transition-transform group-hover:scale-105">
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

      {/* ── stats band ── */}
      <section className="border-y border-[var(--gc-border)] bg-[var(--gc-surface)]">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-5 py-14 grid grid-cols-3 gap-6">
          <Stat val="50K+" label="Viewers" delay={0} />
          <Stat val="200+" label="Matches" delay={90} />
          <Stat val="4K" label="Quality" delay={180} />
        </div>
      </section>

      {/* ── organisers ── */}
      <section className="mx-auto max-w-[1180px] px-4 sm:px-5 py-16">
        <Reveal>
          <article className="gc-card overflow-hidden grid lg:grid-cols-[1fr_0.9fr]">
            <div className="p-6 sm:p-9 flex flex-col gap-4 justify-center">
              <span className="gc-badge gc-badge--ochre w-fit">Organiser access</span>
              <h2 className="gc-h1" style={{ fontSize: 'clamp(28px, 3.4vw, 42px)' }}>
                Run the show.<br /><span className="gc-chalk">Every ball.</span>
              </h2>
              <p className="text-[14px] text-[var(--gc-text-2)] max-w-[44ch]">
                One desk for the whole match day — schedule, cameras, score console and ad slots.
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
              {['Create & schedule matches', 'Run multi-camera streams', 'Control live scores', 'Manage advertisements'].map((f, i) => (
                <Reveal key={f} delay={120 + i * 70}>
                  <div className="flex items-center gap-3">
                    <span className="w-[22px] h-[22px] grid place-items-center rounded-full border shrink-0 bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]">
                      <svg className="gc-draw" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" style={{ animationDelay: `${200 + i * 90}ms` }}>
                        <path d="M2 6.2 5 9l5-6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <span className="text-[14px] text-[var(--gc-text-2)]">{f}</span>
                  </div>
                </Reveal>
              ))}
            </div>
          </article>
        </Reveal>
      </section>

      {/* ── FAQ ── */}
      <section className="mx-auto max-w-[760px] px-4 sm:px-5 pb-16">
        <SectionHead id="faq" kicker="FAQ" title="Questions, answered" />
        <div className="flex flex-col gap-3">
          {FAQS.map((f, i) => (
            <Reveal key={f.q} delay={i * 70}>
              <details className="gc-card group">
                <summary className="flex items-center justify-between gap-3 p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="text-[14.5px] font-semibold">{f.q}</span>
                  <Icon
                    name="chevD" size={16}
                    className="shrink-0 text-[var(--gc-text-3)] transition-transform duration-200 group-open:rotate-180"
                  />
                </summary>
                <p className="px-4 pb-4 text-[13.5px] leading-relaxed text-[var(--gc-text-2)]">{f.a}</p>
              </details>
            </Reveal>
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
              Start your free pass today. If the cricket is good, you will stay — that is the whole business model.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/login" className="gc-btn gc-btn--primary group" style={{ minHeight: 52, padding: '0 24px', fontSize: 16.5 }}>
                <span>Start free pass</span>
                <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                  <Icon name="arrowR" size={18} strokeWidth={2.5} />
                </span>
              </Link>
              <Link href="/home" className="gc-btn gc-btn--ghost" style={{ minHeight: 52, padding: '0 24px', fontSize: 16.5 }}>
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
              Your local cricket, your own broadcast. &copy; 2025 Gullycast.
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
