'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import UserTour, { openUserTour } from '@/components/UserTour';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import ScorerAssignmentBanner from '@/components/ScorerAssignments';
import { Photo, photoFor } from '@/components/Photo';
import { Icon } from '@/components/Icon';
import {
  Button, EmptyState, MatchCard, PitchLoader, Skeleton, SkeletonCard, Stitch,
} from '@/components/Ui';
import { CornerFrost, SnowCap } from '@/components/WinterFrost';
import type { MatchScore } from '@/hooks/useLiveScore';
import { useAuthStore } from '@/store/authStore';
import { useIsDeveloper } from '@/hooks/useIsDeveloper';
import { useAllLiveScores } from '@/hooks/useAllLiveScores';
import { apiFetch } from '@/lib/api';
import { anim } from '@/lib/motion';
import { teamPair, toMatchCard } from '@/lib/matchDisplay';
import { ballChipText, isNoBallBall, isFreeHitBall } from '@/lib/scoring';
import HighlightCapsuleCard from '@/components/HighlightCapsuleCard';
import HomeAuctionBanner from '@/components/HomeAuctionBanner';
import HomeEventBanner, { HomeEndedEventsSection, useHomeEvents } from '@/components/HomeEventBanner';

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

interface TurfKing {
  venue: string;
  venueKey: string;
  city: string;
  kingTeam: string;
  wins: number;
  matchesPlayed: number;
}

interface H2hSummary {
  teamAWins: number;
  teamBWins: number;
  ties: number;
  total: number;
}

