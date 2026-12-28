export type DrsReviewType = 'run_out' | 'stumping' | 'caught' | 'lbw' | 'boundary';
export type DrsReviewSide = 'batting' | 'bowling';
export type DrsTeamSlot = 'home' | 'away';
export type DrsDecision = 'out' | 'not_out' | 'umpires_call';
export type DrsVoteChoice = 'out' | 'not_out';
export type DrsOutcome = 'retained' | 'lost';

export interface DrsVotes {
  out: number;
  notOut: number;
}

export interface DrsReviewPublic {
  id: string;
  matchId: string;
  type: DrsReviewType;
  reviewingSide: DrsReviewSide;
  reviewingTeamSlot: DrsTeamSlot;
  reviewingTeamName: string;
  note: string;
  ytSeconds: number | null;
  ytVideoId?: string | null;
  clipStartSec: number | null;
  clipEndSec: number | null;
  incidentLabel?: string;
  startedAt: number;
  phase: 'reviewing' | 'decided';
  votes: DrsVotes;
  decision?: DrsDecision;
  outcome?: DrsOutcome;
  decidedAt?: number;
}

export interface DrsStatePublic {
  matchId: string;
  reviewsLeft: Record<DrsTeamSlot, number>;
  active: DrsReviewPublic | null;
  history: DrsReviewPublic[];
}

interface DrsReviewInternal extends DrsReviewPublic {
  voterMap: Map<string, DrsVoteChoice>;
}

interface DrsMatchStore {
  reviewsLeft: Record<DrsTeamSlot, number>;
  active: DrsReviewInternal | null;
  history: DrsReviewPublic[];
}

export const DEFAULT_DRS_REVIEWS = 2;
const VALID_TYPES = new Set<DrsReviewType>(['run_out', 'stumping', 'caught', 'lbw', 'boundary']);
const VALID_DECISIONS = new Set<DrsDecision>(['out', 'not_out', 'umpires_call']);

const stores = new Map<string, DrsMatchStore>();

function getOrCreate(matchId: string): DrsMatchStore {
  let store = stores.get(matchId);
  if (!store) {
    store = {
      reviewsLeft: { home: DEFAULT_DRS_REVIEWS, away: DEFAULT_DRS_REVIEWS },
      active: null,
      history: [],
    };
    stores.set(matchId, store);
  }
  return store;
}

function stripVoters(r: DrsReviewInternal): DrsReviewPublic {
  const { voterMap: _v, ...pub } = r;
  return { ...pub, votes: { ...pub.votes } };
}

const DECIDED_TTL_MS = 20_000;

export function getDrsStatePublic(matchId: string): DrsStatePublic {
  const store = getOrCreate(matchId);
  if (
    store.active &&
    store.active.phase === 'decided' &&
    typeof store.active.decidedAt === 'number' &&
    Date.now() - store.active.decidedAt > DECIDED_TTL_MS
  ) {
    store.active = null;
  }
  return {
    matchId,
    reviewsLeft: { ...store.reviewsLeft },
    active: store.active ? stripVoters(store.active) : null,
    history: store.history.slice(-10),
  };
}

export function hasDrsActivity(matchId: string): boolean {
  const store = stores.get(matchId);
  if (!store) return false;
  return Boolean(store.active || store.history.length > 0);
}

