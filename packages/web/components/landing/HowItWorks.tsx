import { Reveal } from '@/components/Reveal';

const STEPS: { n: string; title: string; meta: string; text: string }[] = [
  {
    n: '01',
    title: 'Create your match.',
    meta: 'Organiser desk',
    text: 'Add the fixture and both squads, and the match opens with its own ground feed.', // setup, not hardware
  },
  {
    n: '02',
    title: 'Point a phone. Share one link.',
    meta: 'Cameras + co-streamers',
    text: 'Every phone at the ground becomes a camera. One link invites co-streamers to add their angle.', // invite links are real
  },
  {
    n: '03',
    title: 'Score live while fans watch.',
    meta: 'Console + one-tap clips',
    text: 'Ball-by-ball from the desk, chat from the gully, and highlight moments captured in one tap.', // capture is manual, not automatic
  },
];

/* How it works — editorial numbered steps on a connecting hairline. */
export default function HowItWorks() {
  return (
    <section id="how" className="gcl-section gcl-section--surface">
      <div className="gcl-container">
        <Reveal>
          <p className="gcl-eyebrow">From the pitch to your screen</p>
          <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
            Three moves. One broadcast.
          </h2>
        </Reveal>

        <div className="gcl-steps mt-12">
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 140}>
              <div className="gcl-step h-full">
                <div className="gcl-step__n">{s.n}</div>
                <p className="gcl-meta mt-4">{s.meta}</p>
                <h3 className="gcl-h2 mt-3" style={{ fontSize: 'clamp(21px, 2.2vw, 25px)' }}>{s.title}</h3>
                <p className="gcl-body mt-3" style={{ fontSize: 14.5 }}>{s.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