function normVenue(s?: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findTurfKing(turf: Turf, kings: TurfKing[]): TurfKing | null {
  const n = normVenue(turf.name);
  const a = normVenue(turf.address);
  if (!n && !a) return null;
  return (
    kings.find((k) => {
      const kv = normVenue(k.venueKey || k.venue);
      if (!kv) return false;
      return kv === n || (n.length >= 4 && kv.includes(n)) || (kv.length >= 4 && n.includes(kv)) || (n.length >= 4 && a.includes(kv));
    }) || null
  );
}

/* Over chip tone: plain ring, tape four, turf six, ball-tinted wicket —
   the exact colour roles the reference board gives each dismissal */
function ballTone(code: string): string {
  return isNoBallBall(code) ? 'gc-ball--NB'
    : isFreeHitBall(code) ? 'gc-ball--FH'
    : code === '6' ? 'gc-ball--6'
    : code === '4' ? 'gc-ball--4'
    : code === 'W' ? 'gc-ball--W'
    : code === 'WD' ? 'gc-ball--WD'
    : code === '0' ? 'gc-ball--0'
    : 'gc-ball--run';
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
    <span className="flex items-center gap-1.5 flex-wrap">
      {tiles.map((t, i) => (
        <span key={t.l} className="flex items-center gap-1.5">
          {i > 0 && <span className="gc-score text-[16px] text-[var(--gc-text-3)]" aria-hidden="true">:</span>}
          <span
            key={`${t.l}-${t.v}`}
            className="gch-pop flex flex-col items-center min-w-[52px] py-1.5 px-2 rounded-[10px] bg-[var(--gc-raised)]"
            style={{ animationDelay: `${480 + i * 70}ms`, animationFillMode: 'forwards' }}
          >
            <span className="gc-score text-[22px] leading-none text-[var(--gc-text)]">{String(t.v).padStart(2, '0')}</span>
            <span className="text-[9.5px] uppercase tracking-[.14em] text-[var(--gc-text-3)] mt-1">{t.l}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------ section head */
/* Hairline rule + count badge — keeps the feed quiet so the live score is
   the loudest thing on the page. */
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
/* The reference board: one rounded dusk card split 1.5fr/1fr. Left — the
   live tag, the matchup on one big line, venue, the giant score and the
   chase line. Right — a sunken panel with "This over" and the crease rows.
   Upcoming matches run the same geometry with a countdown panel. */
function Hero({ match, score, viewerCount, reminded, h2h, onRemind, onWatch, onSummary }: {
  match: Match;
  score: MatchScore | null;
  viewerCount: number | null;
  reminded: boolean;
  h2h?: H2hSummary | null;
  onRemind: () => void;
  onWatch: () => void;
  onSummary: () => void;
}) {
  const [home, away] = teamPair(match);
  const live = match.status === 'live';
  const batting = score ? (score.battingTeam || home) : '';
  const startD = new Date(match.match_date);
  const start = Number.isNaN(startD.getTime())
    ? 'TBA'
    : startD.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

  const chasing = live && score?.target != null && score.inning === 2;
  const need = chasing && score && score.target != null ? score.target - score.runs : null;
  const ballsLeft = chasing && score?.totalOvers != null
    ? Math.max(1, Math.round((score.totalOvers - score.overs) * 6))
    : null;
  const crr = score && typeof score.crr === 'number' ? score.crr.toFixed(2) : null;

  const batters = score ? [
    { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls },
    { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls },
  ].filter((b) => b.name) : [];

  /* the over reads like the ref: the balls played, then one dashed "next" */
  const shown = score ? (score.lastBalls || []).slice(-6) : [];
  const hasNext = shown.length < 6;

  return (
    <article className="gch-hero gc-frost-card" data-tour="hero">
      <SnowCap variant="wide" sparkles={live} />
      <span className="gc-ice-drops" aria-hidden="true">
        <i className="gc-ice-bead gc-ice-bead--1" />
        <i className="gc-ice-bead gc-ice-bead--2" />
        <i className="gc-ice-bead gc-ice-bead--3" />
        <i className="gc-ice-bead gc-ice-bead--4" />
        <i className="gc-ice-bead gc-ice-bead--5" />
        <CornerFrost corner="tl" size={68} />
        <CornerFrost corner="tr" size={58} />
      </span>
      <div className="gch-hero-grid">

        {/* main: tag, matchup, venue, the giant score, the chase line */}
        <div className="gch-hero-main">
          <div className="gch-line flex items-center flex-wrap gap-x-2.5 gap-y-1" style={anim(0)}>
            <span className="gch-tag">
              {live
                ? <i className="gc-live-dot" aria-hidden="true" />
                : <i className="gch-dot" aria-hidden="true" />}
              {live ? `Live now${score ? `, over ${score.overs}` : ''}` : 'Next up'}
            </span>
          </div>

          <h1 className="gch-title gch-line" style={anim(90)}>
            {home} <span className="gc-dim">vs</span> {away}
          </h1>
          <p className="gch-venue gch-line" style={anim(150)}>
            {match.venue || 'Venue TBA'}
            {h2h && h2h.total > 0 && (
              <>
                {' · '}
                <span className="font-semibold text-[var(--gc-ochre-ink)] tabular-nums">
                  Badla H2H {h2h.teamAWins}–{h2h.teamBWins}
                </span>
              </>
            )}
          </p>

          {live && score ? (
            <div className="gch-score-big gch-line" style={anim(240)}>
              <span className="gch-flash inline-block" key={`${score.runs}-${score.wickets}`}>
                {score.runs}/{score.wickets}
              </span>
              <small>{batting} batting</small>
            </div>
          ) : null}

          <p className="gch-sub gch-line" style={anim(300)}>
            {live && score ? (
              chasing && need != null && need > 0 ? (
                <>
                  Need <b>{need} more</b> off {ballsLeft} balls
                  {crr ? <> &middot; <span className="whitespace-nowrap">Run rate <b>{crr}</b></span></> : null}
                </>
              ) : (
                crr ? <span className="whitespace-nowrap">Run rate <b>{crr}</b></span> : 'Waiting for scoring'
              )
            ) : (
              <>Starts <b>{start}</b></>
            )}
          </p>
          {live && !score && (
            <span className="gch-line gch-sub flex items-center gap-2" style={anim(300)}>
              <i className="gc-live-dot" aria-hidden="true" />
              Picking up the live feed
            </span>
          )}

          {/* actions */}
          <div className="gch-line flex items-center gap-2.5 flex-wrap mt-7" style={anim(360)}>
            {live ? (
              <>
                <Button size="lg" icon="play" onClick={onWatch}>Watch live</Button>
                <Button size="lg" variant="secondary" onClick={onSummary}>Scorecard</Button>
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

        {/* side: this over + the crease, or the countdown board */}
        <aside className="gch-side">
          {live && score ? (
            <>
              <div className="gch-line" style={anim(430)}>
                <h2 className="gch-sidehead">This over</h2>
                <div className="gch-over">
                  {shown.map((b, i) => (
                    <span
                      key={`${i}-${b}`}
                      className={`gc-ball ${ballTone(b)}`}
                      role="img"
                      aria-label={ballChipText(b)}
                      title={ballChipText(b)}
                    >
                      {ballChipText(b)}
                    </span>
                  ))}
                  {hasNext && <span className="gc-ball gc-ball--next" aria-hidden="true">&middot;</span>}
                </div>
              </div>

              <div className="gch-facts gch-line" style={anim(500)} aria-label="Batting and bowling">
                {batters.map((b, i) => (
                  <div key={`${b.name}-${i}`} className="gch-fact">
                    <span>{b.name}</span>
                    <b>{b.runs}<em>{b.balls} balls</em></b>
                  </div>
                ))}
                {score.bowlerName && (
                  <div className="gch-fact">
                    <span>Bowling: {score.bowlerName}</span>
                    <b>{score.bowlerWickets}/{score.bowlerRuns}<em>{score.bowlerOvers}</em></b>
                  </div>
                )}
              </div>
            </>
          ) : live ? (
            <div className="gch-line" style={anim(430)}>
              <h2 className="gch-sidehead">This over</h2>
              <div className="gch-over">
                <span className="gc-ball gc-ball--next" aria-hidden="true">&middot;</span>
              </div>
            </div>
          ) : (
            <div className="gch-line" style={anim(400)}>
              <h2 className="gch-sidehead">First ball in</h2>
              <div className="mt-3"><Countdown target={match.match_date} /></div>
              <p className="gch-venue flex items-center gap-1.5 mt-4">
                <Icon name="clock" size={13} />Starts {start}
              </p>
            </div>
          )}
        </aside>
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
    <section data-tour="fixtures">
      <HomeSectionHead title="Starting soon" action="Full schedule" href="/matches" />
      <div className="gch-fxlist">
        {soon.slice(0, 4).map((m, i) => {
          const [home, away] = teamPair(m);
          const d = new Date(m.match_date);
          const on = !!reminded[m.id];
          const now = new Date();
          const isToday = d.toDateString() === now.toDateString();
          const dayLabel = isToday ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' });
          const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
          const active = pulse?.id === m.id ? pulse : null;

          return (
            <div
              key={m.id}
              className="gch-fx opacity-0 animate-float-up"
              style={{ animationDelay: `${60 + i * 70}ms`, animationFillMode: 'forwards' }}
            >
              <div className={`gch-when ${isToday ? 'text-[var(--gc-ochre-ink)]' : ''}`}>
                <span>{dayLabel}</span>
                <small>{time}</small>
              </div>

              <Link href={`/match/${m.id}`} className="min-w-0 group">
                <span className="gch-fxname block group-hover:underline underline-offset-2">
                  {home} vs {away}
                </span>
                <span className="gch-fxmeta flex items-center gap-1 gc-truncate">
                  <Icon name="pin" size={12} />{m.venue || 'Venue TBA'}
                </span>
              </Link>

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
                className={`gch-remind ${active ? (active.step === 'pop' ? 'gc-pop' : 'gc-ring') : ''}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon name={on ? 'check' : 'bell'} size={15} />
                  {on ? 'Reminder set' : 'Remind me'}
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
/* Real reel clips recorded off the streams — rendered as sleek OLED display
   capsules without relying on YouTube thumbnail images. */
type Clip = {
  ytVideoId: string;
  ytSeconds: number;
  type: string;
  label: string;
  batter: string;
  matchId: string;
  matchTitle?: string;
};

function HighlightTile({ clip, i }: { clip: Clip; i: number }) {
  return (
    <Link
      href={`/match/${clip.matchId}/highlights`}
      aria-label={`${clip.type} from ${clip.batter}: ${clip.label}`}
      className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)] opacity-0 animate-float-up"
      style={{
        animationDelay: `${i * 60}ms`,
        animationFillMode: 'forwards',
      }}
    >
      <HighlightCapsuleCard
        type={clip.type}
        label={clip.label}
        batter={clip.batter}
        ytSeconds={clip.ytSeconds}
        matchTitle={clip.matchTitle}
        orderNumber={i + 1}
        playable={Boolean(clip.ytVideoId)}
      />
    </Link>
  );
}

function HighlightsGrid({ clips }: { clips: Clip[] }) {
  if (clips.length === 0) return null;

  return (
    <section data-tour="highlights">
      <HomeSectionHead title="Latest highlights" action="Watch Reels" href="/reels" />
      <div className="flex flex-col gap-3">
        {clips.slice(0, 5).map((c, i) => (
          <HighlightTile key={`${c.matchId}-${c.ytVideoId}-${c.ytSeconds}-${i}`} clip={c} i={i} />
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- turfs */
function TurfCard({ turf, king }: { turf: Turf; king?: TurfKing | null }) {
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

  const directions = `https://www.google.com/maps/dir/?api=1&destination=${turf.lat},${turf.lng}`;

  return (
    <article className="gch-turf gc-frost-card gch-lift">
      <div className="gch-tpic">
        <Photo photo={photoFor(turf.id, 'upcoming')} w={320} ratio="4/3" scrim="bottom" />
      </div>

      <div className="min-w-0">
        <div className="flex items-baseline min-w-0">
          <h3 className="gch-tname gc-truncate">{turf.name}</h3>
          <span className={`gch-tstatus shrink-0 ${open === false ? 'closed' : ''}`}>{open === false ? 'Closed' : 'Open'}</span>
        </div>
        <div className="gch-tmeta flex items-center gap-1 gc-truncate">
          <Icon name="pin" size={12} />{turf.address}
        </div>
        {king && (
          <div className="mt-1 flex items-center gap-1 text-[11.5px] font-semibold text-[var(--gc-ochre-ink)] gc-truncate">
            <Icon name="trophy" size={12} className="shrink-0" />
            <span className="truncate">
              King: {king.kingTeam} · {king.wins} win{king.wins === 1 ? '' : 's'}
            </span>
          </div>
        )}

        <div className="gch-tgo">
          <span className="price tabular-nums">{turf.price_per_hour != null ? `₹${turf.price_per_hour}` : 'On request'}</span>
          <a href={directions} target="_blank" rel="noreferrer" aria-label={`Directions to ${turf.name}`}>Directions</a>
          <Link href="/turfs">On map<span className="sr-only"> for {turf.name}</span></Link>
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------- challenge */
function ChallengeBoard() {
  return (
    <Link
      href="/chat"
      className="gch-challenge gch-lift group"
    >
      <span className="min-w-0">
        <p>Challenge a team</p>
        <small>Set up a game against teams waiting in the Challenge Arena.</small>
      </span>
      <span className="gch-lift group-hover:scale-[1.02] transition-transform shrink-0 inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] font-semibold text-[14.5px] tracking-[.01em] shadow-[var(--gc-shadow-brand)]">
        Open arena
      </span>
    </Link>
  );
}

/* --------------------------------------------------------------- results */
/* Finished matches use the same match card as everywhere else — winner
   bright, loser dim, and a Scorecard door. */

/* --------------------------------------------------------------- Home */
export default function Home() {
  const { token, isAdmin } = useAuthStore();
  const isDev = useIsDeveloper();
  const router = useRouter();
  const { streams: eventStreams, teamCount: eventTeamCount } = useHomeEvents();

  const [matches, setMatches] = useState<Match[]>([]);
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [turfKings, setTurfKings] = useState<TurfKing[]>([]);
  const [heroH2h, setHeroH2h] = useState<H2hSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [reminded, setReminded] = useState<Record<string, boolean>>({});
  const [dayNow, setDayNow] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setDayNow(new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }));
    apiFetch('/api/matches', {}, token || undefined).then(setMatches).catch(() => setMatches([])).finally(() => setLoading(false));
    apiFetch('/api/turfs').then((r) => setTurfs(Array.isArray(r) ? r : r?.turfs || [])).catch(() => setTurfs([]));
    apiFetch('/api/growth/turf-kings').then((r) => setTurfKings(Array.isArray(r?.kings) ? r.kings : [])).catch(() => setTurfKings([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const { scores, viewers } = useAllLiveScores(live.map((m) => m.id));
  const sortedLive = [...live].sort((a, b) => (viewers[b.id] ?? 0) - (viewers[a.id] ?? 0));
  const heroMatch = sortedLive[0] ?? soon[0] ?? null;
  const heroLive = heroMatch?.status === 'live' ? heroMatch : null;
  const heroScore = heroLive ? scores[heroLive.id] ?? null : null;
  const heroViewers = heroLive ? (viewers[heroLive.id] ?? null) : null;

  useEffect(() => {
    if (!heroMatch) { setHeroH2h(null); return; }
    const [a, b] = teamPair(heroMatch);
    if (!a || !b || a === b) { setHeroH2h(null); return; }
    let cancelled = false;
    apiFetch(`/api/growth/h2h?teamA=${encodeURIComponent(a)}&teamB=${encodeURIComponent(b)}`)
      .then((res) => {
        if (cancelled || !res || typeof res.total !== 'number' || res.total <= 0) {
          if (!cancelled) setHeroH2h(null);
          return;
        }
        setHeroH2h({
          teamAWins: Number(res.teamAWins) || 0,
          teamBWins: Number(res.teamBWins) || 0,
          ties: Number(res.ties) || 0,
          total: res.total,
        });
      })
      .catch(() => { if (!cancelled) setHeroH2h(null); });
    return () => { cancelled = true; };
  }, [heroMatch?.id]);

  /* real highlights: only show finalized clips after a match completes */
  const clips: Clip[] = matches
    .filter((m) => m.status === 'completed' && Array.isArray(m.reel_clips) && m.reel_clips.length > 0)
    .flatMap((m) => (m.reel_clips || []).slice(0, 2).map((c) => ({ ...c, matchId: m.id, matchTitle: m.title })));

  const watch = (id: string) => router.push(`/match/${id}/watch`);
  const summary = (id: string) => router.push(`/match/${id}/watch?tab=history`);
  const toggleRemind = (id: string) => setReminded((r) => ({ ...r, [id]: !r[id] }));

  const showEmpty = !loading && matches.length === 0;

  return (
    <AppShell className="gc-home" liveCount={live.length} onSearch={setSearchQuery}>
      <div className="relative">

        <main className="relative mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-6 flex flex-col gap-6">

          {/* the scorer's own matches, when an organiser has assigned one */}
          <ScorerAssignmentBanner />

          {/* Live / Upcoming / Replay Auction Stream card (zero URL typing needed) */}
          <HomeAuctionBanner />

          {/* Live / Upcoming Ceremony Finals card */}
          <HomeEventBanner streams={eventStreams} teamCount={eventTeamCount} />

          {/* loading — animated bowl-out pitch loader + skeletons */}
          {loading && (
            <section className="flex flex-col gap-8">
              <div className="flex justify-center py-6">
                <PitchLoader text="Setting up the crease…" sub="Fetching live tournaments, matches & local turfs" />
              </div>
              <Skeleton style={{ width: '100%', height: 372, borderRadius: 12 }} />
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
            <>
              <div className="gc-card">
                <EmptyState
                  art="radio"
                  title="No matches yet"
                  text="When a ground goes live it will show up here. Turn on alerts so you never miss a start."
                />
              </div>
              <HomeEndedEventsSection streams={eventStreams} />
            </>
          )}

          {!loading && !showEmpty && (
            <>
              {/* search — a results page, not quietly filtered sections */}
              {searching ? (
                <section className="flex flex-col gap-6">
                  <div className="gc-card p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[13.5px] text-[var(--gc-text-2)] min-w-0">
                      <Icon name="search" size={15} className="shrink-0" />
                      <span className="gc-truncate">
                        {filtered.length} match{filtered.length === 1 ? '' : 'es'} for &ldquo;{searchQuery.trim()}&rdquo;
                      </span>
                    </span>
                    <Button size="sm" variant="ghost" icon="x" onClick={() => setSearchQuery('')}>Clear</Button>
                  </div>

                  {filtered.length > 0 ? (
                    <div className="gc-mcgrid">
                      {filtered.map((m, i) => (
                        <div
                          key={m.id}
                          className="opacity-0 animate-float-up"
                          style={{ animationDelay: `${40 + i * 60}ms`, animationFillMode: 'forwards' }}
                        >
                          <MatchCard
                            match={toMatchCard(m, m.status === 'live' ? scores[m.id] ?? null : null)}
                            href={m.status === 'completed' ? `/match/${m.id}/watch?tab=report`
                              : m.status === 'live' ? `/match/${m.id}/watch`
                              : `/match/${m.id}`}
                          />
                        </div>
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
                  {/* the day strip: today's date, live count, and mobile frosted-ice Admin / Dev shortcuts */}
                  {(dayNow || live.length > 0 || (mounted && (isAdmin() || isDev))) && (
                    <header className="opacity-0 animate-fade-in flex items-center gap-2.5" style={anim(0)}>
                      <p className="text-[11.5px] font-semibold uppercase tracking-[.22em] text-[var(--gc-text-3)] gc-truncate">
                        {dayNow ? dayNow : '\u00a0'}
                      </p>
                      <span className="flex-1 h-px bg-[var(--gc-border)]" aria-hidden="true" />
                      {live.length > 0 && (
                        <span className="gc-badge gc-badge--live shrink-0 tabular-nums"><i className="gc-live-dot" />{live.length} live</span>
                      )}
                      {mounted && isAdmin() && (
                        <Link href="/admin" className="lg:hidden gc-ice-admin-btn">
                          <Icon name="shield" size={14} strokeWidth={2.2} />
                          Admin
                        </Link>
                      )}
                      {mounted && isDev && (
                        <Link href="/dev" className="lg:hidden gc-ice-dev-btn">
                          <Icon name="sliders" size={14} strokeWidth={2.2} />
                          Dev
                        </Link>
                      )}
                    </header>
                  )}

                  {/* the featured match — live first, otherwise the next one up.
                      The board carries its own choreography, so no wrapper anim. */}
                  {heroMatch && (
                    <section>
                      <Hero
                        match={heroMatch}
                        score={heroScore}
                        viewerCount={heroViewers}
                        reminded={!!reminded[heroMatch.id]}
                        h2h={heroH2h}
                        onRemind={() => toggleRemind(heroMatch.id)}
                        onWatch={() => watch(heroMatch.id)}
                        onSummary={() => summary(heroMatch.id)}
                      />
                    </section>
                  )}

                  {/* also live — the other live games as rows; the hero is the
                      first live match, so it does not appear twice */}
                  {sortedLive.length > 1 && (
                    <section>
                      <HomeSectionHead title="Also live" action="All matches" href="/matches" />
                      <div className="gch-live-list">
                        {sortedLive.slice(1).map((m, i) => {
                          const [home, away] = teamPair(m);
                          const s = scores[m.id] ?? null;
                          return (
                            <Link
                              key={m.id}
                              href={`/match/${m.id}/watch`}
                              prefetch={false}
                              className="gch-live opacity-0 animate-float-up"
                              style={{ animationDelay: `${90 + i * 70}ms`, animationFillMode: 'forwards' }}
                            >
                              <span className="gch-tag gch-tag--sm">
                                <i className="gc-live-dot" aria-hidden="true" />
                                Live now{s ? `, over ${s.overs}` : ''}
                              </span>
                              <span className="min-w-0">
                                <strong className="gc-truncate">{home} vs {away}</strong>
                                <span className="gch-venue block gc-truncate">{m.venue || 'Venue TBA'}</span>
                              </span>
                              <span className="gch-livescore">{s ? `${s.runs}/${s.wickets}` : '—'}</span>
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* middle of the page: fixtures + highlights left, turfs + challenge right */}
                  <div className="grid gap-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:items-start opacity-0 animate-float-up" style={anim(160)}>
                    <div className="flex flex-col gap-10 min-w-0">
                      <FixtureList soon={soon} reminded={reminded} onRemind={toggleRemind} />
                      <HighlightsGrid clips={clips} />
                    </div>

                    <div className="flex flex-col gap-10 min-w-0">
                      {turfs.length > 0 && (
                        <section data-tour="turfs">
                          <HomeSectionHead title="Turfs near you" action="Nearby" href="/turfs" />
                          <div className="flex flex-col gap-3">
                            {turfs.slice(0, 2).map((t, i) => (
                              <div
                                key={t.id}
                                className="opacity-0 animate-float-up"
                                style={{ animationDelay: `${140 + i * 90}ms`, animationFillMode: 'forwards' }}
                              >
                                <TurfCard turf={t} king={findTurfKing(t, turfKings)} />
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      <div data-tour="challenge">
                        <ChallengeBoard />
                      </div>
                    </div>
                  </div>

                  {/* recently finished — the reference card, loser dimmed */}
                  {done.length > 0 && (
                    <section className="opacity-0 animate-float-up" style={anim(240)}>
                      <HomeSectionHead title="Recently finished" />
                      <div className="gc-mcgrid">
                        {done.slice(0, 3).map((m, i) => (
                          <div
                            key={m.id}
                            className="opacity-0 animate-float-up"
                            style={{ animationDelay: `${60 + i * 60}ms`, animationFillMode: 'forwards' }}
                          >
                            <MatchCard
                              match={toMatchCard(m, null)}
                              href={`/match/${m.id}/watch?tab=report`}
                              action="Scorecard"
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* finished Opening & Champion ceremonies — separate section like ended matches */}
                  <HomeEndedEventsSection streams={eventStreams} />
                </>
              )}
            </>
          )}
        </main>

        <Stitch className="mx-auto max-w-[1180px]" />
        <footer className="mx-auto w-full max-w-[1180px] px-4 sm:px-5 pt-8 pb-12 text-center">
          <p className="text-[12px] text-[var(--gc-text-3)] leading-relaxed">
            Gullycast &middot; Your local cricket, your own broadcast.<br />
            Made for the ground, not the boardroom.{' '}
            <button
              type="button"
              onClick={openUserTour}
              className="underline underline-offset-2 hover:text-[var(--gc-text)] transition-colors cursor-pointer"
            >
              Take the app tour
            </button>
            {' '}&middot;{' '}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-[var(--gc-text)] transition-colors">
              Privacy
            </Link>
            {' '}&middot;{' '}
            <Link href="/terms" className="underline underline-offset-2 hover:text-[var(--gc-text)] transition-colors">
              Terms
            </Link>
          </p>
        </footer>

        <UserTour ready={!loading} />
        <PWAInstallPrompt />
      </div>
    </AppShell>
  );
}
