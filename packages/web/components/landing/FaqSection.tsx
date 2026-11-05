'use client';
/* FAQ — accessible accordion (button + aria-expanded + animated grid rows).
   Content is preserved from the existing landing page, untouched claims. */
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/Reveal';

const FAQS: { q: string; a: string }[] = [
  {
    q: 'What do I get free?',
    a: 'Everything, for your first 24 hours. Live streams, ball-by-ball scores, chat and highlights. No card, no commitment.',
  },
  {
    q: 'When do I need to sign in?',
    a: 'After your free day. One sign-in and the app is yours permanently. There is no payment wall.',
  },
  {
    q: 'How do streams reach me?',
    a: 'Organisers at the ground stream straight from phones over HLS. If the ground is offline, the score still ticks ball-by-ball.',
  },
  {
    q: 'Can I book a turf here too?',
    a: 'Yes. Nearby turfs with floodlights, parking and nets are listed with prices and directions.',
  },
];

export default function FaqSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <section id="faq" className="gcl-section">
      <div className="gcl-container" style={{ maxWidth: 780 }}>
        <Reveal>
          <p className="gcl-eyebrow">Questions</p>
          <h2 className="gcl-h2 mt-5 mb-10" style={{ fontSize: 'clamp(30px, 4.2vw, 44px)' }}>
            Answered, plainly.
          </h2>
        </Reveal>

        <Reveal delay={120}>
          <div className="border-t" style={{ borderColor: 'var(--gcl-border)' }}>
            {FAQS.map((f, i) => {
              const open = openIdx === i;
              const panelId = `faq-panel-${i}`;
              const btnId = `faq-btn-${i}`;
              return (
                <div key={f.q} className="gcl-faq-item">
                  <button
                    type="button"
                    id={btnId}
                    className="gcl-faq-q"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setOpenIdx(open ? null : i)}
                  >
                    <span>{f.q}</span>
                    <span className="gcl-faq-icon" aria-hidden="true">
                      <Icon name="plus" size={13} strokeWidth={2.25} />
                    </span>
                  </button>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={btnId}
                    className="gcl-faq-a"
                    data-open={open}
                  >
                    <div className="gcl-faq-a__inner">
                      <p>{f.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
