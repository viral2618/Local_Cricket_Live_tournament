'use client';

import React, { useId } from 'react';
import {
  IMPACT_POINTS_RULES,
  RANK_TIER_GROUPS,
  getImpactPointsBreakdown,
  getPlayerAchievements,
  getPlayerRankTier,
  type AchievementId,
  type BadgePlayerInput,
  type RankTierId,
} from '@/lib/playerBadges';

export function RankTierCrest({
  tierId,
  division,
  primaryColor,
  secondaryColor,
  glowColor,
  size = 32,
  showGlow = true,
  className = '',
}: {
  tierId: RankTierId;
  division: 1 | 2 | 3 | null;
  primaryColor: string;
  secondaryColor: string;
  glowColor?: string;
  size?: number;
  showGlow?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `gc-tier-${tierId}-${division ?? 0}-${uid}`;
  const div = division || 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      style={
        showGlow && tierId !== 'unranked' && glowColor
          ? { filter: `drop-shadow(0 0 ${Math.max(4, Math.round(size * 0.22))}px ${glowColor})` }
          : undefined
      }
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="28%" stopColor={primaryColor} />
          <stop offset="100%" stopColor={secondaryColor} />
        </linearGradient>
      </defs>

      {tierId === 'unranked' && (
        <g stroke="#6B7280" strokeWidth="3.6" strokeLinecap="round">
          <circle cx="24" cy="24" r="16" strokeOpacity="0.85" />
          <path d="M16.5 16.5L31.5 31.5M31.5 16.5L16.5 31.5" />
        </g>
      )}

      {tierId === 'bronze' && (
        <g>
          <circle cx="24" cy="24" r="16.5" stroke={`url(#${gradId})`} strokeWidth="3.8" />
          {div >= 1 && (
            <path
              d="M17 34C22 30.5 27 25 29 14"
              stroke={`url(#${gradId})`}
              strokeWidth="3"
              strokeLinecap="round"
            />
          )}
          {div >= 2 && (
            <path
              d="M13 30C18.5 26 22.5 20.5 24 11.5"
              stroke={`url(#${gradId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          )}
          {div >= 3 && (
            <path
              d="M31 34C27 29.5 24.5 23 24 12"
              stroke={`url(#${gradId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {tierId === 'silver' && (
        <g>
          <polygon
            points="24,6 39.6,15 39.6,33 24,42 8.4,33 8.4,15"
            stroke={`url(#${gradId})`}
            strokeWidth="3.6"
            strokeLinejoin="round"
            fill="rgba(148,163,184,0.1)"
          />
          {div >= 1 && (
            <path d="M22 35L32 16" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
          )}
          {div >= 2 && (
            <path d="M16 33L25.5 14" stroke={`url(#${gradId})`} strokeWidth="2.8" strokeLinecap="round" />
          )}
          {div >= 3 && (
            <path d="M28 35L36.5 20" stroke={`url(#${gradId})`} strokeWidth="2.8" strokeLinecap="round" />
          )}
        </g>
      )}

      {tierId === 'gold' && (
        <g>
          <path
            d="M21 8.5C22.4 6.2 25.6 6.2 27 8.5L39.2 30.2C40.5 32.5 38.8 35.4 36.1 35.8L25.2 39.2C24.4 39.4 23.6 39.4 22.8 39.2L11.9 35.8C9.2 35.4 7.5 32.5 8.8 30.2L21 8.5Z"
            stroke={`url(#${gradId})`}
            strokeWidth="3.4"
            strokeLinejoin="round"
            fill="rgba(245,184,46,0.12)"
          />
          {div >= 1 && (
            <path
              d="M17.5 22L24 28.5L30.5 22"
              stroke={`url(#${gradId})`}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {div >= 2 && (
            <path
              d="M14.5 27.5L24 35.5L33.5 27.5"
              stroke={`url(#${gradId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {div >= 3 && (
            <path
              d="M19.5 16L24 20.5L28.5 16"
              stroke="#FEF9C3"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </g>
      )}

      {tierId === 'platinum' && (
        <g>
          <polygon
            points="24,6.5 28.8,17.2 40.5,18.4 31.8,26.4 34.2,37.8 24,32 13.8,37.8 16.2,26.4 7.5,18.4 19.2,17.2"
            stroke={`url(#${gradId})`}
            strokeWidth="3.2"
            strokeLinejoin="round"
            fill="rgba(14,116,144,0.22)"
          />
          {div >= 2 && (
            <path
              d="M19 31C22 25 23.5 20 24 14.5"
              stroke="#ECFEFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
          {div >= 3 && (
            <path
              d="M29 31C26 25 24.5 20 24 14.5"
              stroke="#ECFEFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {tierId === 'diamond' && (
        <g>
          <polygon
            points="14.5,10 33.5,10 41,20 24,40 7,20"
            stroke={`url(#${gradId})`}
            strokeWidth="3.2"
            strokeLinejoin="round"
            fill="rgba(29,78,216,0.28)"
          />
          <path d="M12.5 20.5L24 33.5L35.5 20.5" stroke="#DBEAFE" strokeWidth="2.4" strokeLinejoin="round" />
          {div >= 2 && (
            <path d="M16 14.5L32 14.5" stroke="#BFDBFE" strokeWidth="2.2" strokeLinecap="round" />
          )}
          {div >= 3 && (
            <path d="M18.5 21L24 27L29.5 21" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
          )}
        </g>
      )}

      {tierId === 'champion' && (
        <g>
          {div >= 2 && (
            <polygon
              points="24,5 29.5,13 39,12 37.5,21.5 43.5,28 35,33 34,42 24,38 14,42 13,33 4.5,28 10.5,21.5 9,12 18.5,13"
              fill={secondaryColor}
              fillOpacity="0.45"
            />
          )}
          {div === 3 && (
            <>
              <path d="M11 22L4 12L14 15.5L16 25Z" fill={`url(#${gradId})`} />
              <path d="M37 22L44 12L34 15.5L32 25Z" fill={`url(#${gradId})`} />
            </>
          )}
          <polygon
            points="24,8 37.5,24 24,40 10.5,24"
            fill={`url(#${gradId})`}
            stroke="#FAF5FF"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="24,16 30,24 24,32 18,24" fill="#1E1B4B" />
        </g>
      )}

      {tierId === 'grand_champion' && (
        <g>
          <path d="M13 21L3.5 9.5L16 14L19 26Z" fill={`url(#${gradId})`} />
          <path d="M35 21L44.5 9.5L32 14L29 26Z" fill={`url(#${gradId})`} />
          <path d="M14 29L7.5 34.5L19 36Z" fill={secondaryColor} />
          <path d="M34 29L40.5 34.5L29 36Z" fill={secondaryColor} />
          <polygon
            points="24,6.5 38.5,24 24,41.5 9.5,24"
            fill={`url(#${gradId})`}
            stroke="#FFFFFF"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <polygon points="24,14.5 31,24 24,33.5 17,24" fill="#D946EF" stroke="#FDF4FF" strokeWidth="1.2" />
        </g>
      )}
    </svg>
  );
}

export function AchievementBadgeIcon({
  id,
  accent,
  unlocked,
  size = 18,
}: {
  id: AchievementId;
  accent: string;
  unlocked: boolean;
  size?: number;
}) {
  const stroke = unlocked ? accent : '#64748B';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      {id === 'podium_elite' && (
        <path
          d="M4 18V12H9V18M9 18V7H15V18M15 18V10H20V18M3 18H21"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'century_titan' && (
        <path
          d="M5 17L7 8L12 12L17 8L19 17H5ZM7 20H17"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'sixer_king' && (
        <path
          d="M13 3L4 14H11L10 21L20 10H13L13 3Z"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'fifty_club' && (
        <path
          d="M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.2L6.4 20.2L7.5 14L3 9.6L9.2 8.7L12 3Z"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
      )}
      {id === 'wicket_hunter' && (
        <path
          d="M7 20V6M12 20V6M17 20V6M6 6H18M5 10L19 5"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {id === 'all_rounder' && (
        <path
          d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3ZM12 8V16M8.5 10L15.5 14"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'boundary_artist' && (
        <path
          d="M4 17L10 11L14 14L20 7M15 7H20V12"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'strike_sniper' && (
        <path
          d="M12 14L16 9M12 21C16.97 21 21 16.97 21 12C21 7.03 16.97 3 12 3C7.03 3 3 7.03 3 12C3 16.97 7.03 21 12 21Z"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {id === 'economy_boss' && (
        <path
          d="M12 3L19 6V11.5C19 16 16 19.6 12 21C8 19.6 5 16 5 11.5V6L12 3ZM9 12L11 14L15 10"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {id === 'ground_veteran' && (
        <path
          d="M12 21C16.97 21 21 16.97 21 12C21 7.03 16.97 3 12 3C7.03 3 3 7.03 3 12C3 16.97 7.03 21 12 21ZM8.5 12H15.5M12 8.5V15.5"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
      {id === 'verified_pro' && (
        <path
          d="M9 12L11 14L15.5 9.5M12 3L19 6.5V12C19 16.6 15.8 20.1 12 21C8.2 20.1 5 16.6 5 12V6.5L12 3Z"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function PlayerBadgesPanel({
  player,
  rank,
  onOpenRules,
  compact = false,
}: {
  player: BadgePlayerInput;
  rank?: number;
  onOpenRules?: () => void;
  compact?: boolean;
}) {
  const tier = getPlayerRankTier(player.impactScore);
  const achievements = getPlayerAchievements(player, rank);
  const earned = achievements.filter((a) => a.unlocked);
  const displayed = compact ? earned.slice(0, 4) : achievements;

  return (
    <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)]/85 p-3 flex flex-col gap-2.5">
      {/* Top Row: Rank Tier Emblem + Progress to Next Division */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <RankTierCrest
            tierId={tier.id}
            division={tier.division}
            primaryColor={tier.primaryColor}
            secondaryColor={tier.secondaryColor}
            glowColor={tier.glowColor}
            size={36}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[13px] font-bold text-[var(--gc-text)]">{tier.label}</span>
              <span className="text-[11px] font-semibold text-[var(--gc-text-3)] tabular-nums">
                · {player.impactScore.toLocaleString()} pts
              </span>
            </div>
            <p className="text-[11px] text-[var(--gc-text-3)] truncate tabular-nums">
              {tier.nextPoints !== null && tier.nextLabel
                ? `${Math.max(0, tier.nextPoints - player.impactScore).toLocaleString()} pts to ${tier.nextLabel}`
                : 'Highest competitive rank achieved'}
            </p>
          </div>
        </div>

        {onOpenRules && (
          <button
            type="button"
            onClick={onOpenRules}
            className="min-h-[32px] px-2.5 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] cursor-pointer shrink-0 transition-colors"
          >
            Tier Rules
          </button>
        )}
      </div>

      {/* Linear Progress toward next Division */}
      <div className="h-1.5 w-full rounded-full bg-black/35 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(4, tier.progressPct)}%`,
            background: `linear-gradient(90deg, ${tier.secondaryColor}, ${tier.primaryColor})`,
          }}
        />
      </div>

      {/* Earned & Unlockable Achievements */}
      {displayed.length > 0 ? (
        <div className={`grid gap-1.5 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          {displayed.map((badge) => (
            <div
              key={badge.id}
              title={badge.criteria}
              className={`rounded-lg border px-2 py-1.5 flex items-center gap-2 min-w-0 transition-opacity ${
                badge.unlocked
                  ? 'border-[var(--gc-border-strong)] bg-[var(--gc-surface)]'
                  : 'border-[var(--gc-border)] bg-black/20 opacity-50'
              }`}
            >
              <AchievementBadgeIcon
                id={badge.id}
                accent={badge.accent}
                unlocked={badge.unlocked}
                size={16}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-[var(--gc-text)] truncate leading-tight">
                  {badge.shortTitle}
                </p>
                <p className="text-[9.5px] text-[var(--gc-text-3)] truncate tabular-nums">
                  {badge.unlocked ? badge.title : badge.progressText}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--gc-text-3)]">
          Score runs, boundaries or wickets in a match to unlock achievement badges.
        </p>
      )}

      {compact && earned.length > 4 && (
        <p className="text-[10.5px] text-[var(--gc-text-3)] tabular-nums">
          +{earned.length - 4} more badges unlocked ({earned.length}/{achievements.length})
        </p>
      )}
    </div>
  );
}

export function TierAndPointsModal({
  open,
  onClose,
  player,
  rank,
}: {
  open: boolean;
  onClose: () => void;
  player?: BadgePlayerInput | null;
  rank?: number;
}) {
  if (!open) return null;

  const activeTier = player ? getPlayerRankTier(player.impactScore) : null;
  const breakdown = player ? getImpactPointsBreakdown(player) : null;
  const achievements = player ? getPlayerAchievements(player, rank) : null;

  return (
    <div
      className="fixed inset-0 z-[220] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Rank Tiers and Points Rules"
    >
      <div
        className="w-full max-w-[660px] max-h-[90dvh] rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--gc-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--gc-ochre-ink)]">
              Competitive System
            </p>
            <h2 className="text-[17px] sm:text-[19px] font-bold text-[var(--gc-text)] truncate">
              Rank Tiers, Points Rules & Achievements
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rank rules"
            className="w-9 h-9 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex flex-col gap-5">
          {/* 1. Impact Points Formula */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold uppercase tracking-[0.08em] text-[var(--gc-text-2)]">
                How Impact Points Work
              </h3>
              {player && breakdown && (
                <span className="text-[12px] font-bold text-[var(--gc-ochre-ink)] tabular-nums">
                  {player.name}: {player.impactScore.toLocaleString()} pts
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {IMPACT_POINTS_RULES.map((rule) => {
                const earnedPart = breakdown
                  ? rule.id === 'runs'
                    ? breakdown.runPoints
                    : rule.id === 'fours'
                      ? breakdown.fourBonusPoints
                      : rule.id === 'sixes'
                        ? breakdown.sixBonusPoints
                        : breakdown.wicketPoints
                  : null;
                return (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3 flex flex-col gap-1"
                  >
                    <span className="font-anton text-[22px] leading-none text-[var(--gc-brand)] tabular-nums">
                      +{rule.pointsPerUnit}
                    </span>
                    <span className="text-[12px] font-bold text-[var(--gc-text)] leading-snug">
                      {rule.label}
                    </span>
                    <span className="text-[11px] text-[var(--gc-text-3)] leading-tight">
                      {rule.note}
                    </span>
                    {earnedPart !== null && (
                      <span className="mt-1 pt-1 border-t border-[var(--gc-border)] text-[11px] font-semibold text-[var(--gc-text-2)] tabular-nums">
                        Earned: +{earnedPart} pts
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Rank Tier Ladder (Grand Champion -> Unranked) */}
          <section className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-bold uppercase tracking-[0.08em] text-[var(--gc-text-2)]">
              Rank Tier Ladder (Divisions I – III)
            </h3>
            <div className="rounded-xl border border-[var(--gc-border)] bg-[#070a12] divide-y divide-white/[0.08] overflow-hidden">
              {RANK_TIER_GROUPS.map((group) => {
                const isActiveGroup = activeTier?.id === group.id;
                return (
                  <div
                    key={group.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                      isActiveGroup ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-bold text-white tracking-wide uppercase">
                          {group.tierName}
                        </span>
                        {isActiveGroup && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--gc-brand)] text-[var(--gc-brand-on)]">
                            Current: {activeTier.label}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-white/55 tabular-nums">{group.rangeText}</p>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      {group.divisions.map((step) => {
                        const isCurrentStep =
                          activeTier &&
                          activeTier.id === step.id &&
                          activeTier.division === step.division;
                        return (
                          <div
                            key={`${step.id}-${step.division ?? 0}`}
                            title={`${step.label} (${step.minPoints.toLocaleString()}+ pts)`}
                            className={`flex flex-col items-center gap-0.5 rounded-lg p-1 ${
                              isCurrentStep ? 'ring-1 ring-white/60 bg-white/10' : ''
                            }`}
                          >
                            <RankTierCrest
                              tierId={step.id}
                              division={step.division}
                              primaryColor={step.primaryColor}
                              secondaryColor={step.secondaryColor}
                              glowColor={step.glowColor}
                              size={30}
                            />
                            <span className="text-[9px] font-semibold text-white/60 tabular-nums">
                              {step.minPoints.toLocaleString()}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Achievement Milestones */}
          <section className="flex flex-col gap-2.5">
            <h3 className="text-[13px] font-bold uppercase tracking-[0.08em] text-[var(--gc-text-2)]">
              Achievement Badges
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                achievements ||
                getPlayerAchievements({
                  name: 'Sample',
                  matches: 0,
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0,
                  wickets: 0,
                  strikeRate: 0,
                  economy: 0,
                  bestScore: 0,
                  impactScore: 0,
                })
              ).map((b) => (
                <div
                  key={b.id}
                  className={`rounded-xl border p-2.5 flex items-start gap-2.5 ${
                    player && b.unlocked
                      ? 'border-[var(--gc-border-strong)] bg-[var(--gc-sunken)]'
                      : 'border-[var(--gc-border)] bg-[var(--gc-sunken)]/45'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-black/30 grid place-items-center shrink-0 mt-0.5">
                    <AchievementBadgeIcon
                      id={b.id}
                      accent={b.accent}
                      unlocked={!player || b.unlocked}
                      size={18}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12.5px] font-bold text-[var(--gc-text)] truncate">{b.title}</p>
                      <span
                        className="text-[10px] font-bold tabular-nums shrink-0"
                        style={{ color: player ? (b.unlocked ? b.accent : '#94A3B8') : b.accent }}
                      >
                        {player ? (b.unlocked ? 'Unlocked' : b.progressText) : b.pointsHint}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--gc-text-3)] leading-snug mt-0.5">
                      {b.criteria}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
