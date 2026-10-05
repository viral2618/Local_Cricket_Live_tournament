'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import AppManual from '@/components/AppManual';
import PWAInstallPrompt from '@/components/PWAInstallPrompt';
import { Photo, TeamAvatar } from '@/components/Photo';
import { CricketCover } from '@/components/CricketCover';
import { Icon, type IconName } from '@/components/Icon';
import {
  BallChip, Button, Chip, EmptyState, MatchCard, SectionHead, SkeletonCard, StatusBadge, Stitch,
  type MatchCardData, type Status,
} from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { useAllLiveScores } from '@/hooks/useAllLiveScores';
import { apiFetch } from '@/lib/api';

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
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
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

/* Hero: the top live match, big photo, score strip */
function Hero({ match, score, viewers, onWatch }: {
  match: Match | null;
  score: { runs: number; wickets: number; overs: number; target?: number | null } | null;
  viewers: number;
  onWatch: () => void;
}) {
  /* the hero cover is generated from the two teams, so it can never be the
     wrong sport and costs nothing to load */
  const heroSeed = match?.id ?? 'empty';
  const heroHome = match ? (match.team_home || splitTitle(match.title)[0]) : 'Colony XI';
  const heroAway = match ? (match.team_away || splitTitle(match.title)[1]) : 'Lane 7 Boys';
  const heroStatus = match?.status === 'live' ? 'live' : 'upcoming';

  if (!match) {
    return (
      <div className="gc-card overflow-hidden">
        
        <div className="p-4 flex flex-col gap-3">
          <EmptyState
            art="radio"
            title="Nothing live right now"
            text="Turn on alerts and we will tell you the moment a match starts near you."
          />
        </div>
      </div>
    );
  }

  const [home, away] = match.team_home && match.team_away
    ? [match.team_home, match.team_away] : splitTitle(match.title);
  const need = score?.target ? score.target - score.runs : null;

  return (
    <article className="gc-card overflow-hidden">
      <div className="relative">
        <CricketCover
          seed={heroSeed}
          home={heroHome}
          away={heroAway}
          status={heroStatus}
          className="w-full"
          ratio="21/9"
        >
          {/* the teams sit on the cover, so it is never an empty plate */}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="flex items-center gap-3">
              <TeamAvatar team={heroHome} size="lg" ring />
              <span className="gc-micro" style={{ color: 'var(--gc-text-3)' }}>VS</span>
              <TeamAvatar team={heroAway} size="lg" ring />
            </span>
            <span
              className="text-[var(--gc-text)]"
              style={{
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 700, fontSize: 'clamp(22px, 3.2vw, 34px)', lineHeight: 1.05,
              }}
            >
              {heroHome} vs {heroAway}
            </span>
          </div>
        </CricketCover>

        <span className="absolute left-4 top-4 z-10">
          <StatusBadge status={match.status === 'live' ? 'live' : 'upcoming'} />
        </span>
      </div>

      <div className="p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <TeamAvatar team={match.team_logo_home || home} size="lg" />
          <TeamAvatar team={match.team_logo_away || away} size="lg" overlap />
          <div className="min-w-0 ml-1">
            <div className="gc-h2 gc-truncate">{home} vs {away}</div>
            <div className="text-[13px] text-[var(--gc-text-2)] flex items-center gap-1 mt-0.5">
              <Icon name="pin" size={13} />{match.venue}
            </div>
          </div>
        </div>

        {/* score strip on a solid block, never straight on the photo */}
        <div className="gc-card--flat border border-[var(--gc-border)] rounded-[12px] px-4 py-3 flex items-center gap-5">
          {score ? (
            <>
              <div>
                <div className="gc-label text-[10.5px] uppercase tracking-[.1em] text-[var(--gc-text-3)]">Score</div>
                <div className="flex items-baseline gap-2">
                  <span className="gc-score text-[34px] leading-none">{score.runs}/{score.wickets}</span>
                  <span className="text-[13px] text-[var(--gc-text-2)]">{score.overs} ov</span>
                </div>
              </div>
              {need != null && need > 0 && (
                <span className="gc-badge gc-badge--upcoming ml-auto">Need {need} off 20</span>
              )}
            </>
          ) : (
            <span className="text-[14px] text-[var(--gc-text-2)]">Starting {new Date(match.match_date).toLocaleString()}</span>
          )}
        </div>

        <div className="flex items-center gap-5 text-[12.5px] text-[var(--gc-text-2)]">
          <span className="inline-flex items-center gap-1.5"><Icon name="eye" size={14} />{viewers.toLocaleString()} watching</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="activity" size={14} />About 2 seconds behind</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="lg" icon="play" onClick={onWatch}>Watch live</Button>
          <Button size="lg" variant="secondary" icon="scoreboard" onClick={onWatch}>Scorecard</Button>
          <Button size="lg" variant="ghost" icon="bell" onClick={onWatch}>Remind me</Button>
        </div>
      </div>
    </article>
  );
}

