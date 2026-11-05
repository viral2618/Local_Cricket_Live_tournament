import { Fragment } from 'react';
import { Icon } from '@/components/Icon';
import { Photo } from '@/components/Photo';
import { Reveal } from '@/components/Reveal';

/* The channel guide — six real capabilities, one artifact each.
   No icon-card grid: alternating editorial rows, the artifact does the talking. */

type GclBall = { label: string; cls: string };
const SCORING_BALLS: GclBall[] = [
  { label: '1', cls: '' },
  { label: '0', cls: 'gcl-ball--dot' },
  { label: '4', cls: 'gcl-ball--4' },
];

const CHAT: { name: string; text: string; me: boolean }[] = [
  { name: 'Sameer', text: 'who has the stream link', me: false },
  { name: 'Niraj', text: 'cover drive pe rockstar aaj', me: false },
  { name: 'You', text: 'wide hai wide, dekh', me: true },
];

const REPORT_ROWS: { k: string; v: string }[] = [
  { k: 'Overs', v: '32.0' },
  { k: 'Wickets', v: '12' },
  { k: 'Extras', v: '14' },
  { k: 'Run rate', v: '7.1' },
];

function BallChips() {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {SCORING_BALLS.map((b) => (
        <i key={b.label} className={`gcl-ball ${b.cls}`}>{b.label}</i>
      ))}
    </span>
  );
}

function StreamingArt() {
  return (
    <div className="gcl-panel p-3 sm:p-4">
      <div className="gcl-cams-art">
        <div className="gcl-cam-tile gcl-cams-art__main" style={{ aspectRatio: '16 / 8' }}>
          <Photo photo="batWide" alt="Wide boundary camera view of a gully match" w={900} ratio="16/8" />
          <span className="gcl-cam-tile__tag">CAM 01 — BOUNDARY</span>
        </div>
        <div className="gcl-cam-tile" style={{ aspectRatio: '16 / 9' }}>
          <Photo photo="batCrowd" alt="Striker-end camera of the batter facing up" w={640} ratio="16/9" />
          <span className="gcl-cam-tile__tag">CAM 02 — STRIKER</span>
        </div>
        <div className="gcl-cam-tile" style={{ aspectRatio: '16 / 9' }}>
          <div className="gcl-cam-tile__add absolute inset-0" style={{ border: '1px dashed var(--gcl-border-strong)' }}>
            <span className="flex items-center gap-2"><Icon name="camera" size={14} />CAM 03 — ADD A PHONE</span>
          </div>
        </div>
      </div>
      <p className="gcl-invite">
        <Icon name="share" size={13} />
        <span className="truncate">CO-STREAMER LINK — EXPIRES IN 24H</span>
      </p>
    </div>
  );
}

function ScoringArt() {
  return (
    <div className="gcl-panel p-4 sm:p-5 max-w-[520px] w-full mx-auto lg:mx-0 flex flex-col gap-4">
      <div className="gcl-bug">
        <span className="gcl-bug__live"><i />LIVE</span>
        <span className="gcl-bug__score" aria-hidden="true">141<span style={{ opacity: 0.55 }}>/4</span></span>
        <span className="gcl-meta">16.4 ov</span>
        <span className="grow" />
        <BallChips />
      </div>
      <p className="gcl-meta">The score bug — updates after every ball</p>
    </div>
  );
}

function ReelArt() {
  return (
    <div className="gcl-poster">
      <div className="relative" style={{ aspectRatio: '16 / 8' }}>
        <Photo photo="batDive" alt="Fielder diving for a boundary catch" w={900} ratio="16/8" scrim="soft" />
        <span className="gcl-poster__tag">REEL · CLIP 14</span>
        <span className="gcl-poster__dur">0:06</span>
      </div>
      <div className="gcl-poster__caption">
        <span className="gcl-poster__label">Catch at deep, last over</span>
        <span className="gcl-poster__over">OVER 19.2</span>
      </div>
    </div>
  );
}

const TURF_PINS = [
  { label: 'TURF 01 · 1.1 KM', cls: 'gcl-pin--turf', left: '18%', top: '58%' },
  { label: 'TURF 02 · 2.4 KM', cls: '', left: '58%', top: '30%' },
  { label: 'TURF 03 · 3.0 KM', cls: 'gcl-pin--turf', left: '78%', top: '66%' },
];

