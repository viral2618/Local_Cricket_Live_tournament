'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Chip, EmptyState, PitchLoader } from '@/components/Ui';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  CARD_TEMPLATES,
  renderCareerCardAsync,
  renderCareerCardToCanvasAsync,
  type CareerCardPlayer,
  type CareerCardStyle,
} from '@/lib/careerCard';
import { quickNote } from '@/components/Feedback';
import { isMobileOrPwa, savePngImage } from '@/lib/saveImage';
import { getPlayerAchievements, getPlayerRankTier } from '@/lib/playerBadges';
import { PlayerBadgesPanel, RankTierCrest, TierAndPointsModal } from '@/components/PlayerBadges';
import TeamRivalryPanel from '@/components/TeamRivalryPanel';

interface PlayerRow extends CareerCardPlayer {
  slug: string;
  claimStatus?: 'unclaimed' | 'pending' | 'verified';
  photoUrl?: string | null;
  teamName?: string | null;
  teamLogo?: string | null;
  isRosterOnly?: boolean;
  recentMatches?: { matchId: string; title: string; venue: string; date: string; runs: number; sixes: number; wickets: number }[];
}

interface ClaimRequest {
  userId: string;
  email: string;
  name: string;
  slug: string;
  status: string;
  note?: string;
  requestedAt: string;
}

interface CardUnlockRequest {
  id: string;
  userId: string;
  email: string;
  playerName: string;
  slug: string;
  cardStyle: string;
  amountInr: number;
  utr: string;
  status: string;
  requestedAt: string;
}

interface CardPaymentConfig {
  upi_id: string;
  upi_qr_url: string;
  upi_payee_name: string;
  prices: Record<string, number>;
}

const PODIUM_COLORS: Record<number, { base: string; deep: string; dot: string; inkOnBase: string }> = {
  1: { base: '#00d2b2', deep: '#033f38', dot: 'rgba(0, 210, 178, 0.85)', inkOnBase: '#041f1b' },
  2: { base: '#00c2d1', deep: '#063d4d', dot: 'rgba(0, 194, 209, 0.85)', inkOnBase: '#041d24' },
  3: { base: '#e8002d', deep: '#4c0312', dot: 'rgba(232, 0, 45, 0.85)', inkOnBase: '#ffffff' },
};

const ROW_BAR_COLORS = [
  '#ff8000', // #4
  '#4f46e5', // #5
  '#06b6d4', // #6
  '#e11d48', // #7
  '#10b981', // #8
  '#eab308', // #9
  '#ec4899', // #10
  '#38bdf8', // #11+
];

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: '', last: (parts[0] || 'Player').toUpperCase() };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1].toUpperCase(),
  };
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('') || 'GC'
  );
}

function primaryStatFor(p: PlayerRow, sort: 'impact' | 'runs' | 'sixes' | 'wickets'): { label: string; value: string } {
  if (sort === 'runs') return { label: 'RUNS', value: String(p.runs) };
  if (sort === 'sixes') return { label: 'SIXES', value: String(p.sixes) };
  if (sort === 'wickets') return { label: 'WKTS', value: String(p.wickets) };
  return { label: 'IMPACT', value: String(p.impactScore) };
}

