import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/Reveal';

/* Turf discovery — a stylised CSS map teaser. The real interactive map
   stays on /turfs; this is only the doorway to it. */
const PINS = [
  { label: 'TURF 01', dist: '1.1 KM', cls: 'gcl-pin--turf', left: '16%', top: '56%' },
  { label: 'TURF 02', dist: '2.4 KM', cls: '', left: '43%', top: '26%' },
  { label: 'TURF 03', dist: '3.0 KM', cls: 'gcl-pin--turf', left: '66%', top: '62%' },
  { label: 'TURF 04', dist: '4.2 KM', cls: '', left: '84%', top: '34%' },
];

export default function TurfDiscovery() {
  return (
    <section className="gcl-section">
      <div className="gcl-container grid gap-12 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5 order-2 lg:order-1">
          <Reveal>
            <p className="gcl-eyebrow gcl-eyebrow--turf">Turf discovery</p>
            <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
              Your next game is closer than you think.
            </h2>
            <p className="gcl-body mt-5 max-w-[46ch]">
              Turfs, box-cricket grounds and net sessions around you — floodlights,
              parking and prices on one map, with directions.
            </p>
            <Link href="/turfs" className="gcl-btn gcl-btn--ghost group mt-8">
              <Icon name="pin" size={16} />
              <span>Open the turf map</span>
              <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1">
                <Icon name="arrowR" size={15} strokeWidth={2.25} />
              </span>
            </Link>
          </Reveal>
        </div>

        <div className="lg:col-span-7 order-1 lg:order-2">
          <Reveal delay={140}>
            <div className="gcl-map" style={{ aspectRatio: '16 / 10' }}>
              <span className="gcl-map__block" style={{ left: '8%', top: '16%', width: '18%', height: '22%' }} aria-hidden="true" />
              <span className="gcl-map__block" style={{ left: '30%', top: '48%', width: '24%', height: '18%' }} aria-hidden="true" />
              <span className="gcl-map__block" style={{ left: '60%', top: '10%', width: '16%', height: '20%' }} aria-hidden="true" />
              <span className="gcl-map__block" style={{ left: '78%', top: '52%', width: '14%', height: '16%' }} aria-hidden="true" />
              {PINS.map((p) => (
                <span key={p.label} className={`gcl-pin ${p.cls}`} style={{ left: p.left, top: p.top }}>
                  <i /><span>{p.label} · {p.dist}</span>
                </span>
              ))}
              <span className="gcl-turf-chip absolute right-3 bottom-3 z-[2]">
                Floodlights · Nets · Parking
              </span>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
