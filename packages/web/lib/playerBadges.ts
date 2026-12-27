export type RankTierId =
  | 'unranked'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'champion'
  | 'grand_champion';

export interface RankTierInfo {
  id: RankTierId;
  division: 1 | 2 | 3 | null;
  tierName: string;
  label: string;
  shortLabel: string;
  minPoints: number;
  nextPoints: number | null;
  nextLabel: string | null;
  progressPct: number;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
  inkColor: string;
}

export interface BadgePlayerInput {
  name: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  ballsBowled?: number;
  runsConceded?: number;
  strikeRate: number;
  economy: number;
  bestScore: number;
  impactScore: number;
  claimed?: boolean;
  claimStatus?: 'unclaimed' | 'pending' | 'verified';
}

export interface ImpactPointsRule {
  id: 'runs' | 'fours' | 'sixes' | 'wickets';
  label: string;
  pointsPerUnit: number;
  note: string;
}

export const IMPACT_POINTS_RULES: ImpactPointsRule[] = [
  { id: 'runs', label: 'Every Run Scored', pointsPerUnit: 1, note: '+1 pt per run off the bat' },
  { id: 'fours', label: 'Boundary Four Bonus', pointsPerUnit: 2, note: '+2 bonus pts (6 total incl. 4 runs)' },
  { id: 'sixes', label: 'Maximum Six Bonus', pointsPerUnit: 6, note: '+6 bonus pts (12 total incl. 6 runs)' },
  { id: 'wickets', label: 'Wicket Taken', pointsPerUnit: 22, note: '+22 pts for every dismissal' },
];

export interface ImpactBreakdown {
  runPoints: number;
  fourBonusPoints: number;
  sixBonusPoints: number;
  wicketPoints: number;
  calculatedTotal: number;
}

export function getImpactPointsBreakdown(player: Pick<BadgePlayerInput, 'runs' | 'fours' | 'sixes' | 'wickets'>): ImpactBreakdown {
  const runs = Math.max(0, Number(player.runs) || 0);
  const fours = Math.max(0, Number(player.fours) || 0);
  const sixes = Math.max(0, Number(player.sixes) || 0);
  const wickets = Math.max(0, Number(player.wickets) || 0);
  const runPoints = runs;
  const fourBonusPoints = fours * 2;
  const sixBonusPoints = sixes * 6;
  const wicketPoints = wickets * 22;
  return {
    runPoints,
    fourBonusPoints,
    sixBonusPoints,
    wicketPoints,
    calculatedTotal: Math.round(runPoints + fourBonusPoints + sixBonusPoints + wicketPoints),
  };
}

export interface TierLadderStep {
  id: RankTierId;
  division: 1 | 2 | 3 | null;
  tierName: string;
  label: string;
  shortLabel: string;
  minPoints: number;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
  inkColor: string;
}

const DIV_ROMAN: Record<1 | 2 | 3, string> = { 1: 'I', 2: 'II', 3: 'III' };