export function startDrsReview(
  matchId: string,
  input: {
    id: string;
    type: unknown;
    reviewingSide: unknown;
    reviewingTeamSlot?: unknown;
    reviewingTeamName?: unknown;
    note?: unknown;
    ytSeconds?: number | null;
    ytVideoId?: string | null;
    clipStartSec?: number | null;
    clipEndSec?: number | null;
    incidentLabel?: unknown;
    nowMs?: number;
  }
): { ok: true; state: DrsStatePublic } | { ok: false; error: string } {
  const type = String(input.type || '') as DrsReviewType;
  if (!VALID_TYPES.has(type)) {
    return { ok: false, error: 'Invalid review type' };
  }
  const reviewingSide: DrsReviewSide = input.reviewingSide === 'bowling' ? 'bowling' : 'batting';
  const reviewingTeamSlot: DrsTeamSlot = input.reviewingTeamSlot === 'away' ? 'away' : 'home';
  const reviewingTeamName = String(input.reviewingTeamName || (reviewingTeamSlot === 'away' ? 'Away Team' : 'Home Team')).slice(0, 60);
  const note = String(input.note || '').trim().slice(0, 120);
  const incidentLabel = input.incidentLabel ? String(input.incidentLabel).trim().slice(0, 80) : undefined;

  const store = getOrCreate(matchId);
  if (store.active && store.active.phase === 'reviewing') {
    return { ok: false, error: 'A DRS review is already in progress' };
  }
  if (type !== 'boundary' && store.reviewsLeft[reviewingTeamSlot] <= 0) {
    return { ok: false, error: `${reviewingTeamName} has no reviews left` };
  }

  const ytSeconds =
    typeof input.ytSeconds === 'number' && Number.isFinite(input.ytSeconds) && input.ytSeconds >= 0
      ? Math.round(input.ytSeconds)
      : null;

  let clipStartSec: number | null =
    typeof input.clipStartSec === 'number' && Number.isFinite(input.clipStartSec) && input.clipStartSec >= 0
      ? Math.round(input.clipStartSec)
      : null;
  let clipEndSec: number | null =
    typeof input.clipEndSec === 'number' && Number.isFinite(input.clipEndSec) && input.clipEndSec > 0
      ? Math.round(input.clipEndSec)
      : null;

  const rawYtId = typeof input.ytVideoId === 'string' ? input.ytVideoId.trim() : '';
  const ytVideoId = /^[A-Za-z0-9_-]{11}$/.test(rawYtId) ? rawYtId : null;

  if (ytSeconds !== null && (clipStartSec === null || clipEndSec === null || clipEndSec <= clipStartSec)) {
    // Tight 10s delivery window centered around the exact incident moment (-5s, +5s)
    clipStartSec = Math.max(0, ytSeconds - 5);
    clipEndSec = clipStartSec + 10;
  }

  store.active = {
    id: input.id,
    matchId,
    type,
    reviewingSide,
    reviewingTeamSlot,
    reviewingTeamName,
    note,
    ytSeconds,
    ytVideoId,
    clipStartSec,
    clipEndSec,
    incidentLabel,
    startedAt: input.nowMs ?? Date.now(),
    phase: 'reviewing',
    votes: { out: 0, notOut: 0 },
    voterMap: new Map(),
  };

  return { ok: true, state: getDrsStatePublic(matchId) };
}

export function castDrsVote(
  matchId: string,
  reviewId: string,
  voterKey: string,
  rawVote: unknown
): { ok: true; state: DrsStatePublic } | { ok: false; error: string } {
  const vote: DrsVoteChoice | null = rawVote === 'out' ? 'out' : rawVote === 'not_out' ? 'not_out' : null;
  if (!vote) return { ok: false, error: 'Invalid vote' };
  if (!voterKey) return { ok: false, error: 'Missing voter' };

  const store = stores.get(matchId);
  if (!store?.active || store.active.phase !== 'reviewing') {
    return { ok: false, error: 'No active review to vote on' };
  }
  if (reviewId && store.active.id !== reviewId) {
    return { ok: false, error: 'Review expired' };
  }

  const prev = store.active.voterMap.get(voterKey);
  if (prev === vote) {
    return { ok: true, state: getDrsStatePublic(matchId) };
  }
  if (prev === 'out') store.active.votes.out = Math.max(0, store.active.votes.out - 1);
  if (prev === 'not_out') store.active.votes.notOut = Math.max(0, store.active.votes.notOut - 1);

  store.active.voterMap.set(voterKey, vote);
  if (vote === 'out') store.active.votes.out += 1;
  else store.active.votes.notOut += 1;

  return { ok: true, state: getDrsStatePublic(matchId) };
}

export function resolveDrsOutcome(
  type: DrsReviewType,
  reviewingSide: DrsReviewSide,
  decision: DrsDecision
): DrsOutcome {
  if (decision === 'umpires_call') return 'retained';
  if (type === 'boundary') return 'retained';
  if (reviewingSide === 'batting') {
    return decision === 'not_out' ? 'retained' : 'lost';
  }
  return decision === 'out' ? 'retained' : 'lost';
}

export function decideDrsReview(
  matchId: string,
  rawDecision: unknown,
  nowMs?: number
): { ok: true; state: DrsStatePublic } | { ok: false; error: string } {
  const decision = String(rawDecision || '') as DrsDecision;
  if (!VALID_DECISIONS.has(decision)) {
    return { ok: false, error: 'Invalid DRS decision' };
  }
  const store = stores.get(matchId);
  if (!store?.active || store.active.phase !== 'reviewing') {
    return { ok: false, error: 'No active review' };
  }

  const outcome = resolveDrsOutcome(store.active.type, store.active.reviewingSide, decision);
  if (outcome === 'lost' && store.active.type !== 'boundary') {
    const slot = store.active.reviewingTeamSlot;
    store.reviewsLeft[slot] = Math.max(0, store.reviewsLeft[slot] - 1);
  }

  store.active.phase = 'decided';
  store.active.decision = decision;
  store.active.outcome = outcome;
  store.active.decidedAt = nowMs ?? Date.now();

  const pub = stripVoters(store.active);
  store.history.push(pub);
  if (store.history.length > 10) store.history.splice(0, store.history.length - 10);

  return { ok: true, state: getDrsStatePublic(matchId) };
}

export function closeDrsReview(matchId: string): DrsStatePublic {
  const store = getOrCreate(matchId);
  store.active = null;
  return getDrsStatePublic(matchId);
}

export function clearDrsMatch(matchId: string): void {
  stores.delete(matchId);
}