function TurfArt() {
  return (
    <div className="gcl-map" style={{ aspectRatio: '16 / 10' }}>
      <span className="gcl-map__block" style={{ left: '10%', top: '14%', width: '22%', height: '20%' }} aria-hidden="true" />
      <span className="gcl-map__block" style={{ left: '48%', top: '52%', width: '18%', height: '16%' }} aria-hidden="true" />
      <span className="gcl-map__block" style={{ left: '74%', top: '12%', width: '14%', height: '24%' }} aria-hidden="true" />
      {TURF_PINS.map((p) => (
        <span key={p.label} className={`gcl-pin ${p.cls}`} style={{ left: p.left, top: p.top }}>
          <i /><span>{p.label}</span>
        </span>
      ))}
      <span className="gcl-turf-chip absolute left-3 bottom-3 z-[2]">4 turfs within 5 km</span>
    </div>
  );
}

function ChatArt() {
  return (
    <div className="gcl-panel p-4 max-w-[440px] w-full mx-auto lg:mx-0 flex flex-col gap-2.5">
      {CHAT.map((m) => (
        <div key={m.name} className={`gcl-chatmsg ${m.me ? 'gcl-chatmsg--me' : ''}`}>
          <span className="gcl-chatmsg__name">{m.name}</span>
          <span className="gcl-chatmsg__bubble">{m.text}</span>
        </div>
      ))}
      <p className="gcl-meta mt-1">Match chat — while the ball is in the air</p>
    </div>
  );
}

function ReportArt() {
  return (
    <div className="gcl-panel p-4 sm:p-5 max-w-[440px] w-full mx-auto lg:mx-0">
      <p className="gcl-meta">Match summary</p>
      <dl className="mt-2">
        {REPORT_ROWS.map((r) => (
          <Fragment key={r.k}>
            <div className="gcl-report-row">
              <dt>{r.k}</dt>
              <dd><b>{r.v}</b></dd>
            </div>
          </Fragment>
        ))}
      </dl>
      <div className="flex items-center justify-between gap-3 pt-3">
        <span className="truncate" style={{ fontFamily: 'var(--font-gc-mono), monospace', fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', color: 'var(--gcl-text-2)' }}>
          MATCH_REPORT.XLSX
        </span>
        <span className="gcl-chip-ochre"><Icon name="download" size={12} />EXPORT</span>
      </div>
    </div>
  );
}

type Feature = {
  num: string;
  title: string;
  text: string;
  art: React.ReactNode;
};

const FEATURES: Feature[] = [
  {
    num: '01',
    title: 'Live multi-camera streaming',
    text: 'Turn phones into broadcast cameras and invite co-streamers — cut between angles as the match turns.',
    art: <StreamingArt />,
  },
  {
    num: '02',
    title: 'Ball-by-ball scoring',
    text: 'Follow every run, wicket and over in real time.',
    art: <ScoringArt />,
  },
  {
    num: '03',
    title: 'Highlights and reels',
    text: 'Capture match moments and share compiled reels.',
    art: <ReelArt />,
  },
  {
    num: '04',
    title: 'Nearby turfs',
    text: 'Discover cricket venues through an interactive map.',
    art: <TurfArt />,
  },
  {
    num: '05',
    title: 'Live chat and challenges',
    text: 'Connect with fans, players and nearby teams.',
    art: <ChatArt />,
  },
  {
    num: '06',
    title: 'Match reports',
    text: 'Access match summaries and export reports.',
    art: <ReportArt />,
  },
];

export default function FeatureExperience() {
  return (
    <section id="features" className="gcl-section">
      <div className="gcl-container">
        <Reveal>
          <p className="gcl-eyebrow">What the ground gets</p>
          <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
            Six things, all before the first ball.
          </h2>
        </Reveal>

        <div className="gcl-features mt-10">
          {FEATURES.map((f, i) => (
            <article key={f.num} className={`gcl-feature ${i % 2 === 1 ? 'gcl-feature--flip' : ''}`}>
              <div className="gcl-feature__copy">
                <Reveal>
                  <span className="gcl-feature__num">{f.num}</span>
                  <h3 className="gcl-feature__title">{f.title}</h3>
                  <p className="gcl-feature__text">{f.text}</p>
                </Reveal>
              </div>
              <div className="gcl-feature__art">
                <Reveal delay={140}>{f.art}</Reveal>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
