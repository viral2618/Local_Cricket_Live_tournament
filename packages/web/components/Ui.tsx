/* ============================================================================
   GULLYCAST â€” UI kit
   Cards 12px, buttons 10px, chips fully round, video square to the screen
   edge. Elevation is a 1px border, never a shadow or glow.
   ========================================================================= */

'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { teamColor, teamInitials } from './Photo';
import { CricketArt, TeamDisc } from './CricketCover';
import { CornerFrost, SnowCap } from './WinterFrost';
import { ballChipText } from '@/lib/scoring';

/* ------------------------------------------------------------------ STATUS */

export type Status = 'live' | 'upcoming' | 'done';

/* Colour + dot + text. Never colour alone. */
export function StatusBadge({ status, showIcon = true }: { status: Status; showIcon?: boolean }) {
  const map = {
    live:     { label: 'Live',      cls: 'gc-badge--live',     Icon: null },
    upcoming: { label: 'Upcoming',  cls: 'gc-badge--upcoming', Icon: 'clock' },
    done:     { label: 'Completed', cls: 'gc-badge--done',     Icon: 'checkCircle' },
  } as const;
  const { label, cls, Icon: Ico } = map[status] ?? (map.upcoming as never);
  return (
    <span className={`gc-badge ${cls}`}>
      {status === 'live' ? <i className="gc-live-dot" /> : showIcon && Ico ? <Icon name={Ico as IconName} size={12} /> : null}
      {label}
    </span>
  );
}

const CHECK_SPARKS = [
  { x: '-14px', y: '-12px' },
  { x: '0px', y: '-18px' },
  { x: '15px', y: '-11px' },
  { x: '16px', y: '8px' },
  { x: '-15px', y: '9px' },
];