function PodiumColumn({
  player,
  rank,
  sort,
  onOpenCard,
}: {
  player: PlayerRow;
  rank: 1 | 2 | 3;
  sort: 'impact' | 'runs' | 'sixes' | 'wickets';
  onOpenCard: (p: PlayerRow, rank: number) => void;
}) {
  const colors = PODIUM_COLORS[rank];
  const { first, last } = splitName(player.name);
  const stat = primaryStatFor(player, sort);
  const initials = getInitials(player.name);
  const status = player.claimStatus || (player.claimed ? 'verified' : 'unclaimed');
  const tier = getPlayerRankTier(player.impactScore);
  const earnedBadges = getPlayerAchievements(player, rank).filter((b) => b.unlocked).length;

  return (
    <button
      type="button"
      onClick={() => onOpenCard(player, rank)}
      className={`group relative overflow-hidden text-left flex flex-col justify-between cursor-pointer transition-transform duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-t-2xl ${
        rank === 1
          ? 'min-h-[250px] sm:min-h-[340px] order-2'
          : rank === 2
            ? 'min-h-[215px] sm:min-h-[296px] order-1'
            : 'min-h-[205px] sm:min-h-[282px] order-3'
      }`}
      style={{
        background: `linear-gradient(180deg, #06090e 0%, ${colors.deep} 28%, ${colors.base} 74%, ${colors.base} 100%)`,
      }}
    >
      {/* Halftone dot-matrix fade matching reference podium */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[58%] pointer-events-none opacity-65"
        style={{
          backgroundImage: `radial-gradient(${colors.dot} 2.4px, transparent 2.6px)`,
          backgroundSize: '10px 10px',
          maskImage: 'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,1) 85%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,1) 85%, rgba(0,0,0,0) 100%)',
        }}
      />

      {/* Giant rank numeral top-left + Rank Tier Crest & stat top-right */}
      <div className="relative z-10 flex items-start justify-between px-2.5 sm:px-4 pt-2 sm:pt-3 gap-1">
        <span className="font-anton italic text-[clamp(52px,10vw,112px)] leading-[0.82] text-white select-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.4)]">
          {rank}
        </span>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span
            className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.06em] px-1.5 sm:px-2 py-0.5 rounded bg-black/45 text-white tabular-nums"
          >
            {stat.value}
          </span>
          <div className="rounded-md bg-black/40 p-0.5 border border-white/10" title={`${tier.label} · ${earnedBadges} badges`}>
            <RankTierCrest
              tierId={tier.id}
              division={tier.division}
              primaryColor={tier.primaryColor}
              secondaryColor={tier.secondaryColor}
              glowColor={tier.glowColor}
              size={22}
            />
          </div>
        </div>
      </div>

      {/* Player portrait (persistent Cloudinary WebP) with silhouette + initials fallback */}
      <div
        aria-hidden="true"
        className="relative z-10 mx-auto my-auto flex flex-col items-center justify-end pt-1"
      >
        {player.photoUrl ? (
          <div className="w-16 h-16 sm:w-[96px] sm:h-[96px] rounded-full border-2 border-white/85 bg-[#0b101b] overflow-hidden shadow-[0_10px_28px_rgba(0,0,0,0.45)] ring-2 ring-black/25">
            <img
              src={player.photoUrl}
              alt={player.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
        ) : (
          <>
            <div className="w-12 h-12 sm:w-[74px] sm:h-[74px] rounded-full border-2 border-white/80 bg-[#0b101b]/85 grid place-items-center shadow-lg">
              <span className="font-anton text-[18px] sm:text-[28px] tracking-wide text-white">
                {initials}
              </span>
            </div>
            <div className="w-16 sm:w-28 h-4 sm:h-6 rounded-t-full bg-[#0b101b]/80 -mt-1 border-t-2 border-white/70" />
          </>
        )}
      </div>

      {/* Bottom bold slanted condensed LAST NAME + tiny full name */}
      <div className="relative z-10 px-1.5 sm:px-3 pb-2.5 sm:pb-3.5 text-center w-full min-w-0">
        <p className="font-anton italic uppercase text-white leading-[0.9] tracking-[0.01em] text-[clamp(17px,3.8vw,42px)] truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.3)]">
          {last}
        </p>
        <p
          className="text-[9px] sm:text-[11px] font-extrabold uppercase tracking-[0.04em] mt-1 truncate"
          style={{ color: colors.inkOnBase }}
        >
          {first ? `${first} ` : ''}{last}
        </p>
        <div className="mt-1 flex items-center justify-center gap-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.04em] flex-wrap">
          <span className="px-1.5 py-0.5 rounded bg-black/35 text-white tabular-nums">
            {tier.shortLabel}
          </span>
          {status === 'verified' ? (
            <span className="px-1.5 py-0.5 rounded bg-black/30 text-white">Verified</span>
          ) : status === 'pending' ? (
            <span className="px-1.5 py-0.5 rounded bg-black/30 text-amber-200">Pending</span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-black/25 text-white/90 tabular-nums hidden sm:inline">
              {earnedBadges} Badges
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

export default function LeaderboardPage() {
  const router = useRouter();
  const { token, user, isAuthenticated } = useAuthStore();
  const isAdmin = user?.role === 'admin';

  const [viewMode, setViewMode] = useState<'players' | 'teams'>('players');
  const [period, setPeriod] = useState<'week' | 'all'>('all');
  const [city, setCity] = useState<string>('all');
  const [sort, setSort] = useState<'impact' | 'runs' | 'sixes' | 'wickets'>('impact');
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Admin verification queues
  const [claimRequests, setClaimRequests] = useState<ClaimRequest[]>([]);
  const [reviewingSlug, setReviewingSlug] = useState<string | null>(null);
  const [unlockRequests, setUnlockRequests] = useState<CardUnlockRequest[]>([]);
  const [reviewingUnlockId, setReviewingUnlockId] = useState<string | null>(null);

  // Career Card Modal
  const [cardPlayer, setCardPlayer] = useState<PlayerRow | null>(null);
  const [cardRank, setCardRank] = useState<number>(1);
  const [cardStyle, setCardStyle] = useState<CareerCardStyle>('statcard');
  const [cardPhotoUrl, setCardPhotoUrl] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoSavedNote, setPhotoSavedNote] = useState<string>('');
  const [cardDataUrl, setCardDataUrl] = useState<string>('');
  const [renderingCard, setRenderingCard] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customQuote, setCustomQuote] = useState('');
  const lockedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Premium card unlock state (One Of A Kind ₹20, Notorious ₹50)
  const [paymentConfig, setPaymentConfig] = useState<CardPaymentConfig | null>(null);
  const [unlockedStyles, setUnlockedStyles] = useState<string[]>([]);
  const [pendingStyles, setPendingStyles] = useState<string[]>([]);
  const [rejectedStyles, setRejectedStyles] = useState<Record<string, string>>({});
  const [payOpen, setPayOpen] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);

  // Claim flow & verified-owner photo gate
  const [claiming, setClaiming] = useState<string | null>(null);
  const [myClaimedSlug, setMyClaimedSlug] = useState<string | null>(null);
  const [myClaimStatus, setMyClaimStatus] = useState<'verified' | 'pending' | 'unclaimed'>('unclaimed');
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [cardFilter, setCardFilter] = useState<'all' | 'no-photo' | 'photo'>('all');

  const fetchBoard = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ period, city, sort });
    apiFetch(`/api/growth/leaderboard?${params.toString()}`, { cache: 'no-store' })
      .then((res) => {
        setPlayers(Array.isArray(res?.players) ? res.players : []);
        if (Array.isArray(res?.cities)) {
          setCities(res.cities);
          setCity((prev) => (prev !== 'all' && !res.cities.includes(prev) ? 'all' : prev));
        }
      })
      .catch(() => setPlayers([]))
      .finally(() => setLoading(false));
  }, [period, city, sort]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const handleTeamCitiesLoaded = useCallback((list: string[]) => {
    setCities((prev) => {
      const merged = Array.from(new Set([...prev, ...list])).sort((a, b) => a.localeCompare(b));
      return merged.length === prev.length && merged.every((c, i) => c === prev[i]) ? prev : merged;
    });
  }, []);

  const fetchClaimRequests = useCallback(() => {
    if (!isAdmin || !token) return;
    apiFetch('/api/growth/claim-requests', { cache: 'no-store' }, token)
      .then((res) => setClaimRequests(Array.isArray(res?.requests) ? res.requests : []))
      .catch(() => setClaimRequests([]));
  }, [isAdmin, token]);

  const fetchUnlockRequests = useCallback(() => {
    if (!isAdmin || !token) return;
    apiFetch('/api/growth/card-unlock-requests', { cache: 'no-store' }, token)
      .then((res) => setUnlockRequests(Array.isArray(res?.requests) ? res.requests : []))
      .catch(() => setUnlockRequests([]));
  }, [isAdmin, token]);

  const fetchMyClaim = useCallback(() => {
    if (!token) {
      setMyClaimedSlug(null);
      setMyClaimStatus('unclaimed');
      return;
    }
    apiFetch('/api/growth/my-claimed', { cache: 'no-store' }, token)
      .then((res) => {
        const slugFromApi = res?.player?.slug
          ? String(res.player.slug)
          : res?.claimedName
            ? String(res.claimedName).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
            : null;
        setMyClaimedSlug(slugFromApi || null);
        setMyClaimStatus(
          res?.claimStatus === 'verified'
            ? 'verified'
            : res?.claimStatus === 'pending'
              ? 'pending'
              : 'unclaimed'
        );
      })
      .catch(() => {
        setMyClaimedSlug(null);
        setMyClaimStatus('unclaimed');
      });
  }, [token]);

  useEffect(() => {
    fetchClaimRequests();
    fetchUnlockRequests();
    fetchMyClaim();
  }, [fetchClaimRequests, fetchUnlockRequests, fetchMyClaim]);

  const fetchCardUnlocks = useCallback((slug: string) => {
    if (!token || !slug) {
      setUnlockedStyles([]);
      setPendingStyles([]);
      setRejectedStyles({});
      return;
    }
    apiFetch(`/api/growth/card-unlocks?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' }, token)
      .then((res) => {
        setUnlockedStyles(Array.isArray(res?.unlockedStyles) ? res.unlockedStyles : []);
        setPendingStyles(Array.isArray(res?.pendingStyles) ? res.pendingStyles : []);
        setRejectedStyles(res?.rejectedStyles && typeof res.rejectedStyles === 'object' ? res.rejectedStyles : {});
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!cardPlayer) return;
    apiFetch('/api/growth/card-payment-config', { cache: 'no-store' })
      .then((res) => {
        if (res && typeof res === 'object') setPaymentConfig(res as CardPaymentConfig);
      })
      .catch(() => {});
    fetchCardUnlocks(cardPlayer.slug);
  }, [cardPlayer, fetchCardUnlocks]);

  // Revoke only temporary blob object URLs when modal closes or photo changes
  useEffect(() => {
    return () => {
      if (cardPhotoUrl && cardPhotoUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(cardPhotoUrl);
        } catch {}
      }
    };
  }, [cardPhotoUrl]);

  const activeTemplate = useMemo(
    () => CARD_TEMPLATES.find((t) => t.id === cardStyle) || CARD_TEMPLATES[0],
    [cardStyle]
  );
  const isPremiumStyle = activeTemplate.premium;
  const isStyleUnlocked = !isPremiumStyle || unlockedStyles.includes(cardStyle);
  const isStylePending = isPremiumStyle && pendingStyles.includes(cardStyle);
  const stylePrice = paymentConfig?.prices?.[cardStyle] ?? activeTemplate.priceInr;
  const styleRejectedReason = rejectedStyles[cardStyle] || '';
  const canEditCardPhoto = Boolean(
    cardPlayer &&
      isAuthenticated() &&
      token &&
      myClaimStatus === 'verified' &&
      myClaimedSlug &&
      myClaimedSlug === cardPlayer.slug &&
      (cardPlayer.claimStatus === 'verified' || cardPlayer.claimed)
  );

  // Re-render card preview (clean PNG data URL when unlocked; protected watermarked DOM canvas when locked)
  useEffect(() => {
    if (!cardPlayer) return;
    let cancelled = false;
    setRenderingCard(true);
    const stat = primaryStatFor(cardPlayer, sort);
    const origin = typeof window !== 'undefined' ? window.location.host : 'gullycast.app';
    const opts = {
      style: cardStyle,
      photoUrl: cardPhotoUrl,
      rank: cardRank,
      statLabel: stat.label,
      statValue: stat.value,
      originUrl: origin,
      customTitle: customTitle.trim() || undefined,
      customQuote: customQuote.trim() || undefined,
      lockedPreview: !isStyleUnlocked,
      priceInr: stylePrice,
    };

    if (!isStyleUnlocked) {
      setCardDataUrl('');
      if (payOpen) {
        setRenderingCard(false);
        return () => {
          cancelled = true;
        };
      }
      const canvas = lockedCanvasRef.current;
      if (canvas) {
        renderCareerCardToCanvasAsync(canvas, cardPlayer, opts)
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setRenderingCard(false);
          });
      } else {
        setRenderingCard(false);
      }
      return () => {
        cancelled = true;
      };
    }

    renderCareerCardAsync(cardPlayer, opts)
      .then((url) => {
        if (!cancelled) setCardDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCardDataUrl('');
      })
      .finally(() => {
        if (!cancelled) setRenderingCard(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cardPlayer, cardStyle, cardRank, cardPhotoUrl, sort, customTitle, customQuote, isStyleUnlocked, stylePrice, payOpen]);

  const visiblePlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        String(p.teamName || '').toLowerCase().includes(q)
    );
  }, [players, search]);

  const playedPlayers = useMemo(
    () => visiblePlayers.filter((p) => !p.isRosterOnly),
    [visiblePlayers]
  );
  const rosterPlayers = useMemo(
    () => visiblePlayers.filter((p) => Boolean(p.isRosterOnly)),
    [visiblePlayers]
  );

  const top3 = playedPlayers.slice(0, 3);
  const restPlayers = playedPlayers.slice(3);

  function openCareerCard(p: PlayerRow, rank: number) {
    setCardRank(rank);
    setCardPlayer(p);
    setCardPhotoUrl(p.photoUrl || null);
    setPhotoSavedNote(p.photoUrl ? 'Saved publicly in cloud' : '');
    setPayOpen(false);
    setUtrInput('');
    setCustomTitle('');
    setCustomQuote('');
    setCardFilter('all');
    setCardStyle(p.photoUrl ? 'wrapped-halo' : 'wrapped-obsidian');
  }

  function closeCardModal() {
    setCardPlayer(null);
    setCardDataUrl('');
    setCardPhotoUrl(null);
    setPhotoSavedNote('');
    setPhotoUploading(false);
    setPayOpen(false);
    setUtrInput('');
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file || !cardPlayer) return;
    if (!canEditCardPhoto) {
      quickNote('Only the verified owner of this card can upload or change its photo.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      quickNote('Please select a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      quickNote('Photo must be smaller than 8 MB.');
      return;
    }
    if (!isAuthenticated() || !token) {
      quickNote('Sign in as the verified card owner to update this photo.');
      return;
    }

    const previousSavedUrl = cardPlayer.photoUrl || null;
    const previewBlobUrl = URL.createObjectURL(file);
    setCardPhotoUrl(previewBlobUrl);

    setPhotoUploading(true);
    setPhotoSavedNote('Compressing to WebP & saving…');
    try {
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
      const fd = new FormData();
      fd.append('photo', file);
      fd.append('slug', cardPlayer.slug);
      fd.append('playerName', cardPlayer.name);

      const res = await fetch(`${apiBase}/api/growth/player-photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.photoUrl) {
        throw new Error(json?.error || 'Could not upload photo');
      }

      const savedUrl: string = json.photoUrl;
      const sizeText = json.sizeKb ? ` (${json.sizeKb} KB WebP)` : '';
      setCardPhotoUrl(savedUrl);
      setPhotoSavedNote(`Saved globally${sizeText}`);
      setPlayers((prev) =>
        prev.map((p) => (p.slug === cardPlayer.slug ? { ...p, photoUrl: savedUrl } : p))
      );
      setCardPlayer((cp) => (cp && cp.slug === cardPlayer.slug ? { ...cp, photoUrl: savedUrl } : cp));
      quickNote(`Player photo saved${sizeText}`);
    } catch (err: any) {
      try {
        URL.revokeObjectURL(previewBlobUrl);
      } catch {}
      setCardPhotoUrl(previousSavedUrl);
      setPhotoSavedNote(previousSavedUrl ? 'Could not update photo' : '');
      quickNote(err?.message || 'Could not save player photo');
    } finally {
      setPhotoUploading(false);
    }
  }

  async function handleRemovePhoto() {
    if (!cardPlayer) return;
    if (!canEditCardPhoto) {
      quickNote('Only the verified owner of this card can remove its photo.');
      return;
    }
    const hadCloudPhoto = Boolean(cardPlayer.photoUrl);
    if (hadCloudPhoto && isAuthenticated() && token) {
      setPhotoUploading(true);
      try {
        await apiFetch(
          `/api/growth/player-photo/${encodeURIComponent(cardPlayer.slug)}`,
          { method: 'DELETE' },
          token
        );
        setPlayers((prev) =>
          prev.map((p) => (p.slug === cardPlayer.slug ? { ...p, photoUrl: null } : p))
        );
        setCardPlayer((cp) => (cp && cp.slug === cardPlayer.slug ? { ...cp, photoUrl: null } : cp));
        quickNote('Player photo removed');
      } catch (err: any) {
        quickNote(err?.message || 'Could not remove photo');
        setPhotoUploading(false);
        return;
      } finally {
        setPhotoUploading(false);
      }
    }
    setCardPhotoUrl(null);
    setPhotoSavedNote('');
  }

  async function downloadCareerCard() {
    if (!cardDataUrl || !cardPlayer) return;
    const filename = `gullycast-${cardPlayer.slug}-${cardStyle}.png`;
    try {
      const result = await savePngImage(cardDataUrl, filename, `${cardPlayer.name} · Gullycast Card`);
      if (result === 'shared') {
        quickNote('Tap "Save Image" in the menu to add to Photos');
      } else if (result === 'downloaded') {
        quickNote('Player card saved as PNG');
      } else if (result === 'unsupported') {
        quickNote('Press & hold the card image → Save to Photos');
      }
    } catch {
      quickNote('Could not save PNG — press & hold image to save');
    }
  }

  async function claimPlayerHandle(playerName: string) {
    if (!isAuthenticated() || !token) {
      router.push('/login');
      return;
    }
    setClaiming(playerName);
    try {
      const res = await apiFetch(
        '/api/growth/claim-player',
        { method: 'POST', body: JSON.stringify({ playerName }) },
        token
      );
      const nextStatus: 'verified' | 'pending' =
        res?.claimStatus === 'verified' ? 'verified' : 'pending';
      const targetSlug = res?.player?.slug || '';
      setPlayers((prev) =>
        prev.map((p) =>
          p.name === playerName || (targetSlug && p.slug === targetSlug)
            ? { ...p, claimed: nextStatus === 'verified', claimStatus: nextStatus }
            : p
        )
      );
      setCardPlayer((cp) =>
        cp && (cp.name === playerName || (targetSlug && cp.slug === targetSlug))
          ? { ...cp, claimed: nextStatus === 'verified', claimStatus: nextStatus }
          : cp
      );
      quickNote(res?.message || (nextStatus === 'verified' ? 'Player card verified' : 'Claim sent for approval'));
      fetchMyClaim();
      if (isAdmin) fetchClaimRequests();
    } catch (e: any) {
      quickNote(e?.message || 'Could not claim handle');
    } finally {
      setClaiming(null);
    }
  }

  async function reviewClaim(slug: string, action: 'approve' | 'reject') {
    if (!token) return;
    setReviewingSlug(slug);
    try {
      await apiFetch(
        `/api/growth/claim-requests/${encodeURIComponent(slug)}/review`,
        { method: 'POST', body: JSON.stringify({ action }) },
        token
      );
      setClaimRequests((prev) => prev.filter((r) => r.slug !== slug));
      quickNote(action === 'approve' ? 'Claim approved & verified' : 'Claim rejected');
      fetchBoard();
      fetchMyClaim();
    } catch (e: any) {
      quickNote(e?.message || 'Could not review claim');
    } finally {
      setReviewingSlug(null);
    }
  }

  async function submitCardUnlockUtr(e: React.FormEvent) {
    e.preventDefault();
    if (!cardPlayer) return;
    if (!isAuthenticated() || !token) {
      router.push('/login');
      return;
    }
    const cleanUtr = utrInput.trim();
    if (cleanUtr.length < 6) {
      quickNote('Enter a valid 6–40 character UPI UTR number.');
      return;
    }
    setSubmittingUtr(true);
    try {
      const res = await apiFetch(
        '/api/growth/card-unlocks/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            playerName: cardPlayer.name,
            slug: cardPlayer.slug,
            cardStyle,
            utr: cleanUtr,
          }),
        },
        token
      );
      if (res?.status === 'unlocked') {
        setUnlockedStyles((prev) => Array.from(new Set([...prev, cardStyle])));
      } else {
        setPendingStyles((prev) => Array.from(new Set([...prev, cardStyle])));
        setRejectedStyles((prev) => {
          const next = { ...prev };
          delete next[cardStyle];
          return next;
        });
      }
      setUtrInput('');
      setPayOpen(false);
      quickNote(res?.message || 'Payment submitted for admin verification');
      if (isAdmin) fetchUnlockRequests();
    } catch (err: any) {
      quickNote(err?.message || 'Could not submit payment');
    } finally {
      setSubmittingUtr(false);
    }
  }

  async function reviewCardUnlock(id: string, action: 'approve' | 'reject') {
    if (!token) return;
    setReviewingUnlockId(id);
    try {
      await apiFetch(
        '/api/growth/card-unlock-requests/review',
        { method: 'POST', body: JSON.stringify({ id, action }) },
        token
      );
      setUnlockRequests((prev) => prev.filter((r) => r.id !== id));
      quickNote(action === 'approve' ? 'Card unlocked for user' : 'Unlock payment rejected');
      if (cardPlayer) fetchCardUnlocks(cardPlayer.slug);
    } catch (err: any) {
      quickNote(err?.message || 'Could not review card unlock');
    } finally {
      setReviewingUnlockId(null);
    }
  }

  return (
    <AppShell onSearch={setSearch}>
      <main className="mx-auto w-full max-w-[1080px] px-3 sm:px-5 py-6 pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-12 flex flex-col gap-5 overflow-x-clip">
        {/* Broadcast Header */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--gc-ochre-ink)]">
              Verified Standings
            </p>
            <h1 className="font-anton uppercase tracking-[0.02em] text-[clamp(28px,5vw,44px)] leading-[1.0] mt-1">
              City Leaderboard
            </h1>
            <p className="text-[13px] text-[var(--gc-text-2)] mt-1.5">
              Tap any player to customize and download a shareable card. Verified owners can upload their card photo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Rank Tiers & Rules
            </button>
            <Link
              href="/profile"
              className="min-h-[40px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[13px] font-bold inline-flex items-center justify-center"
            >
              My Card
            </Link>
            <Link
              href="/turfs"
              className="min-h-[40px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text-2)] text-[13px] font-semibold inline-flex items-center justify-center"
            >
              3D Turf Globe
            </Link>
          </div>
        </header>

        {/* Admin Claim Approval Queue (blocks fake #1 claims) */}
        {isAdmin && claimRequests.length > 0 && (
          <section className="rounded-2xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-surface)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-ochre-ink)]">
                  Admin Review Queue
                </p>
                <h2 className="text-[15px] font-bold text-[var(--gc-text)]">
                  {claimRequests.length} Pending Player Card {claimRequests.length === 1 ? 'Claim' : 'Claims'}
                </h2>
              </div>
              <span className="text-[11.5px] text-[var(--gc-text-3)]">
                Verify identity before granting the Verified badge
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {claimRequests.map((req) => (
                <div
                  key={req.slug}
                  className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[var(--gc-text)] truncate">{req.name}</p>
                    <p className="text-[12px] text-[var(--gc-text-3)] truncate">
                      Requested by {req.email || 'Unknown user'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={reviewingSlug === req.slug}
                      onClick={() => reviewClaim(req.slug, 'approve')}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#16a34a] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewingSlug === req.slug}
                      onClick={() => reviewClaim(req.slug, 'reject')}
                      className="min-h-[38px] px-3.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-live-ink)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Admin Premium Card Unlock Queue (₹20 One Of A Kind, ₹50 Notorious) */}
        {isAdmin && unlockRequests.length > 0 && (
          <section className="rounded-2xl border border-[var(--gc-brand)]/40 bg-[var(--gc-surface)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-brand)]">
                  Premium Card Payments
                </p>
                <h2 className="text-[15px] font-bold text-[var(--gc-text)]">
                  {unlockRequests.length} Pending Unlock {unlockRequests.length === 1 ? 'Request' : 'Requests'}
                </h2>
              </div>
              <span className="text-[11.5px] text-[var(--gc-text-3)]">
                Match UTR before unlocking clean PNG download
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {unlockRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[var(--gc-text)] truncate">
                      {req.playerName} · {CARD_TEMPLATES.find((t) => t.id === req.cardStyle)?.label || req.cardStyle} (₹{req.amountInr})
                    </p>
                    <p className="text-[12px] text-[var(--gc-text-3)] truncate tabular-nums">
                      UTR: {req.utr} · {req.email || 'User'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={reviewingUnlockId === req.id}
                      onClick={() => reviewCardUnlock(req.id, 'approve')}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#16a34a] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={reviewingUnlockId === req.id}
                      onClick={() => reviewCardUnlock(req.id, 'reject')}
                      className="min-h-[38px] px-3.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-live-ink)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip on={viewMode === 'players'} onClick={() => setViewMode('players')}>
              Players
            </Chip>
            <Chip on={viewMode === 'teams'} onClick={() => setViewMode('teams')}>
              Teams &amp; Badla
            </Chip>
            {viewMode === 'players' && (
              <>
                <span aria-hidden="true" className="text-[var(--gc-text-3)] px-0.5 hidden sm:inline">·</span>
                <Chip on={period === 'week'} onClick={() => setPeriod('week')}>
                  This Week
                </Chip>
                <Chip on={period === 'all'} onClick={() => setPeriod('all')}>
                  All Time
                </Chip>
                <span aria-hidden="true" className="text-[var(--gc-text-3)] px-0.5 hidden sm:inline">·</span>
                {(['impact', 'runs', 'sixes', 'wickets'] as const).map((s) => (
                  <Chip key={s} on={sort === s} onClick={() => setSort(s)}>
                    {s === 'impact' ? 'Impact' : s === 'runs' ? 'Runs' : s === 'sixes' ? 'Sixes' : 'Wickets'}
                  </Chip>
                ))}
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="city-filter" className="text-xs text-[var(--gc-text-3)] font-medium">
              City
            </label>
            <select
              id="city-filter"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="min-h-[38px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 text-xs font-semibold text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
            >
              <option value="all">All Grounds</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {viewMode === 'teams' ? (
          <TeamRivalryPanel city={city} onCitiesLoaded={handleTeamCitiesLoaded} />
        ) : loading ? (
          <div className="py-14 flex justify-center">
            <PitchLoader text="Loading standings…" sub="Aggregating live & completed match scorecards" />
          </div>
        ) : visiblePlayers.length === 0 ? (
          <div className="gc-card">
            <EmptyState
              art="ball"
              title="No player stats recorded yet"
              text="Add teams & players in Admin or score a live match — every player card will automatically appear here."
              action="View Matches"
              onAction={() => router.push('/matches')}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* Ranked Players Podium + Table (unchanged for everyone who has played) */}
            {playedPlayers.length > 0 && (
              <section className="rounded-3xl overflow-hidden border border-white/15 bg-[#05070c] shadow-2xl">
                {/* ── TOP-3 PODIUM (exact replica of F1 broadcast podium reference) ── */}
                <div className="px-2 sm:px-5 pt-5 pb-0">
                  <div className="flex items-center justify-between gap-2 px-1 pb-4">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 bg-[#e8002d] inline-block shrink-0" />
                      <span className="font-anton uppercase tracking-[0.06em] text-[15px] sm:text-[18px] text-white truncate">
                        {city === 'all' ? 'GullyCast Top Performers' : `${city} Top Performers`}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60 shrink-0">
                      {sort === 'impact' ? 'Impact' : sort === 'runs' ? 'Most Runs' : sort === 'sixes' ? 'Sixes' : 'Wickets'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 items-end gap-1.5 sm:gap-3">
                    {top3[0] && (
                      <PodiumColumn player={top3[0]} rank={1} sort={sort} onOpenCard={openCareerCard} />
                    )}
                    {top3[1] && (
                      <PodiumColumn player={top3[1]} rank={2} sort={sort} onOpenCard={openCareerCard} />
                    )}
                    {top3[2] && (
                      <PodiumColumn player={top3[2]} rank={3} sort={sort} onOpenCard={openCareerCard} />
                    )}
                  </div>
                </div>

                {/* ── RANKED ROWS 4–10+ (exact horizontal halftone dot fade into solid bar) ── */}
                {restPlayers.length > 0 && (
                  <div className="bg-[#06090e] divide-y divide-white/[0.08] border-t border-white/15">
                    {restPlayers.map((p, i) => {
                      const rank = i + 4;
                      const barColor = ROW_BAR_COLORS[i % ROW_BAR_COLORS.length];
                      const { first, last } = splitName(p.name);
                      const stat = primaryStatFor(p, sort);
                      const status = p.claimStatus || (p.claimed ? 'verified' : 'unclaimed');
                      const tier = getPlayerRankTier(p.impactScore);
                      const earnedCount = getPlayerAchievements(p, rank).filter((b) => b.unlocked).length;

                      return (
                        <button
                          key={p.slug}
                          type="button"
                          onClick={() => openCareerCard(p, rank)}
                          className="w-full relative overflow-hidden flex items-center justify-between gap-2 min-h-[56px] px-3 sm:px-5 text-left cursor-pointer hover:brightness-110 transition-all"
                        >
                          {/* Horizontal halftone gradient fading into right solid color bar */}
                          <div
                            aria-hidden="true"
                            className="absolute inset-y-0 right-0 w-[56%] sm:w-[62%] pointer-events-none"
                            style={{
                              background: `linear-gradient(90deg, rgba(6,9,14,0) 0%, ${barColor}2e 45%, ${barColor} 78%, ${barColor} 100%)`,
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-y-0 right-[20%] w-[36%] pointer-events-none opacity-60"
                            style={{
                              backgroundImage: `radial-gradient(${barColor} 1.8px, transparent 2px)`,
                              backgroundSize: '8px 8px',
                              maskImage: 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 65%, rgba(0,0,0,0) 100%)',
                              WebkitMaskImage: 'linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,1) 65%, rgba(0,0,0,0) 100%)',
                            }}
                          />

                          {/* Left: Rank + Photo Avatar + Tier Crest + First BOLD LAST */}
                          <div className="relative z-10 flex items-center gap-2 sm:gap-3.5 min-w-0 flex-1 pr-2">
                            <span className="font-anton italic text-[20px] sm:text-[24px] text-white tabular-nums w-6 sm:w-8 shrink-0">
                              {rank}
                            </span>
                            {p.photoUrl ? (
                              <img
                                src={p.photoUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-full object-cover object-top border border-white/30 shrink-0 bg-[#0b101b]"
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="w-9 h-9 rounded-full border border-white/20 bg-white/[0.08] grid place-items-center text-[11px] font-bold text-white/85 shrink-0"
                              >
                                {getInitials(p.name)}
                              </span>
                            )}
                            <div className="shrink-0" title={`${tier.label} · ${earnedCount} achievements`}>
                              <RankTierCrest
                                tierId={tier.id}
                                division={tier.division}
                                primaryColor={tier.primaryColor}
                                secondaryColor={tier.secondaryColor}
                                glowColor={tier.glowColor}
                                size={24}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13.5px] sm:text-[15.5px] text-white truncate">
                                {first && <span className="font-normal text-white/80">{first} </span>}
                                <strong className="font-black uppercase tracking-[0.02em]">{last}</strong>
                              </p>
                              <p className="text-[10.5px] text-white/60 truncate tabular-nums">
                                {tier.shortLabel} · {p.city} · {p.matches}M
                                {earnedCount > 0 ? ` · ${earnedCount} Badges` : ''}
                                {status === 'verified' ? ' · Verified' : status === 'pending' ? ' · Pending' : ''}
                              </p>
                            </div>
                          </div>

                          {/* Right: City tag + stat badge on solid color bar */}
                          <div className="relative z-10 flex items-center gap-2 sm:gap-3.5 shrink-0 pl-2">
                            <span className="hidden sm:inline text-[11.5px] font-black uppercase tracking-[0.08em] text-white/95 drop-shadow-sm">
                              {p.runs}R · {p.sixes}×6 · {p.wickets}W
                            </span>
                            <span className="min-w-[54px] sm:min-w-[64px] text-right font-anton text-[20px] sm:text-[24px] text-white tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                              {stat.value}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Standings footer strip */}
                <div className="px-4 py-2.5 bg-[#090d14] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
                  <span>
                    Showing {playedPlayers.length} ranked{rosterPlayers.length > 0 ? ` · ${rosterPlayers.length} registered` : ''} players
                  </span>
                  <span className="font-semibold text-white/75">Tap any row to customize card</span>
                </div>
              </section>
            )}

            {/* Pre-Match Registered Players — visible right away so users can verify & see cards before playing */}
            {rosterPlayers.length > 0 && (
              <section
                aria-label="Registered players ready for matchday"
                className="rounded-3xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-4 sm:p-5 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--gc-border)] pb-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--gc-ochre-ink)]">
                      Ready for Matchday
                    </p>
                    <h2 className="font-anton uppercase tracking-[0.03em] text-[20px] sm:text-[24px] leading-tight text-[var(--gc-text)] mt-0.5">
                      Registered Players ({rosterPlayers.length})
                    </h2>
                    <p className="text-xs text-[var(--gc-text-2)] mt-1">
                      Tap any player card below to preview, claim/verify, or upload your photo before the first match. Stats update automatically after scoring.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
                  {rosterPlayers.map((p, idx) => {
                    const status = p.claimStatus || (p.claimed ? 'verified' : 'unclaimed');
                    const displayRank = playedPlayers.length + idx + 1;
                    return (
                      <button
                        key={p.slug}
                        type="button"
                        onClick={() => openCareerCard(p, displayRank)}
                        className="group min-w-0 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] hover:border-[var(--gc-ochre)]/65 hover:bg-[var(--gc-raised)] p-3 flex flex-col items-center text-center gap-2 transition-colors cursor-pointer"
                      >
                        <div className="relative">
                          {p.photoUrl ? (
                            <img
                              src={p.photoUrl}
                              alt={p.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover object-top border-2 border-[var(--gc-border-strong)] bg-[#0b101b]"
                            />
                          ) : (
                            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-[var(--gc-border-strong)] bg-[var(--gc-surface)] grid place-items-center font-anton text-lg text-[var(--gc-text)]">
                              {getInitials(p.name)}
                            </div>
                          )}
                          {p.teamLogo && (
                            <img
                              src={p.teamLogo}
                              alt={p.teamName || ''}
                              loading="lazy"
                              decoding="async"
                              className="w-6 h-6 rounded-full object-contain bg-black border border-white/25 p-0.5 absolute -bottom-1 -right-1"
                            />
                          )}
                        </div>

                        <div className="min-w-0 w-full">
                          <p className="text-[13px] sm:text-[14px] font-bold text-[var(--gc-text)] truncate">
                            {p.name}
                          </p>
                          <p className="text-[11px] text-[var(--gc-text-3)] truncate mt-0.5">
                            {p.teamName || 'Tournament Squad'}
                          </p>
                        </div>

                        <p
                          className={`text-[10.5px] font-bold uppercase tracking-[0.06em] mt-auto ${
                            status === 'verified'
                              ? 'text-[var(--gc-green-ink)]'
                              : status === 'pending'
                              ? 'text-[var(--gc-ochre-ink)]'
                              : 'text-[var(--gc-text-2)]'
                          }`}
                        >
                          {status === 'verified'
                            ? 'Verified · 0M'
                            : status === 'pending'
                            ? 'Pending Review'
                            : 'View / Claim Card'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* ── PLAYER CARD STUDIO MODAL (3 free + 2 premium collector styles + UPI unlock) ── */}
      {cardPlayer && (
        <div
          className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-3 sm:p-4"
          onClick={closeCardModal}
        >
          <div
            className="w-full max-w-[480px] rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] overflow-hidden flex flex-col max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-[var(--gc-border)] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--gc-ochre-ink)]">
                  Rank #{cardRank} · Player Card Studio
                </p>
                <h3 className="text-[16px] font-bold truncate">{cardPlayer.name}</h3>
              </div>
              <button
                type="button"
                onClick={closeCardModal}
                aria-label="Close card preview"
                className="w-9 h-9 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Style Switcher (No-Photo Wraps, Photo Collector Cards, Studio & Premium) + Photo Upload */}
            <div className="px-4 pt-3 pb-2.5 border-b border-[var(--gc-border)] flex flex-col gap-2.5 shrink-0 bg-[var(--gc-sunken)]/50">
              {/* Compact Photo Mode Filter Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'all', label: 'All Cards' },
                      { id: 'no-photo', label: 'No-Pic Wraps' },
                      { id: 'photo', label: 'Photo Cards' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setCardFilter(tab.id);
                        setPayOpen(false);
                        const matching = CARD_TEMPLATES.filter((st) =>
                          tab.id === 'all'
                            ? true
                            : tab.id === 'no-photo'
                              ? st.photoMode === 'no-photo'
                              : st.photoMode === 'photo' || st.photoMode === 'any'
                        );
                        if (matching.length > 0 && !matching.some((st) => st.id === cardStyle)) {
                          setCardStyle(matching[0].id);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        cardFilter === tab.id
                          ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)] font-bold'
                          : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(true)}
                  className="text-[11px] font-semibold text-[var(--gc-ochre-ink)] hover:underline cursor-pointer"
                >
                  Points & Tier Rules
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {CARD_TEMPLATES.filter((st) =>
                  cardFilter === 'all'
                    ? true
                    : cardFilter === 'no-photo'
                      ? st.photoMode === 'no-photo'
                      : st.photoMode === 'photo' || st.photoMode === 'any'
                ).map((st) => {
                  const unlocked = !st.premium || unlockedStyles.includes(st.id);
                  const pending = st.premium && pendingStyles.includes(st.id);
                  const active = cardStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        setCardStyle(st.id);
                        setPayOpen(false);
                      }}
                      className={`shrink-0 min-h-[42px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex flex-col items-start justify-center leading-tight ${
                        active
                          ? 'bg-[var(--gc-ochre)] border-[var(--gc-ochre)] text-[#0d111f]'
                          : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      <span className="whitespace-nowrap">{st.label}</span>
                      <span className="text-[10px] opacity-80 whitespace-nowrap tabular-nums">
                        {!st.premium
                          ? st.photoMode === 'no-photo'
                            ? 'Free · No Pic'
                            : st.photoMode === 'photo'
                              ? 'Free · Photo'
                              : 'Free'
                          : unlocked
                            ? 'Unlocked'
                            : pending
                              ? 'Pending'
                              : `₹${paymentConfig?.prices?.[st.id] ?? st.priceInr}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(cardStyle === 'oneofkind' || cardStyle === 'notorious') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    maxLength={28}
                    placeholder={cardStyle === 'notorious' ? 'Headline (optional)' : 'Card title (optional)'}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]"
                  />
                  <input
                    value={customQuote}
                    onChange={(e) => setCustomQuote(e.target.value)}
                    maxLength={54}
                    placeholder="Tagline / quote (optional)"
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap">
                {canEditCardPhoto ? (
                  <>
                    <label className={`min-h-[36px] px-3 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-xs font-semibold text-[var(--gc-text)] inline-flex items-center gap-1.5 ${photoUploading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}>
                      <span>{photoUploading ? 'Uploading WebP…' : cardPhotoUrl ? 'Change Photo' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" className="hidden" disabled={photoUploading} onChange={handlePhotoPick} />
                    </label>
                    <div className="flex items-center gap-2">
                      {photoSavedNote && (
                        <span className="text-[11px] text-[var(--gc-text-3)]">
                          {photoSavedNote}
                        </span>
                      )}
                      {cardPhotoUrl && (
                        <button
                          type="button"
                          disabled={photoUploading}
                          onClick={handleRemovePhoto}
                          className="text-xs font-medium text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] cursor-pointer disabled:opacity-50"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--gc-text-3)]">
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)]" />
                    <span>
                      {(cardPlayer.claimStatus === 'verified' || cardPlayer.claimed)
                        ? 'Verified card — only its verified owner can upload or change this photo'
                        : cardPlayer.claimStatus === 'pending'
                          ? 'Verification pending — photo upload unlocks once approved'
                          : 'Only verified card owners can upload photos — verify this card first'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Live Card Preview or Inline UPI Unlock Form */}
            <div className="p-4 flex flex-col justify-center items-center gap-3 overflow-y-auto bg-[#06090e] min-h-[260px]">
              {!isStyleUnlocked && payOpen ? (
                <form
                  onSubmit={submitCardUnlockUtr}
                  className="w-full max-w-[340px] rounded-2xl border border-white/15 bg-[var(--gc-surface)] p-4 flex flex-col gap-3 text-[var(--gc-text)]"
                >
                  <div className="text-center">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--gc-ochre-ink)]">
                      Unlock {activeTemplate.label}
                    </p>
                    <p className="text-[18px] font-bold tabular-nums mt-0.5">₹{stylePrice}</p>
                    <p className="text-[12px] text-[var(--gc-text-3)] mt-0.5">
                      Pay via UPI QR, enter UTR, and download the watermark-free HD PNG once verified.
                    </p>
                  </div>

                  {paymentConfig?.upi_qr_url ? (
                    <div className="mx-auto w-44 h-44 rounded-xl overflow-hidden bg-white p-2 border border-[var(--gc-border)]">
                      <img
                        src={paymentConfig.upi_qr_url}
                        alt="Gullycast UPI QR code"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : null}

                  {paymentConfig?.upi_id && (
                    <p className="text-center text-xs font-semibold text-[var(--gc-text-2)] select-all">
                      UPI: {paymentConfig.upi_id}
                    </p>
                  )}

                  {styleRejectedReason && (
                    <p className="text-xs text-[var(--gc-live-ink)] text-center">
                      {styleRejectedReason}
                    </p>
                  )}

                  <input
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="Enter 12-digit UPI UTR / Ref No."
                    maxLength={40}
                    required
                    className="min-h-[42px] px-3 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-brand)]"
                  />

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPayOpen(false)}
                      className="flex-1 min-h-[40px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] text-xs font-semibold cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={submittingUtr || !utrInput.trim()}
                      className="flex-1 min-h-[40px] rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {submittingUtr ? 'Submitting…' : 'Submit UTR'}
                    </button>
                  </div>
                </form>
              ) : !isStyleUnlocked ? (
                <>
                  <canvas
                    ref={lockedCanvasRef}
                    onContextMenu={(e) => e.preventDefault()}
                    aria-label={`${cardPlayer.name} ${activeTemplate.label} locked preview`}
                    className={`w-full max-w-[290px] h-auto rounded-xl border border-white/15 shadow-2xl select-none transition-opacity ${
                      renderingCard ? 'opacity-65' : 'opacity-100'
                    }`}
                  />
                  {isStylePending && (
                    <p className="text-[12px] text-[var(--gc-ochre-ink)] text-center">
                      Payment submitted — waiting for Admin approval to unlock download.
                    </p>
                  )}
                  {!isStylePending && styleRejectedReason && (
                    <p className="text-[12px] text-[var(--gc-live-ink)] text-center">
                      {styleRejectedReason}
                    </p>
                  )}
                </>
              ) : cardDataUrl ? (
                <div className="w-full flex flex-col items-center gap-3">
                  <img
                    src={cardDataUrl}
                    alt={`${cardPlayer.name} ${cardStyle} player card`}
                    className={`w-full max-w-[300px] rounded-xl border border-white/15 shadow-2xl transition-opacity ${
                      renderingCard ? 'opacity-65' : 'opacity-100'
                    }`}
                  />
                  <div className="w-full">
                    <PlayerBadgesPanel
                      player={cardPlayer}
                      rank={cardRank}
                      compact
                      onOpenRules={() => setRulesModalOpen(true)}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-white/60 py-10">Rendering card…</p>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3.5 border-t border-[var(--gc-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
              {(() => {
                const status = cardPlayer.claimStatus || (cardPlayer.claimed ? 'verified' : 'unclaimed');
                if (status === 'verified') {
                  return (
                    <span className="text-xs font-bold text-[var(--gc-green-ink)]">
                      Verified Player
                    </span>
                  );
                }
                if (status === 'pending') {
                  return (
                    <span className="text-xs font-semibold text-[var(--gc-ochre-ink)]">
                      Pending Admin Approval
                    </span>
                  );
                }
                if (myClaimedSlug && myClaimedSlug !== cardPlayer.slug && myClaimStatus !== 'unclaimed') {
                  return (
                    <span className="text-xs font-medium text-[var(--gc-text-3)]">
                      {myClaimStatus === 'verified'
                        ? 'Your account already owns a verified card'
                        : 'Pending request exists on another card'}
                    </span>
                  );
                }
                return (
                  <button
                    type="button"
                    disabled={claiming === cardPlayer.name}
                    onClick={() => claimPlayerHandle(cardPlayer.name)}
                    className="min-h-[42px] px-3.5 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer disabled:opacity-50"
                  >
                    {claiming === cardPlayer.name ? 'Requesting…' : 'Request Verification'}
                  </button>
                );
              })()}

              {isStyleUnlocked ? (
                <button
                  type="button"
                  onClick={downloadCareerCard}
                  disabled={!cardDataUrl || renderingCard}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isMobileOrPwa() ? 'Save to Photos' : 'Download PNG'}
                </button>
              ) : isStylePending ? (
                <span className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-xs font-bold inline-flex items-center">
                  Verification Pending
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!isAuthenticated() || !token) {
                      router.push('/login');
                      return;
                    }
                    setPayOpen(true);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold cursor-pointer"
                >
                  Unlock for ₹{stylePrice}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <TierAndPointsModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        player={cardPlayer}
        rank={cardPlayer ? cardRank : undefined}
      />
    </AppShell>
  );
}
