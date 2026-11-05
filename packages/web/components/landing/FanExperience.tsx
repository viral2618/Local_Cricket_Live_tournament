import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { Photo } from '@/components/Photo';
import DemoScoreboard from '@/components/DemoScoreboard';
import { Reveal } from '@/components/Reveal';

/* Fan experience — the watch page, reconstructed honestly: stream + score
   bug + commentary strip + match chat. DemoScoreboard is the real reusable
   component from the hero, so the over keeps ticking here too. */
const CHAT = [
  { name: 'Sameer', text: 'who has the stream link', me: false },
  { name: 'Niraj', text: 'cover drive pe rockstar aaj', me: false },
  { name: 'You', text: 'wide hai wide, dekh', me: true },
  { name: 'Aftab', text: 'boundary camera chalu karo', me: false },
];

export default function FanExperience() {
  return (
    <section className="gcl-section">
      <div className="gcl-container grid gap-12 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5">
          <Reveal>
            <p className="gcl-eyebrow">The viewing side</p>
            <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
              Every run. Every wicket. Every moment.
            </h2>
            <p className="gcl-body mt-5 max-w-[46ch]">
              The watch page works like a broadcast, not a playlist — the stream
              up front, the score ticking in the bug, commentary on the strip
              and the gully arguing in chat.
            </p>
            <Link
              href="/home"
              className="mt-6 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--gcl-text-2)] hover:text-[var(--gcl-text)] transition-colors"
            >
              Open a live match
              <Icon name="arrowR" size={15} strokeWidth={2.25} />
            </Link>
          </Reveal>
        </div>

        {/* theatre + chat rail */}
        <div className="lg:col-span-7">
          <Reveal delay={140}>
            <div className="grid gap-4 md:grid-cols-[1.6fr_1fr]">
              <div>
                <div className="gcl-theatre">
                  <div className="gcl-theatre__bar">
                    <span className="flex items-center gap-2"><i className="gc-live-dot" />LIVE</span>
                    <span className="truncate">SECOND INNINGS</span>
                  </div>
                  {/* the score bug rides the bottom of the feed, like a real broadcast bug */}
                  <Photo
                    photo="batCrowd"
                    alt="Batter facing up in the second innings, keeper behind"
                    w={1100} ratio="16/10" scrim="bottom" lazy={false}
                  />
                  <DemoScoreboard />
                </div>
                <p className="gcl-comm-strip">
                  <Icon name="mic" size={12} />
                  COMMENTARY — SECOND STUMP MIC
                </p>
              </div>

              <div className="gcl-desk flex flex-col">
                <div className="gcl-desk__head">
                  <span>MATCH CHAT</span>
                  <span>{CHAT.length} IN ROOM</span>
                </div>
                <div className="flex flex-col gap-2.5 p-4 grow" style={{ minHeight: 220 }}>
                  {CHAT.map((m) => (
                    <div key={m.name} className={`gcl-chatmsg ${m.me ? 'gcl-chatmsg--me' : ''}`}>
                      <span className="gcl-chatmsg__name">{m.name}</span>
                      <span className="gcl-chatmsg__bubble">{m.text}</span>
                    </div>
                  ))}
                  <span className="grow" />
                  <Link
                    href="/home"
                    className="text-[12px] font-semibold inline-flex items-center gap-1.5"
                    style={{ fontFamily: 'var(--font-gc-mono), monospace', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gcl-brand-ink)' }}
                  >
                    Join the next match <Icon name="arrowR" size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