export const RANK_TIER_LADDER: TierLadderStep[] = [
  {
    id: 'unranked',
    division: null,
    tierName: 'Unranked',
    label: 'Unranked',
    shortLabel: 'UNR',
    minPoints: 0,
    primaryColor: '#6B7280',
    secondaryColor: '#374151',
    glowColor: 'rgba(107, 114, 128, 0.25)',
    inkColor: '#D1D5DB',
  },
  {
    id: 'bronze',
    division: 1,
    tierName: 'Bronze',
    label: 'Bronze I',
    shortLabel: 'BRZ I',
    minPoints: 1,
    primaryColor: '#D48447',
    secondaryColor: '#7C3E18',
    glowColor: 'rgba(212, 132, 71, 0.35)',
    inkColor: '#FDBA74',
  },
  {
    id: 'bronze',
    division: 2,
    tierName: 'Bronze',
    label: 'Bronze II',
    shortLabel: 'BRZ II',
    minPoints: 75,
    primaryColor: '#D98C4E',
    secondaryColor: '#84441A',
    glowColor: 'rgba(217, 140, 78, 0.38)',
    inkColor: '#FDBA74',
  },
  {
    id: 'bronze',
    division: 3,
    tierName: 'Bronze',
    label: 'Bronze III',
    shortLabel: 'BRZ III',
    minPoints: 150,
    primaryColor: '#E59A58',
    secondaryColor: '#8F491D',
    glowColor: 'rgba(229, 154, 88, 0.42)',
    inkColor: '#FED7AA',
  },
  {
    id: 'silver',
    division: 1,
    tierName: 'Silver',
    label: 'Silver I',
    shortLabel: 'SLV I',
    minPoints: 250,
    primaryColor: '#CBD5E1',
    secondaryColor: '#64748B',
    glowColor: 'rgba(203, 213, 225, 0.35)',
    inkColor: '#E2E8F0',
  },
  {
    id: 'silver',
    division: 2,
    tierName: 'Silver',
    label: 'Silver II',
    shortLabel: 'SLV II',
    minPoints: 400,
    primaryColor: '#DCE4EE',
    secondaryColor: '#748398',
    glowColor: 'rgba(220, 228, 238, 0.4)',
    inkColor: '#F1F5F9',
  },
  {
    id: 'silver',
    division: 3,
    tierName: 'Silver',
    label: 'Silver III',
    shortLabel: 'SLV III',
    minPoints: 600,
    primaryColor: '#EDF2F7',
    secondaryColor: '#8595AB',
    glowColor: 'rgba(237, 242, 247, 0.45)',
    inkColor: '#FFFFFF',
  },
  {
    id: 'gold',
    division: 1,
    tierName: 'Gold',
    label: 'Gold I',
    shortLabel: 'GLD I',
    minPoints: 850,
    primaryColor: '#F5B82E',
    secondaryColor: '#9A6307',
    glowColor: 'rgba(245, 184, 46, 0.4)',
    inkColor: '#FDE68A',
  },
  {
    id: 'gold',
    division: 2,
    tierName: 'Gold',
    label: 'Gold II',
    shortLabel: 'GLD II',
    minPoints: 1150,
    primaryColor: '#F9C73D',
    secondaryColor: '#AB710A',
    glowColor: 'rgba(249, 199, 61, 0.45)',
    inkColor: '#FEF08A',
  },
  {
    id: 'gold',
    division: 3,
    tierName: 'Gold',
    label: 'Gold III',
    shortLabel: 'GLD III',
    minPoints: 1500,
    primaryColor: '#FFD65A',
    secondaryColor: '#BC7C0D',
    glowColor: 'rgba(255, 214, 90, 0.5)',
    inkColor: '#FEF9C3',
  },
  {
    id: 'platinum',
    division: 1,
    tierName: 'Platinum',
    label: 'Platinum I',
    shortLabel: 'PLT I',
    minPoints: 1900,
    primaryColor: '#7CE4F8',
    secondaryColor: '#0E7490',
    glowColor: 'rgba(124, 228, 248, 0.45)',
    inkColor: '#CFFAFE',
  },
  {
    id: 'platinum',
    division: 2,
    tierName: 'Platinum',
    label: 'Platinum II',
    shortLabel: 'PLT II',
    minPoints: 2400,
    primaryColor: '#95ECFC',
    secondaryColor: '#1187A8',
    glowColor: 'rgba(149, 236, 252, 0.5)',
    inkColor: '#E0F7FA',
  },
  {
    id: 'platinum',
    division: 3,
    tierName: 'Platinum',
    label: 'Platinum III',
    shortLabel: 'PLT III',
    minPoints: 3000,
    primaryColor: '#B5F3FF',
    secondaryColor: '#169DC2',
    glowColor: 'rgba(181, 243, 255, 0.55)',
    inkColor: '#ECFEFF',
  },
  {
    id: 'diamond',
    division: 1,
    tierName: 'Diamond',
    label: 'Diamond I',
    shortLabel: 'DIA I',
    minPoints: 3800,
    primaryColor: '#3B96FF',
    secondaryColor: '#1D4ED8',
    glowColor: 'rgba(59, 150, 255, 0.5)',
    inkColor: '#BFDBFE',
  },
  {
    id: 'diamond',
    division: 2,
    tierName: 'Diamond',
    label: 'Diamond II',
    shortLabel: 'DIA II',
    minPoints: 4800,
    primaryColor: '#56A7FF',
    secondaryColor: '#2563EB',
    glowColor: 'rgba(86, 167, 255, 0.55)',
    inkColor: '#DBEAFE',
  },
  {
    id: 'diamond',
    division: 3,
    tierName: 'Diamond',
    label: 'Diamond III',
    shortLabel: 'DIA III',
    minPoints: 6000,
    primaryColor: '#75BAFF',
    secondaryColor: '#2E72F5',
    glowColor: 'rgba(117, 186, 255, 0.6)',
    inkColor: '#EFF6FF',
  },
  {
    id: 'champion',
    division: 1,
    tierName: 'Champion',
    label: 'Champion I',
    shortLabel: 'CHP I',
    minPoints: 7500,
    primaryColor: '#C48AFF',
    secondaryColor: '#6D28D9',
    glowColor: 'rgba(196, 138, 255, 0.55)',
    inkColor: '#EDE9FE',
  },
  {
    id: 'champion',
    division: 2,
    tierName: 'Champion',
    label: 'Champion II',
    shortLabel: 'CHP II',
    minPoints: 9500,
    primaryColor: '#D1A0FF',
    secondaryColor: '#7C3AED',
    glowColor: 'rgba(209, 160, 255, 0.6)',
    inkColor: '#F3E8FF',
  },
  {
    id: 'champion',
    division: 3,
    tierName: 'Champion',
    label: 'Champion III',
    shortLabel: 'CHP III',
    minPoints: 12000,
    primaryColor: '#DFB8FF',
    secondaryColor: '#8B5CF6',
    glowColor: 'rgba(223, 184, 255, 0.65)',
    inkColor: '#FAF5FF',
  },
  {
    id: 'grand_champion',
    division: null,
    tierName: 'Grand Champion',
    label: 'Grand Champion',
    shortLabel: 'GC MAX',
    minPoints: 15000,
    primaryColor: '#F0ABFC',
    secondaryColor: '#A21CAF',
    glowColor: 'rgba(240, 171, 252, 0.7)',
    inkColor: '#FDF4FF',
  },
];

