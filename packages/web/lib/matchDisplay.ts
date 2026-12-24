import type { MatchCardData, Status } from '@/components/Ui';
import type { MatchScore } from '@/lib/scoring';

export interface MatchDisplaySource {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
}

/* Split "A vs B" into two team names. The title is used as fallback when
   explicit team_home / team_away fields are missing. */
export function splitTitle(title: string): [string, string] {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-\u2013\u2014?"|,]|$)/i);
  return m ? [m[1].trim(), m[2].trim()] : [title, 'Guests'];
}

export function teamPair(m: Pick<MatchDisplaySource, 'title' | 'team_home' | 'team_away'>): [string, string] {
  return m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
}

export function matchStatusOf(m: Pick<MatchDisplaySource, 'status'>): Status {
  return m.status === 'live' ? 'live' : m.status === 'completed' ? 'done' : 'upcoming';
}

/* The chase line: "Need 36 off 20 balls" once the second innings is on */
export function chaseText(score: MatchScore | null): string | undefined {
  if (!score || score.inning !== 2 || score.target == null) return undefined;
  const need = score.target - score.runs;
  if (need <= 0) return undefined;
  const ballsLeft = score.totalOvers != null
    ? Math.max(1, Math.round((score.totalOvers - score.overs) * 6))
    : undefined;
  return ballsLeft != null ? `Need ${need} off ${ballsLeft} balls` : undefined;
}

/* "Yesterday" / "2 days ago" for finished match cards */
export function agoNote(dateStr: string): string | undefined {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return undefined;
  const midnight0 = new Date();
  midnight0.setHours(0, 0, 0, 0);
  const days = Math.floor((midnight0.getTime() - new Date(d).setHours(12, 0, 0, 0)) / 864e5);
  if (days < 0) return 'Today';
  if (days === 0) return 'Yesterday';
  return days === 1 ? '2 days ago' : `${days + 1} days ago`;
}

export function toMatchCard(
  m: MatchDisplaySource,
  score: MatchScore | null,
  options?: { includeStartsNote?: boolean },
): MatchCardData {
  const [home, away] = teamPair(m);
  const st = matchStatusOf(m);
  const includeStartsNote = options?.includeStartsNote ?? false;

  const d = new Date(m.match_date);
  const ok = !Number.isNaN(d.getTime());
  const now = new Date();
  const isToday = ok && d.toDateString() === now.toDateString();
  const isTmrw = ok && d.toDateString() === new Date(now.getTime() + 864e5).toDateString();
  const time = ok ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'TBA';

  const batting: 'home' | 'away' | undefined = score
    ? (score.battingTeam === away ? 'away' : 'home')
    : undefined;

  const chase = chaseText(score);
  const chasing = includeStartsNote
    ? (st === 'live' ? score?.inning === 2 : undefined)
    : Boolean(chase);

  return {
    id: m.id,
    home,
    away,
    homeLogo: m.team_logo_home || null,
    awayLogo: m.team_logo_away || null,
    status: st,
    venue: includeStartsNote ? (m.venue || 'Venue TBA') : m.venue,
    batting,
    chasing,
    overTag: score ? `over ${score.overs}` : undefined,
    homeScore: batting === 'home' && score ? `${score.runs}/${score.wickets}` : undefined,
    homeOvers: batting === 'home' && score ? `${score.overs} overs` : undefined,
    awayScore: batting === 'away' && score ? `${score.runs}/${score.wickets}` : undefined,
    awayOvers: batting === 'away' && score ? `${score.overs} overs` : undefined,
    lastBalls: score?.lastBalls,
    chase,
    doneNote: st === 'done' ? agoNote(m.match_date) : undefined,
    starts: st === 'upcoming'
      ? (includeStartsNote
          ? (ok ? `${d.toLocaleDateString(undefined, { weekday: 'short' })}, ${time}` : undefined)
          : new Date(m.match_date).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }))
      : undefined,
    ...(includeStartsNote
      ? {
          startsNote: st === 'upcoming' && ok
            ? isToday ? 'Today' : isTmrw ? 'Tomorrow' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
            : undefined,
        }
      : {}),
  };
}
