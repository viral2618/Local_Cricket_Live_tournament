import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RANK_TIER_LADDER,
  getImpactPointsBreakdown,
  getPlayerAchievements,
  getPlayerRankTier,
  type BadgePlayerInput,
} from '../../packages/web/lib/playerBadges';
import {
  CARD_TEMPLATES,
  computePlayerOvr,
  getPlayerRoleTitle,
  renderCareerCardDataUrl,
} from '../../packages/web/lib/careerCard';
import {
  PlayerBadgesPanel,
  RankTierCrest,
  TierAndPointsModal,
} from '../../packages/web/components/PlayerBadges';

function makePlayer(overrides: Partial<BadgePlayerInput> = {}): BadgePlayerInput {
  return {
    name: 'Arjun Sharma',
    matches: 4,
    runs: 60,
    balls: 42,
    fours: 6,
    sixes: 3,
    wickets: 2,
    ballsBowled: 24,
    runsConceded: 20,
    strikeRate: 142.8,
    economy: 5.0,
    bestScore: 42,
    impactScore: 134,
    claimed: false,
    claimStatus: 'unclaimed',
    ...overrides,
  };
}

function createMockCanvasContext(drawnTexts: string[] = []) {
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '16px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
    save: noop,
    restore: noop,
    scale: noop,
    rotate: noop,
    translate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: (text: unknown) => {
      drawnTexts.push(String(text));
    },
    strokeText: (text: unknown) => {
      drawnTexts.push(String(text));
    },
    setLineDash: noop,
    getLineDash: () => [],
    drawImage: noop,
    measureText: (txt: string) => ({ width: (txt || '').length * 14 }),
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

describe('player rank tier ladder and impact rules', () => {
  it('computes deterministic impact points breakdown matching backend leaderboard formula', () => {
    const p = makePlayer({ runs: 120, fours: 10, sixes: 8, wickets: 4 });
    const breakdown = getImpactPointsBreakdown(p);
    expect(breakdown.runPoints).toBe(120);
    expect(breakdown.fourBonusPoints).toBe(20);
    expect(breakdown.sixBonusPoints).toBe(48);
    expect(breakdown.wicketPoints).toBe(88);
    expect(breakdown.calculatedTotal).toBe(276);
  });

  it('validates every exact rank tier threshold boundary from Unranked up to Grand Champion', () => {
    expect(RANK_TIER_LADDER).toHaveLength(20);
    const expectedBoundaries: Array<[number, string]> = [
      [0, 'Unranked'],
      [1, 'Bronze I'],
      [74, 'Bronze I'],
      [75, 'Bronze II'],
      [150, 'Bronze III'],
      [250, 'Silver I'],
      [400, 'Silver II'],
      [600, 'Silver III'],
      [850, 'Gold I'],
      [1150, 'Gold II'],
      [1500, 'Gold III'],
      [1900, 'Platinum I'],
      [2400, 'Platinum II'],
      [3000, 'Platinum III'],
      [3800, 'Diamond I'],
      [4800, 'Diamond II'],
      [6000, 'Diamond III'],
      [7500, 'Champion I'],
      [9500, 'Champion II'],
      [12000, 'Champion III'],
      [15000, 'Grand Champion'],
      [99999, 'Grand Champion'],
    ];

    for (const [score, label] of expectedBoundaries) {
      const info = getPlayerRankTier(score);
      expect(info.label).toBe(label);
      expect(info.progressPct).toBeGreaterThanOrEqual(0);
      expect(info.progressPct).toBeLessThanOrEqual(100);
    }
    expect(getPlayerRankTier(15000).nextPoints).toBeNull();
  });

  it('safely handles NaN, Infinity, and negative stats without producing NaN or crashes', () => {
    expect(getPlayerRankTier(Number.NaN)).toMatchObject({ id: 'unranked', progressPct: 0 });
    expect(getPlayerRankTier(-500)).toMatchObject({ id: 'unranked', progressPct: 0 });
    expect(getPlayerRankTier(Number.POSITIVE_INFINITY)).toMatchObject({ id: 'unranked', progressPct: 0 });

    const corrupted = makePlayer({
      runs: Number.NaN,
      fours: -4,
      sixes: Number.POSITIVE_INFINITY,
      wickets: -2,
      strikeRate: Number.NaN,
      economy: -1,
      bestScore: Number.NaN,
      impactScore: -99,
    });
    const badges = getPlayerAchievements(corrupted, -1);
    expect(badges.every((b) => !b.unlocked)).toBe(true);
    expect(badges.every((b) => !b.progressText.includes('NaN'))).toBe(true);
  });

  it('unlocks achievement badges strictly from player stats, rank, and verified status', () => {
    const elitePlayer = makePlayer({
      matches: 7,
      runs: 210,
      balls: 120,
      fours: 12,
      sixes: 9,
      wickets: 5,
      ballsBowled: 30,
      economy: 5.8,
      bestScore: 104,
      strikeRate: 175,
      impactScore: 1250,
      claimed: true,
      claimStatus: 'verified',
    });

    const badges = getPlayerAchievements(elitePlayer, 1);
    const unlockedIds = new Set(badges.filter((b) => b.unlocked).map((b) => b.id));

    expect(unlockedIds.has('podium_elite')).toBe(true);
    expect(unlockedIds.has('century_titan')).toBe(true);
    expect(unlockedIds.has('sixer_king')).toBe(true);
    expect(unlockedIds.has('fifty_club')).toBe(true);
    expect(unlockedIds.has('wicket_hunter')).toBe(true);
    expect(unlockedIds.has('all_rounder')).toBe(true);
    expect(unlockedIds.has('boundary_artist')).toBe(true);
    expect(unlockedIds.has('strike_sniper')).toBe(true);
    expect(unlockedIds.has('economy_boss')).toBe(true);
    expect(unlockedIds.has('ground_veteran')).toBe(true);
    expect(unlockedIds.has('verified_pro')).toBe(true);

    // Podium badge must stay locked when impactScore is 0 even if rank <= 3
    const zeroScoreTop = makePlayer({ impactScore: 0, runs: 0, wickets: 0, sixes: 0, fours: 0, bestScore: 0 });
    expect(getPlayerAchievements(zeroScoreTop, 1).find((b) => b.id === 'podium_elite')?.unlocked).toBe(false);
  });
});

describe('collector card templates & edge-case rendering', () => {
  const origCreateElement = document.createElement.bind(document);
  let drawnTexts: string[] = [];

  beforeEach(() => {
    drawnTexts = [];
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, ...args: any[]) => {
      const el = origCreateElement(tag, ...args);
      if (tag.toLowerCase() === 'canvas') {
        const mockCtx = createMockCanvasContext(drawnTexts);
        (el as any).getContext = () => mockCtx;
        (el as any).toDataURL = () => 'data:image/png;base64,MOCK_PNG_OK';
      }
      return el;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves all existing paid & studio card templates and adds exact-replica no-photo & photo designs', () => {
    const byId = new Map(CARD_TEMPLATES.map((t) => [t.id, t]));

    expect(byId.get('statcard')?.premium).toBe(false);
    expect(byId.get('podium')).toMatchObject({ premium: true, priceInr: 10 });
    expect(byId.get('potm')).toMatchObject({ premium: true, priceInr: 10 });
    expect(byId.get('oneofkind')).toMatchObject({ premium: true, priceInr: 20 });
    expect(byId.get('notorious')).toMatchObject({ premium: true, priceInr: 50 });

    expect(byId.get('wrapped-obsidian')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'no-photo' });
    expect(byId.get('wrapped-cosmic')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'no-photo' });
    expect(byId.get('solar-eclipse')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'no-photo' });
    expect(byId.get('wrapped-halo')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'photo' });
    expect(byId.get('wrapped-noir')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'photo' });
    expect(byId.get('wrapped-phantom')).toMatchObject({ premium: false, priceInr: 0, photoMode: 'photo' });
  });

  it('renders every single card template cleanly for edge-case players (empty names, huge names, NaN stats, rank #9999)', () => {
    const edgePlayers = [
      { ...makePlayer({ name: '', impactScore: 0, runs: 0, wickets: 0, matches: 0 }), city: '' },
      {
        ...makePlayer({
          name: 'Chhatrapati Shivajirao Bhosale Deshmukh',
          impactScore: 18420,
          runs: 9240,
          sixes: 412,
          wickets: 210,
          matches: 155,
          claimed: true,
          claimStatus: 'verified',
        }),
        city: 'Thiruvananthapuram Central',
      },
      {
        ...makePlayer({
          name: 'Rohan',
          impactScore: Number.NaN,
          strikeRate: Number.NaN,
          economy: Number.NaN,
        }),
        city: 'Pune',
      },
    ];

    for (const tpl of CARD_TEMPLATES) {
      for (const p of edgePlayers) {
        const before = drawnTexts.length;
        const out = renderCareerCardDataUrl(p, 'gullycast.app', {
          style: tpl.id,
          rank: tpl.id === 'wrapped-noir' ? 9999 : 1,
          lockedPreview: tpl.premium,
        });
        expect(out).toBe('data:image/png;base64,MOCK_PNG_OK');
        const slice = drawnTexts.slice(before);
        expect(slice.length).toBeGreaterThan(3);
        for (const txt of slice) {
          expect(txt).not.toMatch(/\bNaN\b|undefined|\[object Object\]/);
        }
        if (tpl.id.startsWith('wrapped-')) {
          expect(slice).toContain('GULLY2026');
          expect(slice.some((t) => t.includes('COMPETITIVE TIER & ROLE'))).toBe(false);
          expect(slice.some((t) => t.includes('VERIFIED'))).toBe(false);
        }
        expect(computePlayerOvr(p)).toBeGreaterThanOrEqual(50);
        expect(getPlayerRoleTitle(p).length).toBeGreaterThan(0);
      }
    }
  });
});

describe('PlayerBadges React components SSR safety', () => {
  it('renders RankTierCrest, PlayerBadgesPanel, and TierAndPointsModal without errors across all tiers', () => {
    for (const step of RANK_TIER_LADDER) {
      const svg = renderToStaticMarkup(
        React.createElement(RankTierCrest, {
          tierId: step.id,
          division: step.division,
          primaryColor: step.primaryColor,
          secondaryColor: step.secondaryColor,
          glowColor: step.glowColor,
          size: 32,
        })
      );
      expect(svg).toContain('<svg');
    }

    const panelHtml = renderToStaticMarkup(
      React.createElement(PlayerBadgesPanel, {
        player: makePlayer({ impactScore: 15500, bestScore: 105, sixes: 10, wickets: 4, claimed: true }),
        rank: 1,
        compact: true,
      })
    );
    expect(panelHtml).toContain('Grand Champion');

    const modalHtml = renderToStaticMarkup(
      React.createElement(TierAndPointsModal, {
        open: true,
        onClose: () => {},
        player: makePlayer({ impactScore: 900 }),
        rank: 4,
      })
    );
    expect(modalHtml).toContain('How Impact Points Work');
    expect(modalHtml).toContain('Grand Champion');
  });
});