export const RANK_TIER_GROUPS: {
  id: RankTierId;
  tierName: string;
  rangeText: string;
  divisions: TierLadderStep[];
}[] = [
  { id: 'grand_champion', tierName: 'Grand Champion', rangeText: '15,000+ pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'grand_champion') },
  { id: 'champion', tierName: 'Champion', rangeText: '7,500 – 14,999 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'champion') },
  { id: 'diamond', tierName: 'Diamond', rangeText: '3,800 – 7,499 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'diamond') },
  { id: 'platinum', tierName: 'Platinum', rangeText: '1,900 – 3,799 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'platinum') },
  { id: 'gold', tierName: 'Gold', rangeText: '850 – 1,899 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'gold') },
  { id: 'silver', tierName: 'Silver', rangeText: '250 – 849 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'silver') },
  { id: 'bronze', tierName: 'Bronze', rangeText: '1 – 249 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'bronze') },
  { id: 'unranked', tierName: 'Unranked', rangeText: '0 pts', divisions: RANK_TIER_LADDER.filter((s) => s.id === 'unranked') },
];

function safeNonNeg(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function getPlayerRankTier(impactScore: number): RankTierInfo {
  const score = Math.round(safeNonNeg(impactScore));
  let idx = 0;
  for (let i = RANK_TIER_LADDER.length - 1; i >= 0; i--) {
    if (score >= RANK_TIER_LADDER[i].minPoints) {
      idx = i;
      break;
    }
  }
  const cur = RANK_TIER_LADDER[idx];
  const next = idx < RANK_TIER_LADDER.length - 1 ? RANK_TIER_LADDER[idx + 1] : null;
  const span = next ? Math.max(1, next.minPoints - cur.minPoints) : 1;
  const progressPct = next
    ? Math.max(0, Math.min(100, Math.round(((score - cur.minPoints) / span) * 100)))
    : 100;

  return {
    ...cur,
    nextPoints: next ? next.minPoints : null,
    nextLabel: next ? next.label : null,
    progressPct,
  };
}

export type AchievementId =
  | 'sixer_king'
  | 'boundary_artist'
  | 'fifty_club'
  | 'century_titan'
  | 'strike_sniper'
  | 'wicket_hunter'
  | 'economy_boss'
  | 'all_rounder'
  | 'podium_elite'
  | 'ground_veteran'
  | 'verified_pro';

export type AchievementRarity = 'legendary' | 'epic' | 'rare' | 'verified';

export interface PlayerAchievement {
  id: AchievementId;
  title: string;
  shortTitle: string;
  criteria: string;
  pointsHint: string;
  rarity: AchievementRarity;
  accent: string;
  unlocked: boolean;
  progressText: string;
}

export function getPlayerAchievements(player: BadgePlayerInput, rank?: number): PlayerAchievement[] {
  const matches = safeNonNeg(player.matches);
  const runs = safeNonNeg(player.runs);
  const fours = safeNonNeg(player.fours);
  const sixes = safeNonNeg(player.sixes);
  const wickets = safeNonNeg(player.wickets);
  const sr = safeNonNeg(player.strikeRate);
  const econ = safeNonNeg(player.economy);
  const best = safeNonNeg(player.bestScore);
  const ballsBowled = safeNonNeg(player.ballsBowled);
  const impactScore = safeNonNeg(player.impactScore);
  const cleanRank = typeof rank === 'number' && Number.isFinite(rank) && rank >= 1 ? Math.floor(rank) : undefined;
  const isVerified = player.claimStatus === 'verified' || Boolean(player.claimed);

  const list: PlayerAchievement[] = [
    {
      id: 'podium_elite',
      title: 'Podium Elite',
      shortTitle: 'Top 3',
      criteria: 'Rank #1 – #3 on Leaderboard',
      pointsHint: 'Standings Crown',
      rarity: 'legendary',
      accent: '#F59E0B',
      unlocked: typeof cleanRank === 'number' && cleanRank <= 3 && impactScore > 0,
      progressText: typeof cleanRank === 'number' ? `Rank #${cleanRank}` : 'Unranked',
    },
    {
      id: 'century_titan',
      title: 'Century Titan',
      shortTitle: '100+ Knock',
      criteria: 'Score 100+ runs in an innings',
      pointsHint: '+100+ base pts',
      rarity: 'legendary',
      accent: '#E879F9',
      unlocked: best >= 100,
      progressText: `Best ${best}/100`,
    },
    {
      id: 'sixer_king',
      title: 'Sixer King',
      shortTitle: `${sixes >= 15 ? 'Super Sixer' : '5+ Sixes'}`,
      criteria: 'Smash 5+ sixes (+6 bonus pts each)',
      pointsHint: `+${sixes * 6} bonus pts`,
      rarity: sixes >= 15 ? 'legendary' : 'epic',
      accent: '#F97316',
      unlocked: sixes >= 5,
      progressText: `${Math.min(sixes, 5)}/5 sixes`,
    },
    {
      id: 'fifty_club',
      title: 'Fifty Club',
      shortTitle: '50+ HS',
      criteria: 'Best innings score of 50+ runs',
      pointsHint: 'Milestone Knock',
      rarity: 'epic',
      accent: '#38BDF8',
      unlocked: best >= 50,
      progressText: `Best ${Math.min(best, 50)}/50`,
    },
    {
      id: 'wicket_hunter',
      title: 'Wicket Hunter',
      shortTitle: `${wickets >= 8 ? 'Spearhead' : '3+ Wkts'}`,
      criteria: 'Take 3+ wickets (+22 pts each)',
      pointsHint: `+${wickets * 22} wkt pts`,
      rarity: wickets >= 8 ? 'legendary' : 'epic',
      accent: '#10B981',
      unlocked: wickets >= 3,
      progressText: `${Math.min(wickets, 3)}/3 wkts`,
    },
    {
      id: 'all_rounder',
      title: '3D All-Rounder',
      shortTitle: 'All-Round',
      criteria: '35+ runs & 2+ wickets across matches',
      pointsHint: 'Dual Threat',
      rarity: 'epic',
      accent: '#8B5CF6',
      unlocked: runs >= 35 && wickets >= 2,
      progressText: `${runs}R · ${wickets}W`,
    },
    {
      id: 'boundary_artist',
      title: 'Boundary Artist',
      shortTitle: '8+ Fours',
      criteria: 'Hit 8+ fours (+2 bonus pts each)',
      pointsHint: `+${fours * 2} bonus pts`,
      rarity: 'rare',
      accent: '#06B6D4',
      unlocked: fours >= 8,
      progressText: `${Math.min(fours, 8)}/8 fours`,
    },
    {
      id: 'strike_sniper',
      title: 'Blast Mode',
      shortTitle: '150+ SR',
      criteria: 'Strike rate 150+ with 25+ total runs',
      pointsHint: 'High Tempo',
      rarity: 'rare',
      accent: '#EF4444',
      unlocked: sr >= 150 && runs >= 25,
      progressText: `SR ${sr.toFixed(0)}`,
    },
    {
      id: 'economy_boss',
      title: 'Lockdown Spell',
      shortTitle: '≤6.5 Econ',
      criteria: 'Economy ≤ 6.5 (12+ balls or 2+ wkts)',
      pointsHint: 'Tight Bowling',
      rarity: 'rare',
      accent: '#14B8A6',
      unlocked: econ > 0 && econ <= 6.5 && (ballsBowled >= 12 || wickets >= 2),
      progressText: econ > 0 ? `Econ ${econ.toFixed(1)}` : 'No spell',
    },
    {
      id: 'ground_veteran',
      title: 'Ground Veteran',
      shortTitle: '5+ Matches',
      criteria: 'Play 5+ recorded matches on GullyCast',
      pointsHint: 'Squad Regular',
      rarity: 'rare',
      accent: '#6366F1',
      unlocked: matches >= 5,
      progressText: `${Math.min(matches, 5)}/5 matches`,
    },
    {
      id: 'verified_pro',
      title: 'Verified Player',
      shortTitle: 'Verified',
      criteria: 'Identity linked & approved on leaderboard',
      pointsHint: 'Authentic Card',
      rarity: 'verified',
      accent: '#22C55E',
      unlocked: isVerified,
      progressText: isVerified ? 'Verified' : player.claimStatus === 'pending' ? 'Pending' : 'Unclaimed',
    },
  ];

  return list;
}

export function formatDivisionRoman(div: 1 | 2 | 3 | null): string {
  return div ? DIV_ROMAN[div] : '';
}

/**
 * Draws the Rocket-League-inspired Rank Tier Crest cleanly on HTML5 Canvas
 * so exported 1080×1350 collector cards render crisp tier insignias matching the UI ladder.
 */
export function drawRankTierCrestOnCanvas(
  ctx: CanvasRenderingContext2D,
  tier: RankTierInfo,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.save();
  ctx.translate(cx, cy);

  if (tier.id !== 'unranked') {
    const glow = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius * 1.3);
    glow.addColorStop(0, tier.glowColor);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const grad = ctx.createLinearGradient(-radius, -radius, radius, radius);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.28, tier.primaryColor);
  grad.addColorStop(1, tier.secondaryColor);

  const div = tier.division || 1;

  if (tier.id === 'unranked') {
    ctx.strokeStyle = '#6B7280';
    ctx.lineWidth = Math.max(2, radius * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    const d = radius * 0.44;
    ctx.moveTo(-d, -d);
    ctx.lineTo(d, d);
    ctx.moveTo(d, -d);
    ctx.lineTo(-d, d);
    ctx.stroke();
  } else if (tier.id === 'bronze') {
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, radius * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = Math.max(1.8, radius * 0.12);
    for (let i = 0; i < div; i++) {
      const offset = (i - (div - 1) / 2) * radius * 0.28;
      ctx.beginPath();
      ctx.arc(offset, radius * 0.15, radius * 0.48, -Math.PI * 0.82, -Math.PI * 0.18);
      ctx.stroke();
    }
  } else if (tier.id === 'silver') {
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, radius * 0.16);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = Math.cos(a) * radius * 0.86;
      const y = Math.sin(a) * radius * 0.86;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = Math.max(1.8, radius * 0.12);
    for (let i = 0; i < div; i++) {
      const dx = (i - (div - 1) / 2) * radius * 0.26;
      ctx.beginPath();
      ctx.moveTo(dx - radius * 0.2, radius * 0.42);
      ctx.lineTo(dx + radius * 0.22, -radius * 0.42);
      ctx.stroke();
    }
  } else if (tier.id === 'gold') {
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, radius * 0.16);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.86);
    ctx.lineTo(radius * 0.82, radius * 0.56);
    ctx.lineTo(0, radius * 0.78);
    ctx.lineTo(-radius * 0.82, radius * 0.56);
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = Math.max(1.8, radius * 0.12);
    for (let i = 0; i < div; i++) {
      const yShift = (i - 1) * radius * 0.24;
      ctx.beginPath();
      ctx.moveTo(-radius * 0.36, -radius * 0.08 + yShift);
      ctx.lineTo(0, radius * 0.26 + yShift);
      ctx.lineTo(radius * 0.36, -radius * 0.08 + yShift);
      ctx.stroke();
    }
  } else if (tier.id === 'platinum') {
    ctx.fillStyle = 'rgba(14, 116, 144, 0.3)';
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? radius * 0.92 : radius * 0.42;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (div >= 2) {
      ctx.strokeStyle = '#ECFEFF';
      ctx.lineWidth = Math.max(1.5, radius * 0.1);
      for (let i = 0; i < div - 1; i++) {
        const dx = (i - (div - 2) / 2) * radius * 0.26;
        ctx.beginPath();
        ctx.moveTo(dx, -radius * 0.25);
        ctx.lineTo(dx, radius * 0.32);
        ctx.stroke();
      }
    }
  } else if (tier.id === 'diamond') {
    ctx.fillStyle = 'rgba(29, 78, 216, 0.35)';
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.56, -radius * 0.7);
    ctx.lineTo(radius * 0.56, -radius * 0.7);
    ctx.lineTo(radius * 0.92, -radius * 0.22);
    ctx.lineTo(0, radius * 0.88);
    ctx.lineTo(-radius * 0.92, -radius * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#DBEAFE';
    ctx.lineWidth = Math.max(1.5, radius * 0.09);
    for (let i = 0; i < div; i++) {
      const shrink = 1 - i * 0.22;
      ctx.beginPath();
      ctx.moveTo(-radius * 0.55 * shrink, -radius * 0.22);
      ctx.lineTo(0, radius * 0.54 * shrink);
      ctx.lineTo(radius * 0.55 * shrink, -radius * 0.22);
      ctx.stroke();
    }
  } else {
    // Champion I/II/III + Grand Champion
    const hasWings = tier.id === 'grand_champion' || (tier.id === 'champion' && div === 3);
    if (hasWings) {
      ctx.fillStyle = tier.id === 'grand_champion' ? '#F0ABFC' : '#C48AFF';
      ctx.beginPath();
      ctx.moveTo(-radius * 0.45, -radius * 0.15);
      ctx.lineTo(-radius * 1.05, -radius * 0.65);
      ctx.lineTo(-radius * 0.95, 0);
      ctx.lineTo(-radius * 0.42, radius * 0.35);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(radius * 0.45, -radius * 0.15);
      ctx.lineTo(radius * 1.05, -radius * 0.65);
      ctx.lineTo(radius * 0.95, 0);
      ctx.lineTo(radius * 0.42, radius * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.88);
    ctx.lineTo(radius * 0.72, 0);
    ctx.lineTo(0, radius * 0.88);
    ctx.lineTo(-radius * 0.72, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = tier.id === 'grand_champion' ? '#D946EF' : '#1E1B4B';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.42);
    ctx.lineTo(radius * 0.34, 0);
    ctx.lineTo(0, radius * 0.42);
    ctx.lineTo(-radius * 0.34, 0);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}
