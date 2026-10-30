'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import Watermark from '@/components/Watermark';
import AppManual from '@/components/AppManual';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import { Photo, TeamAvatar, photoFor, teamColor } from '@/components/Photo';
import { CricketArt, TeamDisc } from '@/components/CricketCover';
import { Icon, type IconName } from '@/components/Icon';
import {
  BallChip, Button, EmptyState, MatchCard, Skeleton, SkeletonCard, StatusBadge, Stitch,
  type MatchCardData, type Status,
} from '@/components/Ui';
import type { MatchScore } from '@/hooks/useLiveScore';
import { useAuthStore } from '@/store/authStore';
import { useAllLiveScores } from '@/hooks/useAllLiveScores';
import { apiFetch } from '@/lib/api';
import { anim } from '@/lib/motion';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
  reel_clips?: { ytVideoId: string; ytSeconds: number; type: string; label: string; batter: string }[];
}

interface Turf {
  id: string;
  name: string;
  price_per_hour: number;
  address: string;
  lat: number; lng: number;
  opening_time?: string; closing_time?: string;
  amenities?: string[];
}

/* Split "A vs B" into two team names. The API also returns them, but the title
   is the source of truth when the match was created by hand. */
function splitTitle(title: string): [string, string] {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-â€?"|,]|$)/i);
  return m ? [m[1].trim(), m[2].trim()] : [title, 'Guests'];
}

function toCard(m: Match, score: { runs: number; wickets: number; overs: number } | null): MatchCardData {
  const [home, away] = m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
  const status: Status =
    m.status === 'live' ? 'live' : m.status === 'completed' ? 'done' : 'upcoming';

  return {
    id: m.id,
    home,
    away,
    homeLogo: m.team_logo_home,
    awayLogo: m.team_logo_away,
    status,
    venue: m.venue,
    format: 'T20',
    score: score ? `${score.runs}/${score.wickets}` : undefined,
    overs: score ? `${score.overs} ov` : undefined,
    starts: m.status === 'upcoming'
      ? new Date(m.match_date).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      : undefined,
  };
}

function teamPair(m: Match): [string, string] {
  return m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
}