/* â”€â”€ Turf card: photo on the left, price and amenities beside it â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const AMEN_ICON: Record<string, IconName> = {
  Floodlights: 'bolt', Parking: 'car', 'Open ground': 'boundary', Cafe: 'building',
  Nets: 'grid', Water: 'pin', 'Changing rooms': 'building',
};

function TurfCard({ turf, km }: { turf: Turf; km: string }) {
  return (
    <article className="gc-card p-3 flex gap-3 items-stretch">
      <div className="relative w-[104px] shrink-0 rounded-[8px] overflow-hidden">
        <Photo photo="batNets" w={320} ratio="1/1" />
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="gc-h3 gc-truncate">{turf.name}</div>
          <div className="gc-score text-[15px] text-[var(--gc-green-ink)] whitespace-nowrap">
            &#8377;{turf.price_per_hour}
            <span className="text-[11px] font-sans font-medium text-[var(--gc-text-3)]">/hr</span>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-[var(--gc-text-3)]">
          <span className="inline-flex items-center gap-1"><Icon name="pin" size={12} />{km} away</span>
          {turf.opening_time && (
            <span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{turf.opening_time} to {turf.closing_time}</span>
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

/* â”€â”€ Home â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
export default function Home() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [matches, setMatches] = useState<Match[]>([]);
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [reminded, setReminded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }

    apiFetch('/api/matches', {}, token || undefined).then(setMatches).catch(() => setMatches([])).finally(() => setLoading(false));
    apiFetch('/api/turfs').then((r) => setTurfs(Array.isArray(r) ? r : r?.turfs || [])).catch(() => setTurfs([]));
  }, [_hasHydrated]);

  const q = searchQuery.trim().toLowerCase();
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

  if (!_hasHydrated) return null;

  const showEmpty = !loading && matches.length === 0;
  const showNoResults = !loading && filtered.length === 0 && matches.length > 0;

  return (
    <AppShell liveCount={live.length} onSearch={setSearchQuery}>
      <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)]">

        <main className="mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-7 flex flex-col gap-10">

          {/* Hero */}
          <section>
            <Hero
              match={heroMatch}
              score={heroScore}
              viewers={1243}
              onWatch={() => heroMatch && watch(heroMatch.id)}
            />
          </section>

          {/* Loading */}
          {loading && (
            <section>
              <SkeletonCard />
              <div className="gc-rail mt-6">
                <SkeletonCard /><SkeletonCard /><SkeletonCard />
              </div>
            </section>
          )}

          {/* No results for the search */}
          {showNoResults && (
            <div className="gc-card">
              <EmptyState
                art="search"
                title="No matches found"
                text={`We could not find a team or venue by "${searchQuery}". Try a shorter word.`}
                action="Clear search"
                onAction={() => setSearchQuery('')}
              />
            </div>
          )}

          {/* Nothing at all */}
          {showEmpty && (
            <div className="gc-card">
              <EmptyState
                art="ball"
                title="No matches yet"
                text="When a ground goes live it will show up here. Pull down to refresh."
              />
            </div>
          )}

          {!loading && !showEmpty && !showNoResults && (
            <>
              {/* Live now â€” rail of photo cards */}
              {live.length > 0 && (
                <section>
                  <SectionHead title="Live now" action="All matches" href="/matches" />
                  <div className="gc-rail">
                    {live.map((m) => (
                      <MatchCard key={m.id} match={toCard(m, scores[m.id] ?? null)} href={`/match/${m.id}/watch`} />
                    ))}
                  </div>
                </section>
              )}

              {/* Starting soon â€” wide rail with a remind bell */}
              {soon.length > 0 && (
                <section>
                  <SectionHead title="Starting soon" action="Full schedule" href="/matches" />
                  <div className="gc-rail gc-rail--wide">
                    {soon.map((m) => {
                      const c = toCard(m, null);
                      return (
                        <article key={m.id} className="gc-card flex items-center gap-3 p-3">
                          <div className="relative w-[76px] shrink-0 rounded-[8px] overflow-hidden">
                            <Photo photo="batStumps" w={240} ratio="3/2" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[14px] font-bold gc-truncate">{c.home} vs {c.away}</div>
                            <div className="text-[12px] text-[var(--gc-text-3)] gc-truncate">
                              {c.starts} &middot; {c.format}
                            </div>
                            <div className="text-[12px] text-[var(--gc-text-3)] gc-truncate flex items-center gap-1">
                              <Icon name="pin" size={11} />{c.venue}
                            </div>
                          </div>
                          <button
                            onClick={() => setReminded((r) => ({ ...r, [m.id]: !r[m.id] }))}
                            aria-label={reminded[m.id] ? `Reminder set for ${c.home} vs ${c.away}` : `Remind me for ${c.home} vs ${c.away}`}
                            aria-pressed={!!reminded[m.id]}
                            className={`shrink-0 w-9 h-9 grid place-items-center rounded-[10px] border transition-colors ${
                              reminded[m.id]
                                ? 'bg-[var(--gc-brand-press)] border-[var(--gc-brand-press)] text-[#fff8f2]'
                                : 'bg-[var(--gc-raised)] border-[var(--gc-border-strong)] text-[var(--gc-text-2)]'
                            }`}
                          >
                            <Icon name={reminded[m.id] ? 'check' : 'bell'} size={17} />
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Latest highlights */}
              <section>
                <SectionHead title="Latest highlights" action="All highlights" href="/matches" />
                <div className="gc-rail">
                  {[
                    { photo: 'batLoft', type: '6', over: '16.4 overs', batter: 'R. Tambe', label: 'Six, over deep square leg' },
                    { photo: 'bowlDeliver', type: 'W', over: '15.3 overs', batter: 'A. Shaikh', label: 'Wicket, bowled' },
                    { photo: 'batNets', type: '4', over: '15.1 overs', batter: 'S. Kadam', label: 'Four, off the pads' },
                    { photo: 'batDrive', type: '6', over: '13.2 overs', batter: 'R. Tambe', label: 'Six, straight' },
                  ].map((h) => (
                    <article key={h.over + h.type} className="gc-card overflow-hidden">
                      <div className="relative">
                        <Photo photo={h.photo} w={420} ratio="16/9" scrim="soft" />
                        <span className="absolute inset-0 grid place-items-center">
                          <span className="w-9 h-9 rounded-full grid place-items-center bg-[rgba(21,18,16,.74)] border border-[rgba(243,236,224,.3)] text-[#f3ece0]">
                            <Icon name="play" size={16} />
                          </span>
                        </span>
                        <span className="absolute right-2 bottom-2 gc-badge bg-[rgba(21,18,16,.8)] text-[#f3ece0] border border-[rgba(243,236,224,.2)]">
                          0:0{h.type === 'W' ? '9' : '4'}
                        </span>
                      </div>
                      <div className="p-3">
                        <div className="flex items-center gap-2 mb-1">
                          <BallChip code={h.type} size="sm" />
                          <span className="text-[11px] text-[var(--gc-text-3)]">{h.over}</span>
                        </div>
                        <div className="text-[14px] font-semibold gc-truncate">{h.label}</div>
                        <div className="text-[12px] text-[var(--gc-text-3)]">{h.batter}</div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {/* Turfs near you */}
              {turfs.length > 0 && (
                <section>
                  <SectionHead title="Turfs near you" action="Nearby" href="/turfs" />
                  <div className="gc-card p-3 flex flex-col gap-3 lg:flex-row">
                    <div className="relative lg:w-[300px] shrink-0 rounded-[12px] overflow-hidden border border-[var(--gc-border)]">
                      <Photo photo="batNets" w={640} ratio="4/3" />
                      <span className="absolute left-3 bottom-3 gc-badge bg-[rgba(21,18,16,.82)] text-[#f3ece0] border border-[rgba(243,236,224,.2)]">
                        <Icon name="pin" size={12} />{turfs.length} nearby
                      </span>
                    </div>
                    <div className="flex-1 flex flex-col gap-3 min-w-0">
                      {turfs.slice(0, 2).map((t, i) => (
                        <TurfCard key={t.id} turf={t} km={i === 0 ? '1.4 km' : '2.8 km'} />
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* Challenge a team */}
              <section>
                <article className="gc-card overflow-hidden">
                  <div className="relative">
                    <Photo photo="crowd" w={1100} ratio="21/9" scrim="bottom" />
                  </div>
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                    <span className="w-10 h-10 grid place-items-center rounded-[10px] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)] shrink-0">
                      <Icon name="bats" size={20} />
                    </span>
                    <div className="flex-1">
                      <h2 className="gc-h3">Challenge a team</h2>
                      <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1">
                        Four teams within 25 km are looking for a game this weekend.
                      </p>
                    </div>
                    <Button variant="ochre" icon="send">Send a challenge</Button>
                  </div>
                </article>
              </section>

              {/* Recently finished */}
              {done.length > 0 && (
                <section>
                  <SectionHead title="Recently finished" />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {done.slice(0, 3).map((m) => (
                      <MatchCard key={m.id} match={toCard(m, null)} href={`/match/${m.id}/summary`} />
                    ))}
                  </div>
                </section>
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