export function CompletionCheckmark({ size = 20, label = 'Match completed' }: { size?: number; label?: string }) {
  const stroke = size >= 24 ? 2.6 : 2.8;
  return (
    <span
      className="gc-complete-check"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      {CHECK_SPARKS.map((sp, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="gc-complete-check__spark"
          style={{
            ['--gc-sx' as string]: sp.x,
            ['--gc-sy' as string]: sp.y,
            animationDelay: `${220 + idx * 35}ms`,
          }}
        />
      ))}
      <svg
        width={Math.round(size * 0.62)}
        height={Math.round(size * 0.62)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path className="gc-complete-check__path" d="M5 13l4.2 4.2L19 7.5" />
      </svg>
    </span>
  );
}

/* Ball chip. dot grey, 1-3 sand, four green, six plum, wicket maroon,
   wide ochre, no-ball rust, free hit outlined. */
export function BallChip({ code, size = 'md', pop = false, label }: {
  code: string; size?: 'sm' | 'md' | 'lg'; pop?: boolean; label?: string;
}) {
  const k = String(code).toLowerCase();
  const tone =
    k === '6' ? 'gc-ball--6' :
    k === '4' ? 'gc-ball--4' :
    k === 'w' ? 'gc-ball--W' :
    k === 'wd' ? 'gc-ball--WD' :
    k === 'nb' ? 'gc-ball--NB' :
    k === '0' ? 'gc-ball--0' :
    k.startsWith('fh') ? 'gc-ball--FH' : 'gc-ball--run';

  const text =
    k === 'w' ? 'W' : k === 'wd' ? 'WD' : k === 'nb' ? 'NB' :
    k === '0' ? '\u00b7' : k.toUpperCase();

  const name =
    k === 'w' ? 'Wicket' : k === 'wd' ? 'Wide' : k === 'nb' ? 'No ball' :
    k === '4' ? 'Four' : k === '6' ? 'Six' : k === '0' ? 'Dot ball' :
    k.startsWith('fh') ? `Free hit, ${k.slice(3)} run` : `${k} run`;

  return (
    <span
      className={`gc-ball ${tone} gc-ball--${size} ${pop ? 'is-new' : ''}`}
      role="img"
      aria-label={label ?? name}
      title={name}
    >
      {text}
    </span>
  );
}

export function BallRow({ balls, size = 'md', popLast = false }: {
  balls: string[]; size?: 'sm' | 'md' | 'lg'; popLast?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {balls.map((b, i) => (
        <BallChip key={i} code={b} size={size} pop={popLast && i === balls.length - 1} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ BUTTON */

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'ochre' | 'destructive';

export function Button({
  children, variant = 'primary', icon, size = 'md', loading, disabled, block, className = '', ...rest
}: {
  children?: ReactNode;
  variant?: BtnVariant;
  icon?: IconName;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  block?: boolean;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className'>) {
  const pad = size === 'sm' ? 'min-h-[34px] px-3 text-[13px] rounded-[8px]'
    : size === 'lg' ? 'min-h-[50px] px-6 text-[16px]'
      : 'min-h-[44px] px-4 text-[14.5px]';
  const ico = size === 'sm' ? 15 : 18;

  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`gc-btn gc-btn--${variant} ${pad} ${block ? 'w-full' : ''} ${className}`}
    >
      {loading ? <span className="gc-spin" aria-hidden="true" /> : icon ? <Icon name={icon} size={ico} /> : null}
      <span>{children}</span>
    </button>
  );
}

/* -------------------------------------------------------------------- CHIP */

export function Chip({ children, on, dot, count, icon, variant, className = '', ...rest }: {
  children: ReactNode; on?: boolean; dot?: string; count?: number;
  icon?: IconName; variant?: Status;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      aria-pressed={on}
      className={`gc-chip ${variant ? `gc-chip--${variant}` : ''} ${on ? 'gc-chip--on' : ''} ${className}`}
    >
      {dot && <i className="inline-block w-[7px] h-[7px] rounded-full shrink-0" style={{ background: dot }} />}
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
      {count != null && <span className="gc-chip-n">{count}</span>}
    </button>
  );
}

export function Segmented<T extends string>({ items, value, onChange, label }: {
  items: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  /* thumb under the active tab; buttons sit above it */
  const idx = Math.max(0, items.findIndex((it) => it.value === value));
  const vars = { '--gc-seg-n': items.length || 1, '--gc-seg-i': idx } as React.CSSProperties;
  return (
    <div className="gc-seg" role="tablist" aria-label={label} style={vars}>
      <span className="gc-seg__thumb" aria-hidden="true" />
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={it.value === value}
          onClick={() => onChange(it.value)}
          className={it.value === value ? 'is-on' : ''}
        >
          {it.icon && <Icon name={it.icon} size={16} />}
          <span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label }: {
  on: boolean; onChange?: (v: boolean) => void; label: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange?.(!on)}
      className={`gc-toggle ${on ? 'is-on' : ''}`}
    />
  );
}

/* ------------------------------------------------------------------- INPUT */

export function Field({ label, error, hint, children, id }: {
  label: string; error?: string; hint?: string; children: ReactNode; id?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="gc-label" htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <span className="gc-err" id={id ? `${id}-e` : undefined}>
          <Icon name="alert" size={14} />
          <span>{error}</span>
        </span>
      ) : hint ? (
        <span className="gc-hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props;
  return <input {...rest} className={`gc-input ${className}`} />;
}

export function Select({ children, className = '', ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={`gc-input gc-select ${className}`}>
      {children}
    </select>
  );
}

/* 3-segment password strength */
export function PasswordStrength({ level, label }: { level: 0 | 1 | 2 | 3; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className={`gc-pw gc-pw--${level}`} aria-hidden="true">
        <i /><i /><i />
      </div>
      <div className="flex justify-between text-[12px] text-[var(--gc-text-3)]">
        <span key={label} className="animate-fade-in">{label}</span>
        <span>{level}/3</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ NOTICE */

export function Notice({ tone = 'neutral', icon = 'info', title, children }: {
  tone?: 'neutral' | 'ochre' | 'red' | 'green';
  icon?: IconName; title?: string; children: ReactNode;
}) {
  return (
    <div className={`gc-notice gc-notice--${tone} animate-slide-down`} role={tone === 'red' ? 'alert' : 'note'}>
      <Icon name={icon} size={18} />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ SKELETON */

export function Skeleton({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={`gc-skel ${className}`} style={style} aria-hidden="true" />;
}

/* Shaped like the match card it stands in for: status strip, two team
   rows, then the foot line. */
export function SkeletonCard() {
  return (
    <div className="gc-mc" aria-hidden="true">
      <div className="gc-mc__status">
        <Skeleton style={{ width: '40%', height: 12 }} />
      </div>
      <Skeleton style={{ height: 34 }} />
      <Skeleton style={{ height: 34, width: '85%', alignSelf: 'flex-end' }} />
      <div className="gc-mc__foot">
        <Skeleton style={{ width: '55%', height: 14 }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ EMPTY */

export function EmptyState({ art = 'ball', title, text, action, onAction }: {
  art?: IconName | 'draw' | 'stumps' | 'bat' | 'net';
  title: string;
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  const drawn = art === 'draw' || art === 'stumps' || art === 'bat' || art === 'net';

  return (
    <div className="gc-empty">
      {drawn ? (
        <CricketArt kind={art === 'draw' ? 'ball' : art} size={150} />
      ) : (
        <div className="gc-empty__art"><Icon name={art as IconName} size={54} /></div>
      )}
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <Button variant="secondary" size="sm" onClick={onAction}>{action}</Button>}
    </div>
  );
}

/* ------------------------------------------------------------------ LOADER */

/* The bowl-out from the reference loader, inline: a red ball is bowled,
   pitches once and flattens the stumps, over and over until the data
   lands. Used where a page is refetching and skeletons alone are too
   quiet. */
export function PitchLoader({ sm = false, text, sub }: {
  sm?: boolean; text?: string; sub?: string;
}) {
  return (
    <div className={`gc-load ${sm ? 'gc-load--sm' : ''}`} role="status" aria-live="polite">
      <div className="gc-load__pitch" aria-hidden="true">
        <span className="gc-load__ball" />
        <span className="gc-load__stumps"><i /><i /><i /><b /><b /></span>
      </div>
      {text && <p className="gc-load__text">{text}</p>}
      {sub && <small className="gc-load__sub">{sub}</small>}
    </div>
  );
}

/* --------------------------------------------------------------- MATCH CARD */

export type MatchCardData = {
  id: string;
  home: string;
  away: string;
  homeLogo?: string | null;
  awayLogo?: string | null;
  status: Status;
  venue?: string | null;
  /* scores, split per side so each row carries its own innings */
  homeScore?: string;   // "92/3"
  homeOvers?: string;   // "8 overs"
  awayScore?: string;
  awayOvers?: string;
  batting?: 'home' | 'away';  // who is at the crease right now (live)
  chasing?: boolean;          // second innings is under way (live)
  overTag?: string;           // "over 16.4" for the status strip
  viewers?: number;
  starts?: string;            // upcoming — "Sat, 10:00 pm"
  startsNote?: string;        // upcoming — "Tomorrow"
  lastBalls?: string[];
  chase?: string;             // "Need 36 off 20 balls"
  result?: string;            // done — "Mahakal won by 4 runs"
  doneNote?: string;          // done — "Yesterday" / "2 days ago" in the status strip
};

const MC_TONES: Record<string, string> = {
  '0': 'gc-mc__ball--0',
  '4': 'gc-mc__ball--4',
  '6': 'gc-mc__ball--6',
  W: 'gc-mc__ball--W',
  WD: 'gc-mc__ball--WD',
  NB: 'gc-mc__ball--NB',
};

/* FH-6 is still a six — read the run under the free hit */
function mcBallTone(code: string): string {
  return MC_TONES[code.startsWith('FH-') ? code.slice(3) : code] || '';
}

function McTeam({ name, logo, score, overs, note, dim, wide }: {
  name: string; logo?: string | null; score?: string; overs?: string;
  note?: string; dim?: boolean; wide?: boolean;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = Boolean(logo && !logoFailed);
  return (
    <div className={`gc-mc__team ${dim ? 'is-dim' : ''}`}>
      <span
        className={`gc-mc__crest ${showLogo ? 'gc-mc__crest--img' : ''}`}
        style={showLogo ? undefined : { background: dim ? 'var(--gc-text-3)' : teamColor(name) }}
        aria-hidden="true"
      >
        {showLogo ? (
          <img
            src={logo!}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
            onError={() => setLogoFailed(true)}
          />
        ) : (
          teamInitials(name)
        )}
      </span>
      <span className="gc-mc__name">{name}</span>
      <span className="gc-mc__scorecol">
        {score ? (
          <>
            <span className="gc-mc__score">{score}</span>
            {overs && <span className="gc-mc__overs">{overs}</span>}
          </>
        ) : note ? (
          <span className="gc-mc__overs">{note}</span>
        ) : null}
      </span>
    </div>
  );
}

/* One card, three states: a live match, a coming match and a finished
   match tell you different things. The winner stays bright, the other
   team goes dim. The whole card navigates through a stretched link; a
   real reminder button sits above it when one is wired. */
export function MatchCard({ match, href = '#', wide = false, action, secondary, onRemind, remindOn = false }: {
  match: MatchCardData;
  href?: string;
  wide?: boolean;
  action?: string;
  secondary?: { label: string; href: string };
  onRemind?: () => void;
  remindOn?: boolean;
}) {
  const live = match.status === 'live';
  const upcoming = match.status === 'upcoming';
  const done = match.status === 'done';

  /* who goes quiet: the non-striking side while play is on, the loser after */
  let dim: 'home' | 'away' | null = null;
  if (live && match.batting) dim = match.batting === 'home' ? 'away' : 'home';
  else if (done) {
    const hr = parseInt(match.homeScore ?? '', 0);
    const ar = parseInt(match.awayScore ?? '', 0);
    if (Number.isFinite(hr) && Number.isFinite(ar)) {
      if (hr > ar) dim = 'away';
      else if (ar > hr) dim = 'home';
    }
  }

  /* first innings: the side that hasn't walked in yet */
  const idleNote = live && match.batting && !match.chasing
    ? match.batting === 'home' ? 'away' : 'home'
    : null;

  const balls = (match.lastBalls ?? []).slice(-6);

  const act = action ?? (live ? 'Watch live' : done ? 'Scorecard' : 'View match');

  return (
    <article className={`gc-mc gc-frost-card ${wide ? 'gc-mc--wide' : ''}`}>
      <SnowCap variant={wide ? 'wide' : 'card'} sparkles={wide && live} drips={!wide} />
      <span className="gc-ice-drops" aria-hidden="true">
        <i className="gc-ice-bead gc-ice-bead--1" />
        <i className="gc-ice-bead gc-ice-bead--2" />
        <i className="gc-ice-bead gc-ice-bead--3" />
        {wide && <i className="gc-ice-bead gc-ice-bead--4" />}
        {wide && <i className="gc-ice-bead gc-ice-bead--5" />}
        <CornerFrost corner="tl" size={wide ? 62 : 46} />
        <CornerFrost corner="tr" size={wide ? 54 : 40} />
      </span>
      <Link href={href} className="gc-mc__sheet" aria-label={`${match.home} vs ${match.away}`} />

      <div className="gc-mc__status">
        {live ? (
          <span className="gc-mc__istatus">
            <i className="gc-live-dot" aria-hidden="true" />
            Live{match.overTag ? `, ${match.overTag}` : ''}
          </span>
        ) : upcoming ? (
          <span>Starts soon</span>
        ) : (
          <span>Finished</span>
        )}
        {!live && !upcoming && match.doneNote && (
          <span className="truncate">{match.doneNote}</span>
        )}
        {match.viewers != null && match.viewers > 0 && (
          <span className="gc-mc__watch">{match.viewers.toLocaleString()} watching</span>
        )}
      </div>

      {upcoming && match.starts && (
        <p className="gc-mc__when">
          {match.starts}
          {match.startsNote && <small>{match.startsNote}</small>}
        </p>
      )}

      <div className="min-w-0">
        <McTeam
          name={match.home}
          logo={match.homeLogo}
          score={match.homeScore}
          overs={match.homeOvers}
          note={idleNote === 'home' ? 'Yet to bat' : undefined}
          dim={dim === 'home'}
          wide={wide}
        />
        <McTeam
          name={match.away}
          logo={match.awayLogo}
          score={match.awayScore}
          overs={match.awayOvers}
          note={idleNote === 'away' ? 'Yet to bat' : undefined}
          dim={dim === 'away'}
          wide={wide}
        />
      </div>

      {done && match.result && <p className="gc-mc__result">{match.result}</p>}

      <div className={`gc-mc__foot ${wide && live ? 'gc-mc__foot--wide' : ''}`}>
        {wide && live ? (
          <>
            <div className="gc-mc__overwrap">
              <div className="gc-mc__over">
                {balls.map((b, i) => (
                  <span
                    key={`${i}-${b}`}
                    className={`gc-mc__ball ${mcBallTone(b)}`}
                    role="img"
                    aria-label={ballChipText(b)}
                    title={ballChipText(b)}
                  >
                    {ballChipText(b)}
                  </span>
                ))}
                {balls.length < 6 && (
                  <span className="gc-mc__ball gc-mc__ball--soon" aria-hidden="true">&middot;</span>
                )}
              </div>
              {match.chase && <p className="gc-mc__chase">{match.chase}</p>}
            </div>
            <span className="gc-mc__keep gc-mc__actions">
              {secondary && (
                <Link className="gc-mc__act" href={secondary.href}>{secondary.label}</Link>
              )}
              <Link className="gc-mc__act gc-mc__act--primary" href={href}>{act}</Link>
            </span>
          </>
        ) : (
          <>
            <span className="gc-mc__venue gc-truncate">{match.venue}</span>
            {onRemind ? (
              <span className="gc-mc__keep">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={remindOn ? 'check' : 'bell'}
                  aria-pressed={remindOn}
                  onClick={onRemind}
                >
                  {remindOn ? 'Reminder set' : 'Remind me'}
                </Button>
              </span>
            ) : (
              <span className="gc-mc__act">{act}</span>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/* --------------------------------------------------------------- SECTION HEAD */

export function SectionHead({ title, action, href = '#', pulse = false }: { title: string; action?: string; href?: string; pulse?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-6">
      <h2 className="gc-chalk gc-h2 flex items-center gap-2.5">
        {pulse && <span className="relative inline-flex w-2 h-2 shrink-0" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-[var(--gc-live)] animate-ping opacity-60" />
          <span className="relative w-2 h-2 rounded-full bg-[var(--gc-live)]" />
        </span>}
        {title}
      </h2>
      {action && (
        <Link href={href} className="gc-section-action">
          {action}<Icon name="chevR" size={15} />
        </Link>
      )}
    </div>
  );
}

export function Stitch({ className = '' }: { className?: string }) {
  return <div className={`gc-stitch ${className}`} aria-hidden="true" />;
}

/* Tally marks, for counts that feel like chalk on a wall */
export function Tally({ n }: { n: number }) {
  const cells = [];
  for (let g = 0; g < Math.floor(n / 5); g++) {
    cells.push(<i key={`g${g}`} />, <i key={`g${g}b`} />, <i key={`g${g}c`} />, <i key={`g${g}d`} />, <i key={`g${g}s`} className="gc-slash" />);
  }
  for (let i = 0; i < n % 5; i++) cells.push(<i key={`r${i}`} />);
  return <span className="gc-tally" aria-hidden="true">{cells}</span>;
}