/* ------------------------------------------------------- countdown tiles */
/* Flip-style tiles for the upcoming hero — days drop off as the match nears */
function Countdown({ target }: { target: string }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  if (now == null) return null;
  const targetMs = new Date(target).getTime();
  if (Number.isNaN(targetMs)) return null;
  const ms = targetMs - now;
  if (ms <= 0) return null;

  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const tiles = [
    { v: d, l: 'days' },
    { v: h, l: 'hrs' },
    { v: m, l: 'min' },
  ].filter((t) => !(t.l === 'days' && t.v === 0));

  return (
    <span className="flex items-center gap-2 flex-wrap">
      {tiles.map((t, i) => (
        <span key={t.l} className="flex items-center gap-2">
          {i > 0 && <span className="gc-score text-[18px] text-[rgba(243,236,224,.5)]">:</span>}
          <span className="flex flex-col items-center min-w-[54px] py-1.5 px-2 rounded-[10px] border border-[rgba(243,236,224,.25)] bg-[rgba(21,18,16,.72)]">
            <span className="gc-score text-[22px] leading-none text-[#f3ece0]">{String(t.v).padStart(2, '0')}</span>
            <span className="text-[9.5px] uppercase tracking-[.12em] text-[rgba(243,236,224,.6)] mt-1">{t.l}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------ section head */
/* Hairline rule + count badge, instead of the chalk underline — keeps the
   home feed quiet so the live score is the loudest thing on the page. */
function HomeSectionHead({ title, count, action, href }: {
  title: string; count?: number; action?: string; href?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 mb-4 pb-3 border-b border-[var(--gc-border)]">
      <div className="flex items-center gap-2.5 min-w-0">
        <h2 className="gc-h2">{title}</h2>
        {count != null && count > 0 && <span className="gc-badge gc-badge--ghost">{count}</span>}
      </div>
      {action && (
        <Link href={href ?? '#'} className="gc-section-action shrink-0">
          {action}<Icon name="chevR" size={15} />
        </Link>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- hero */
/* A split-screen matchup board. No stock photography — the teams are the
   artwork: each side wears its own colour, discs carry the logos, and the
   centre chip holds VS. The lower third carries score, meta and actions. */

/* Team names are the artwork, so they earn room before they shrink: the
   display font steps down with length, wraps to a balanced second line past
   ~22 chars, and only a truly enormous name ellipses. Never a hard cut. */
function nameSize(n: string) {
  const L = n.length;
  return L <= 8 ? 22 : L <= 12 ? 19 : L <= 16 ? 16.5 : 13.5;
}

function TeamName({ name, tone }: { name: string; tone: 'Home' | 'Away' }) {
  const long = name.length > 22;
  return (
    <div className="min-w-0 text-right sm:text-center">
      <div
        className={`font-anton ${long ? 'line-clamp-2' : 'gc-truncate'}`}
        style={{
          fontSize: `clamp(${nameSize(name)}px, 3vw, 36px)`,
          lineHeight: 1.08,
          overflowWrap: 'anywhere',
        }}
      >
        {name}
      </div>
      <div className="text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-[.2em] text-[var(--gc-text-3)] mt-0.5 sm:mt-1">{tone}</div>
    </div>
  );
}

function Hero({ match, score, viewers, reminded, onRemind, onWatch, onSummary }: {
  match: Match;
  score: MatchScore | null;
  viewers: number;
  reminded: boolean;
  onRemind: () => void;
  onWatch: () => void;
  onSummary: () => void;
}) {
  const [home, away] = teamPair(match);
  const live = match.status === 'live';
  const hc = teamColor(home);
  const ac = teamColor(away);
  const need = score?.target ? score.target - score.runs : null;
  const ballsLeft = score?.totalOvers != null
    ? Math.max(0, Math.round((score.totalOvers - score.overs) * 6))
    : null;
  const startD = new Date(match.match_date);
  const start = Number.isNaN(startD.getTime())
    ? 'TBA'
    : startD.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

  return (
    <article className="gc-card overflow-hidden">
      <h1 className="sr-only">{home} vs {away}</h1>

      {/* the matchup: one arena, the two colours bleeding in from the edges.
          A single horizontal line on every screen — name, disc, VS, disc,
          name — the discs simply grow on sm+. */}
      <div
        className="relative flex items-center justify-center gap-2 sm:gap-7 min-h-[150px] sm:min-h-[240px] lg:min-h-[290px] px-3 sm:px-5 py-5 sm:py-7 opacity-0 animate-fade-in"
        style={{ ...anim(0), background: `linear-gradient(90deg, ${hc}2e 0%, transparent 40%, transparent 60%, ${ac}2e 100%)` }}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 justify-end sm:justify-center sm:flex-col">
          <TeamDisc name={home} logo={match.team_logo_home} size={46} className="sm:hidden" />
          <TeamDisc name={home} logo={match.team_logo_home} size={84} className="hidden sm:grid" />
          <TeamName name={home} tone="Home" />
        </div>

        <span aria-hidden="true" className="font-anton shrink-0 select-none" style={{ fontSize: 'clamp(26px, 6vw, 74px)', lineHeight: 1, color: 'var(--gc-ochre)' }}>
          VS
        </span>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 justify-start sm:justify-center sm:flex-col">
          <TeamDisc name={away} logo={match.team_logo_away} size={46} className="sm:hidden" />
          <TeamDisc name={away} logo={match.team_logo_away} size={84} className="hidden sm:grid" />
          <TeamName name={away} tone="Away" />
        </div>
      </div>

      {/* lower third */}
      <div className="border-t border-[var(--gc-border)] bg-[var(--gc-surface-2)] px-5 sm:px-7 lg:px-9 py-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 flex-wrap opacity-0 animate-fade-in" style={anim(60)}>
          <StatusBadge status={live ? 'live' : 'upcoming'} />
          <span className="gc-badge gc-badge--ghost">T20</span>
          <span className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--gc-text-3)] gc-truncate min-w-0 flex-1 basis-full sm:basis-auto">
            {live ? 'Live from' : 'Next up'} &middot; {match.venue || 'Venue TBA'}
          </span>
          {live && (
            <span className="sm:ml-auto flex items-center gap-4 text-[12.5px] text-[var(--gc-text-2)]">
              <span className="inline-flex items-center gap-1.5"><Icon name="eye" size={14} />{viewers.toLocaleString()} watching</span>
              <span className="inline-flex items-center gap-1.5"><Icon name="activity" size={14} />~2s behind</span>
            </span>
          )}
        </div>

        {/* one broadcast bar: score or countdown left, actions right — no dead corner */}
        <div className="flex items-end justify-between gap-x-6 gap-y-3 flex-wrap opacity-0 animate-fade-in" style={anim(120)}>
          {live ? (
            <div className="flex items-end gap-x-4 gap-y-2 flex-wrap min-w-0">
              {score && (
                <span className="flex items-baseline gap-2.5">
                  <span className="gc-score" style={{ fontSize: 'clamp(40px, 5.4vw, 58px)', lineHeight: 1 }}>
                    {score.runs}/{score.wickets}
                  </span>
                  <span className="text-[13px] text-[var(--gc-text-2)]">{score.overs} ov</span>
                </span>
              )}
              {need != null && need > 0 && (
                <span className="gc-badge gc-badge--upcoming">Need {need}{ballsLeft ? ` off ${ballsLeft}` : ''}</span>
              )}
            </div>
          ) : (
            <div className="flex items-end gap-x-4 gap-y-2 flex-wrap min-w-0">
              <Countdown target={match.match_date} />
              <span className="flex items-center gap-1.5 text-[13px] text-[var(--gc-text-2)]">
                <Icon name="clock" size={14} />Starts {start}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {live ? (
              <>
                <Button size="lg" icon="play" onClick={onWatch}>Watch live</Button>
                <Button size="lg" variant="secondary" icon="scoreboard" onClick={onSummary}>Scorecard</Button>
              </>
            ) : (
              <>
                <Button size="lg" icon="arrowR" onClick={onWatch}>View match</Button>
                <Button
                  size="lg" variant="ghost" onClick={onRemind}
                  icon={reminded ? 'check' : 'bell'} aria-pressed={reminded}
                >
                  {reminded ? 'Reminder set' : 'Remind me'}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/* ---------------------------------------------------------- fixture list */
/* Upcoming matches as rows on a single card — a fixture list, not more cards. */
function FixtureList({ soon, reminded, onRemind }: {
  soon: Match[];
  reminded: Record<string, boolean>;
  onRemind: (id: string) => void;
}) {
  const [pulse, setPulse] = useState<{ id: string; step: 'ring' | 'pop' } | null>(null);
  if (soon.length === 0) return null;

  return (
    <section>
      <HomeSectionHead title="Starting soon" count={soon.length} action="Full schedule" href="/matches" />
      <div className="gc-card divide-y divide-[var(--gc-border)] overflow-hidden">
        {soon.slice(0, 4).map((m, i) => {
          const [home, away] = teamPair(m);
          const d = new Date(m.match_date);
          const on = !!reminded[m.id];
          const now = new Date();
          const isToday = d.toDateString() === now.toDateString();
          const isTmrw = d.toDateString() === new Date(now.getTime() + 864e5).toDateString();
          const dayLabel = isToday ? 'Today' : isTmrw ? 'Tmrw' : d.toLocaleDateString(undefined, { weekday: 'short' });
          const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
          const hrs = (d.getTime() - now.getTime()) / 36e5;
          const rel = hrs <= 0 ? null
            : hrs < 1 ? `in ${Math.max(1, Math.round(hrs * 60))}m`
            : hrs < 12 ? `in ${Math.floor(hrs)}h ${Math.round((hrs % 1) * 60)}m`
            : null;
          const active = pulse?.id === m.id ? pulse : null;
          const showCheck = active ? active.step === 'pop' : on;
          return (
            <div
              key={m.id}
              className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 transition-colors hover:bg-[var(--gc-raised)] opacity-0 animate-float-up"
              style={{ animationDelay: `${i * 60}ms`, animationFillMode: 'forwards' }}
            >
              <div className={`w-[46px] shrink-0 text-center py-1.5 rounded-[8px] border ${isToday ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)]' : 'border-[var(--gc-border)] bg-[var(--gc-sunken)]'}`}>
                <div className={`text-[9.5px] font-semibold uppercase tracking-[.08em] ${isToday ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-text-3)]'}`}>
                  {dayLabel}
                </div>
                <div className={`font-anton text-[18px] leading-none mt-1 ${isToday ? 'text-[var(--gc-ochre-ink)]' : ''}`}>{d.getDate()}</div>
              </div>

              <span className="relative flex items-center shrink-0">
                <TeamAvatar team={m.team_logo_home || home} name={home} size="md" ring />
                <TeamAvatar team={m.team_logo_away || away} name={away} size="md" ring overlap />
                <span
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-[18px] h-[18px] grid place-items-center rounded-full font-anton text-[9px] leading-none"
                  style={{ background: 'rgba(21,18,16,0.92)', color: 'var(--gc-ochre)', border: '1px solid rgba(243,236,224,0.25)' }}
                  aria-hidden="true"
                >
                  v
                </span>
              </span>

              <Link href={`/match/${m.id}`} className="flex-1 min-w-0 group">
                <div className="font-anton text-[15px] tracking-[0.01em] gc-truncate group-hover:underline underline-offset-2">
                  {home} <span className="gc-dim">vs</span> {away}
                </div>
                <div className="text-[12px] text-[var(--gc-text-3)] gc-truncate flex items-center gap-1 mt-1">
                  <Icon name="pin" size={12} />{m.venue}
                  <span className="sm:hidden">&middot; {time}</span>
                </div>
              </Link>

              <span className={`hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] whitespace-nowrap ${rel ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] font-semibold' : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)]'}`}>
                <Icon name="clock" size={12} />
                {rel || `${dayLabel} ${time}`}
              </span>

              <button
                onClick={() => {
                  const adding = !on;
                  onRemind(m.id);
                  setPulse({ id: m.id, step: 'ring' });
                  if (adding) window.setTimeout(() => setPulse((p) => (p?.id === m.id ? { id: m.id, step: 'pop' } : p)), 550);
                  window.setTimeout(() => setPulse((p) => (p?.id === m.id ? null : p)), adding ? 1000 : 650);
                }}
                aria-label={on ? `Reminder set for ${home} vs ${away}` : `Remind me for ${home} vs ${away}`}
                aria-pressed={on}
                className={`shrink-0 w-10 h-10 grid place-items-center rounded-[10px] border transition-colors ${
                  on
                    ? 'bg-[var(--gc-brand-press)] border-[var(--gc-brand-press)] text-[#fff8f2]'
                    : 'bg-[var(--gc-raised)] border-[var(--gc-border-strong)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                <span className={active ? (active.step === 'pop' ? 'gc-pop' : 'gc-ring') : ''}>
                  <Icon name={showCheck ? 'check' : 'bell'} size={17} />
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- highlights */
const HIGHLIGHTS = [
  { photo: 'batLoft', type: '6', over: '16.4 overs', batter: 'R. Tambe', label: 'Six, over deep square leg', dur: '0:04' },
  { photo: 'bowlDeliver', type: 'W', over: '15.3 overs', batter: 'A. Shaikh', label: 'Wicket, bowled', dur: '0:09' },
  { photo: 'batNets', type: '4', over: '15.1 overs', batter: 'S. Kadam', label: 'Four, off the pads', dur: '0:04' },
  { photo: 'batDrive', type: '6', over: '13.2 overs', batter: 'R. Tambe', label: 'Six, straight', dur: '0:04' },
];

function HighlightsGrid() {
  const TINT: Record<string, string> = {
    '6': 'var(--gc-ochre)',
    '4': '#4f8a5b',
    'W': 'var(--gc-brand)',
  };
  return (
    <section>
      <HomeSectionHead title="Latest highlights" action="All highlights" href="/matches" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {HIGHLIGHTS.map((h, i) => (
          <article
            key={h.over + h.type}
            className="gc-card relative overflow-hidden group aspect-[4/3] p-3.5 flex flex-col opacity-0 animate-float-up"
            style={{ animationDelay: `${i * 60}ms`, animationFillMode: 'forwards' }}
          >
            {/* the snapshot: a typographic poster of the moment — the shot's
                number looming over the tile, no stock photography */}
            <span
              className="absolute -right-3 -top-5 font-anton leading-none select-none pointer-events-none transition-transform duration-500 group-hover:scale-110"
              style={{ fontSize: 118, color: TINT[h.type] || 'var(--gc-ochre)', opacity: 0.15 }}
              aria-hidden="true"
            >
              {h.type}
            </span>

            <span className="relative z-[1] self-start gc-badge">{h.over}</span>

            <span className="absolute inset-0 grid place-items-center z-[1]">
              <span className="w-9 h-9 rounded-full grid place-items-center bg-[rgba(21,18,16,.74)] border border-[rgba(243,236,224,.3)] text-[#f3ece0] transition-transform group-hover:scale-110">
                <Icon name="play" size={16} />
              </span>
            </span>

            <span className="absolute right-2 bottom-2 z-[1] gc-badge bg-[rgba(21,18,16,.8)] text-[#f3ece0] border border-[rgba(243,236,224,.2)]">
              {h.dur}
            </span>

            <div className="relative z-[1] mt-auto">
              <div className="flex items-center gap-2 mb-1">
                <BallChip code={h.type} size="sm" />
                <span className="text-[11px] text-[var(--gc-text-3)]">{h.batter}</span>
              </div>
              <div className="text-[13.5px] font-semibold gc-truncate">{h.label}</div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- turfs */
const AMEN_ICON: Record<string, IconName> = {
  Floodlights: 'bolt', Parking: 'car', 'Open ground': 'boundary', Cafe: 'building',
  Nets: 'grid', Water: 'pin', 'Changing rooms': 'building',
};

function TurfCard({ turf, km }: { turf: Turf; km: string }) {
  const toMin = (s?: string) => {
    if (!s) return null;
    const [h, m] = s.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const o = toMin(turf.opening_time);
  const c = toMin(turf.closing_time);
  const open = o != null && c != null ? (c > o ? cur >= o && cur < c : cur >= o || cur < c) : null;

  return (
    <article className="gc-card gc-tcard p-3 flex gap-3.5 items-stretch transition-colors hover:border-[var(--gc-border-strong)]">
      <div className="relative w-[112px] shrink-0 rounded-[8px] overflow-hidden">
        <Photo photo={photoFor(turf.id, 'upcoming')} w={320} ratio="4/5" scrim="bottom" />
        <span className="absolute left-2 bottom-2 z-[2] inline-flex items-baseline gap-0.5 rounded-full border border-[rgba(243,236,224,0.2)] bg-[rgba(21,18,16,0.82)] px-2.5 py-1">
          <span className="gc-score text-[15px] text-[#f3ece0]">&#8377;{turf.price_per_hour}</span>
          <span className="text-[10px] text-[rgba(243,236,224,0.65)]">/hr</span>
        </span>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="font-anton text-[17px] tracking-[0.01em] gc-truncate">{turf.name}</div>
          {open === true && (
            <span className="inline-flex items-center gap-1.5 shrink-0 text-[10.5px] font-medium uppercase tracking-[0.08em] text-[var(--gc-green-ink)]">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#4f8a5b' }} />
              Open
            </span>
          )}
          {open === false && (
            <span className="inline-flex items-center gap-1.5 shrink-0 text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#d2432e]">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#d2432e' }} />
              Closed
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--gc-text-3)]">
          <span className="inline-flex items-center gap-1"><Icon name="pin" size={12} />{km} away</span>
          {turf.opening_time && turf.closing_time && (
            <span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{turf.opening_time.slice(0, 5)}–{turf.closing_time.slice(0, 5)}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {(turf.amenities || []).slice(0, 3).map((a) => (
            <span key={a} className="inline-flex items-center gap-1 text-[11px] text-[var(--gc-text-3)]">
              <Icon name={AMEN_ICON[a] || 'checkCircle'} size={12} />{a}
            </span>
          ))}
        </div>
        <div className="flex gap-2 mt-auto pt-1">
          <Button size="sm" variant="secondary" icon="nav">Directions</Button>
          <Button size="sm" variant="ghost" icon="phone">Call</Button>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------- results */
function ResultCard({ id, home, away, homeLogo, awayLogo, venue }: {
  id: string; home: string; away: string; homeLogo?: string; awayLogo?: string; venue?: string;
}) {
  return (
    <Link
      href={`/match/${id}/summary`}
      className="gc-card p-3.5 flex items-center gap-3 transition-colors hover:border-[var(--gc-border-strong)]"
    >
      <span className="relative flex items-center shrink-0">
        <TeamAvatar team={homeLogo || home} name={home} size="sm" ring />
        <TeamAvatar team={awayLogo || away} name={away} size="sm" ring overlap />
        <span
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-[16px] h-[16px] grid place-items-center rounded-full font-anton text-[8px] leading-none"
          style={{ background: 'rgba(21,18,16,0.92)', color: 'var(--gc-ochre)', border: '1px solid rgba(243,236,224,0.25)' }}
          aria-hidden="true"
        >
          v
        </span>
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-semibold gc-truncate">{home} vs {away}</span>
        <span className="block text-[12px] text-[var(--gc-text-3)] gc-truncate">{venue || 'Result'}</span>
      </span>
      <span className="shrink-0"><StatusBadge status="done" /></span>
    </Link>
  );
}

/* --------------------------------------------------------------- Home */
export default function Home() {
  const { token, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [matches, setMatches] = useState<Match[]>([]);
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [reminded, setReminded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!_hasHydrated) return;
    apiFetch('/api/matches', {}, token || undefined).then(setMatches).catch(() => setMatches([])).finally(() => setLoading(false));
    apiFetch('/api/turfs').then((r) => setTurfs(Array.isArray(r) ? r : r?.turfs || [])).catch(() => setTurfs([]));
  }, [_hasHydrated]);

  const q = searchQuery.trim().toLowerCase();
  const searching = q.length > 0;
  const filtered = q
    ? matches.filter((m) =>
        m.title.toLowerCase().includes(q) ||
        m.venue?.toLowerCase().includes(q) ||
        m.team_home?.toLowerCase().includes(q) ||
        m.team_away?.toLowerCase().includes(q))
    : matches;

  const live = filtered.filter((m) => m.status === 'live');
  const soon = filtered.filter((m) => m.status === 'upcoming');
  const done = filtered.filter((m) => m.status === 'completed');

  const { scores } = useAllLiveScores(live.map((m) => m.id));
  const heroMatch = live[0] ?? soon[0] ?? null;
  const heroScore = live[0] ? scores[live[0].id] ?? null : null;

  const watch = (id: string) => router.push(`/match/${id}/watch`);
  const summary = (id: string) => router.push(`/match/${id}/summary`);
  const toggleRemind = (id: string) => setReminded((r) => ({ ...r, [id]: !r[id] }));

  if (!_hasHydrated) return null;

  const showEmpty = !loading && matches.length === 0;

  return (
    <AppShell liveCount={live.length} onSearch={setSearchQuery}>
      <div className="relative min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)]">

        {/* the wordmark, tiled diagonally across the page background */}
        <Watermark />

        <main className="relative mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-6 flex flex-col gap-6">

          {/* loading — skeletons shaped like the page they stand in for */}
          {loading && (
            <section className="flex flex-col gap-10">
              <Skeleton style={{ width: '100%', height: 300, borderRadius: 12 }} />
              <div className="flex flex-col gap-4">
                <Skeleton style={{ width: 220, height: 24 }} />
                <div className="gc-rail">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} style={{ width: 'clamp(200px, 46vw, 240px)' }}><SkeletonCard /></div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* nothing at all */}
          {!loading && showEmpty && (
            <div className="gc-card">
              <EmptyState
                art="radio"
                title="No matches yet"
                text="When a ground goes live it will show up here. Turn on alerts so you never miss a start."
              />
            </div>
          )}

          {!loading && !showEmpty && (
            <>
              {/* search — a results page, not quietly filtered sections */}
              {searching ? (
                <section className="flex flex-col gap-6">
                  <div className="gc-card p-4 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[13.5px] text-[var(--gc-text-2)] min-w-0">
                      <Icon name="search" size={15} className="shrink-0" />
                      <span className="gc-truncate">
                        {filtered.length} match{filtered.length === 1 ? '' : 'es'} for &ldquo;{searchQuery.trim()}&rdquo;
                      </span>
                    </span>
                    <Button size="sm" variant="ghost" icon="x" onClick={() => setSearchQuery('')}>Clear</Button>
                  </div>

                  {filtered.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {filtered.map((m) => (
                        <MatchCard
                          key={m.id}
                          match={toCard(m, m.status === 'live' ? scores[m.id] ?? null : null)}
                          href={m.status === 'completed' ? `/match/${m.id}/summary`
                            : m.status === 'live' ? `/match/${m.id}/watch`
                            : `/match/${m.id}`}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="gc-card">
                      <EmptyState
                        art="search"
                        title="No matches found"
                        text={`We could not find a team or venue by "${searchQuery.trim()}". Try a shorter word.`}
                        action="Clear search"
                        onAction={() => setSearchQuery('')}
                      />
                    </div>
                  )}
                </section>
              ) : (
                <>
                  {heroMatch && (
                    <section className="opacity-0 animate-float-up" style={anim(0)}>
                      <Hero
                        match={heroMatch}
                        score={heroScore}
                        viewers={1243}
                        reminded={!!reminded[heroMatch.id]}
                        onRemind={() => toggleRemind(heroMatch.id)}
                        onWatch={() => watch(heroMatch.id)}
                        onSummary={() => summary(heroMatch.id)}
                      />
                    </section>
                  )}

                  {/* live now — rail of cards */}
                  {live.length > 0 && (
                    <section className="opacity-0 animate-float-up" style={anim(80)}>
                      <HomeSectionHead title="Live now" count={live.length} action="All matches" href="/matches" />
                      <div className="gc-rail gc-rail--wide">
                        {live.map((m) => (
                          <MatchCard
                            key={m.id}
                            match={toCard(m, scores[m.id] ?? null)}
                            href={`/match/${m.id}/watch`}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* middle of the page: fixtures + highlights left, turfs + challenge right */}
                  <div className="grid gap-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:items-start opacity-0 animate-float-up" style={anim(160)}>
                    <div className="flex flex-col gap-10 min-w-0">
                      <FixtureList soon={soon} reminded={reminded} onRemind={toggleRemind} />
                      <HighlightsGrid />
                    </div>

                    <div className="flex flex-col gap-10 min-w-0">
                      {turfs.length > 0 && (
                        <section>
                          <HomeSectionHead title="Turfs near you" count={turfs.length} action="Nearby" href="/turfs" />
                          <div className="flex flex-col gap-3">
                            {turfs.slice(0, 2).map((t, i) => (
                              <TurfCard key={t.id} turf={t} km={i === 0 ? '1.4 km' : '2.8 km'} />
                            ))}
                          </div>
                        </section>
                      )}

                      <section>
                        <article className="gc-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                          <span className="w-11 h-11 grid place-items-center rounded-[10px] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)] shrink-0">
                            <Icon name="bats" size={20} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <h2 className="gc-h3">Challenge a team</h2>
                            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1">
                              Four teams within 25 km are looking for a game this weekend.
                            </p>
                          </div>
                          <Button variant="ochre" icon="send" className="shrink-0">Send a challenge</Button>
                        </article>
                      </section>
                    </div>
                  </div>

                  {/* recently finished — compact rows, not full cards */}
                  {done.length > 0 && (
                    <section className="opacity-0 animate-float-up" style={anim(240)}>
                      <HomeSectionHead title="Recently finished" count={done.length} />
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {done.slice(0, 3).map((m) => {
                          const [home, away] = teamPair(m);
                          return (
                            <ResultCard
                              key={m.id}
                              id={m.id}
                              home={home}
                              away={away}
                              homeLogo={m.team_logo_home}
                              awayLogo={m.team_logo_away}
                              venue={m.venue}
                            />
                          );
                        })}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </main>

        <Stitch className="mx-auto max-w-[1180px]" />
        <footer className="mx-auto w-full max-w-[1180px] px-4 sm:px-5 pt-8 pb-12 text-center">
          <p className="text-[12px] text-[var(--gc-text-3)] leading-relaxed">
            Gullycast &middot; Your local cricket, your own broadcast.<br />
            Made for the ground, not the boardroom.
          </p>
        </footer>

        <AppManual />
        <PWAInstallPrompt />
      </div>
    </AppShell>
  );
}
