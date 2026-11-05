/* ============================================================================
   GULLYCAST â€” UI kit
   Cards 12px, buttons 10px, chips fully round, video square to the screen
   edge. Elevation is a 1px border, never a shadow or glow.
   ========================================================================= */

'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { teamColor, teamInitials, type PhotoKey } from './Photo';
import { CricketArt, TeamDisc } from './CricketCover';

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
      className={`gc-btn gc-btn--${variant} ${pad} ${className}`}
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

export function SkeletonCard() {
  return (
    <div className="gc-card overflow-hidden">
      <Skeleton style={{ width: '100%', aspectRatio: '16/9', borderRadius: 0 }} />
      <div className="p-3 flex flex-col gap-2">
        <Skeleton style={{ width: '80%', height: 14 }} />
        <Skeleton style={{ width: '45%', height: 11 }} />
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

/* --------------------------------------------------------------- MATCH CARD */

export type MatchCardData = {
  id: string;
  home: string;
  away: string;
  homeLogo?: string;
  awayLogo?: string;
  status: Status;
  photo?: PhotoKey | string;
  venue?: string | null;
  format: string;
  overs?: string;
  score?: string;
  inning?: string;
  viewers?: number;
  starts?: string;
  result?: string;
};

export function MatchCard({ match, href = '#' }: { match: MatchCardData; href?: string }) {
  const live = match.status === 'live';
  const hc = teamColor(match.home);
  const ac = teamColor(match.away);

  return (
    <Link
      href={href}
      className="gc-mcard group"
    >
      {/* the teams ARE the cover: each half wears its own colour and carries
          its crest — the logo image edge to edge when the team has one, giant
          first letters when it does not — cut on a diagonal, VS at the seam */}
      <div className="gc-mcard__thumb">
        <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(135deg, ${hc}2b, transparent 76%)`, clipPath: 'polygon(0 0, 56% 0, 44% 100%, 0 100%)' }}>
          <span className="absolute inset-y-0 left-0 w-[58%]">
            {match.homeLogo ? (
              <img src={match.homeLogo} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-anton" style={{ fontSize: 72, lineHeight: 1, color: hc, opacity: 0.92 }}>
                {teamInitials(match.home)}
              </span>
            )}
          </span>
        </div>
        <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(225deg, ${ac}2b, transparent 76%)`, clipPath: 'polygon(56% 0, 100% 0, 100% 100%, 44% 100%)' }}>
          <span className="absolute inset-y-0 right-0 w-[58%]">
            {match.awayLogo ? (
              <img src={match.awayLogo} alt="" className="h-full w-full object-contain" />
            ) : (
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-anton" style={{ fontSize: 72, lineHeight: 1, color: ac, opacity: 0.92 }}>
                {teamInitials(match.away)}
              </span>
            )}
          </span>
        </div>

        <span className="gc-mcard__vs font-anton" aria-hidden="true">V<span style={{ color: 'var(--gc-brand)' }}>S</span></span>

        <span className="gc-mcard__badge"><StatusBadge status={match.status} /></span>
        {match.format && <span className="gc-mcard__format">{match.format}</span>}

        {live && match.score && (
          <span className="gc-mcard__score">
            <span className="gc-score">{match.score}</span>
            {match.overs && <span className="gc-mcard__overs">{match.overs}</span>}
          </span>
        )}
      </div>

      <div className="gc-mcard__body">
        <div className="gc-mcard__teams-text">{match.home} <span className="gc-dim">vs</span> {match.away}</div>

        {live && (
          <div className="gc-mcard__line">
            {match.viewers != null && (
              <span className="gc-mcard__meta"><Icon name="eye" size={13} />{match.viewers.toLocaleString()} watching</span>
            )}
          </div>
        )}

        {match.status === 'upcoming' && (
          <div className="gc-mcard__line">
            <span className="gc-mcard__meta"><Icon name="clock" size={13} />{match.starts}</span>
          </div>
        )}

        {match.status === 'done' && match.result && (
          <div className="gc-mcard__line">
            <span className="gc-mcard__meta gc-truncate">{match.result}</span>
          </div>
        )}

        {match.venue && (
          <div className="gc-mcard__line">
            <span className="gc-mcard__meta gc-truncate"><Icon name="pin" size={13} />{match.venue}</span>
          </div>
        )}
      </div>
    </Link>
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
