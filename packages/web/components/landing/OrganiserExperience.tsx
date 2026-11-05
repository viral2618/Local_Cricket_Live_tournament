import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/Reveal';

/* Organiser experience — the match desk preview reads like the real admin
   console surface: cameras with statuses, invite link, scoring strip, ad
   slot, report export. Ochre is the section accent. */
const CAPABILITIES = [
  'Create matches',
  'Configure streaming',
  'Invite camera operators',
  'Run the scoring desk',
  'Manage squads',
  'Upload ads',
  'Export Excel reports',
];

export default function OrganiserExperience() {
  return (
    <section id="organisers" className="gcl-section gcl-section--surface">
      <div className="gcl-container grid gap-12 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5">
          <Reveal>
            <p className="gcl-eyebrow gcl-eyebrow--ochre">For organisers</p>
            <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
              Run the show from one desk.
            </h2>
            <p className="gcl-body mt-5 max-w-[48ch]">
              Fixtures, squads, cameras, live scoring and the ads that keep the
              ground funded — the whole match day in a single console, on the
              same phone you already carry.
            </p>
            <ul className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 max-w-[480px]">
              {CAPABILITIES.map((c, i) => (
                <li key={c} className="flex items-center gap-3" style={{ animationDelay: `${i * 60}ms` }}>
                  <span
                    className="w-[22px] h-[22px] grid place-items-center rounded-full border shrink-0"
                    style={{ background: 'rgba(255, 197, 61, 0.12)', borderColor: 'var(--gcl-ochre)', color: 'var(--gcl-ochre)' }}
                  >
                    <svg className="gc-draw" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2 6.2 5 9l5-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="text-[13.5px] font-medium text-[var(--gcl-text-2)]">{c}</span>
                </li>
              ))}
            </ul>
            <Link href="/login" className="gcl-btn gcl-btn--ochre mt-8 group">
              <span>Become an organiser</span>
              <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1">
                <Icon name="arrowR" size={16} strokeWidth={2.25} />
              </span>
            </Link>
          </Reveal>
        </div>

        <div className="lg:col-span-7">
          <Reveal delay={140}>
            <div className="gcl-desk">
              <div className="gcl-desk__head">
                <span>GullyCast desk</span>
                <span>Matchday 07</span>
              </div>

              <div className="gcl-desk__row">
                <span className="gcl-meta shrink-0" style={{ letterSpacing: '0.1em' }}>Cam 01</span>
                <span className="gcl-meta truncate" style={{ color: 'var(--gcl-text-2)' }}>Boundary</span>
                <span className="grow" />
                <span className="gcl-status gcl-status--live"><i className="gc-live-dot" style={{ width: 5, height: 5 }} />Live</span>
              </div>
              <div className="gcl-desk__row">
                <span className="gcl-meta shrink-0" style={{ letterSpacing: '0.1em' }}>Cam 02</span>
                <span className="gcl-meta truncate" style={{ color: 'var(--gcl-text-2)' }}>Striker end</span>
                <span className="grow" />
                <span className="gcl-status gcl-status--idle">Idle</span>
              </div>
              <div className="gcl-desk__row">
                <span className="gcl-meta shrink-0" style={{ letterSpacing: '0.1em' }}>Cam 03</span>
                <span className="gcl-meta truncate" style={{ color: 'var(--gcl-text-2)' }}>Invite sent</span>
                <span className="grow" />
                <span className="gcl-status gcl-status--ok">24h link</span>
              </div>

              <div className="gcl-desk__row">
                <span className="gcl-bug grow" aria-label="Scoring console preview">
                  <span className="gcl-bug__live"><i />LIVE</span>
                  <span className="gcl-bug__score">141<span style={{ opacity: 0.55 }}>/4</span></span>
                  <span className="gcl-meta">16.4 ov</span>
                  <span className="grow" />
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <i className="gcl-ball">1</i>
                    <i className="gcl-ball gcl-ball--dot">0</i>
                    <i className="gcl-ball gcl-ball--4">4</i>
                  </span>
                </span>
              </div>

              <p className="gcl-adslot">Sponsor banner — runs through every over</p>

              <div className="gcl-desk__row">
                <span className="gcl-meta truncate" style={{ fontFamily: 'var(--font-gc-mono), monospace' }}>
                  MATCH_REPORT.XLSX
                </span>
                <span className="grow" />
                <span className="gcl-status gcl-status--ok"><Icon name="download" size={10} />Exported</span>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
