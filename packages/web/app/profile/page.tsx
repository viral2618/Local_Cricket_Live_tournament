'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import PlayerClaimCard from '@/components/PlayerClaimCard';
import { Icon } from '@/components/Icon';
import { Button, Segmented, Select, Toggle } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import {
  CAST,
  CAST_IDS,
  MeteonetsToon,
  TOONS,
  TOON_IDS,
  readCommentatorId,
  readToonId,
  saveCommentatorId,
  saveToonId,
  type CastId,
  type ToonId,
} from '@/components/CommentatorCast';
import { applyFrost, readFrost } from '@/lib/frost';
import {
  CARD_TEMPLATES,
  renderCareerCardAsync,
  type CareerCardPlayer,
  type CareerCardStyle,
} from '@/lib/careerCard';
import { PlayerBadgesPanel, TierAndPointsModal } from '@/components/PlayerBadges';
import { savePngImage } from '@/lib/saveImage';
import { quickNote } from '@/components/Feedback';
import pkg from '../../package.json';

const QUALITIES = ['Auto', '1080p', '720p', '480p', '360p'];

const PREFS: { key: string; title: string; sub: string; on: boolean }[] = [
  { key: 'six',    title: 'Six notifications',          sub: 'Push and toast for every six',              on: true },
  { key: 'wicket', title: 'Wicket notifications',       sub: 'Push and toast for every wicket',           on: true },
  { key: 'start',  title: 'Match start notifications',  sub: 'When a followed match goes live',           on: true },
  { key: 'end',    title: 'Match result notifications', sub: 'Final score and result',                    on: true },
  { key: 'moment', title: 'Special moment alerts',      sub: 'Hat-tricks, milestones, five-wicket hauls', on: true },
  { key: 'remind', title: 'Starting soon reminders',    sub: 'Fifteen minutes before a match',            on: false },
];

type Mood = 'talk' | 'celebrate' | 'big' | 'shock';

const MOOD_CONTROLS: { id: Mood; label: string }[] = [
  { id: 'talk', label: 'Talk' },
  { id: 'celebrate', label: '4! Four' },
  { id: 'big', label: '6! Six' },
  { id: 'shock', label: 'W! Wicket' },
];

function nameFromEmail(email: string): string {
  const local = (email || '').split('@')[0];
  const parts = local.split(/[._\-+]+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  return parts.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function getInitials(label: string): string {
  return (
    label
      .split(/[\s-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'GC'
  );
}

export default function ProfilePage() {
  const { user, token, isAdmin, logout } = useAuthStore();
  const router = useRouter();
  const [theme, setTheme] = useState<'dark' | 'daylight'>('dark');
  const [frostOn, setFrostOn] = useState(true);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [liveCount, setLiveCount] = useState(0);
  const [installEvt, setInstallEvt] = useState<Event | null>(null);

  // Player handle claim + Cloudinary WebP photo
  const [claimInput, setClaimInput] = useState('');
  const [claimedName, setClaimedName] = useState<string | null>(null);
  const [claimStatus, setClaimStatus] = useState<'unclaimed' | 'pending' | 'verified'>('unclaimed');
  const [claimedStats, setClaimedStats] = useState<CareerCardPlayer | null>(null);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState<string | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [claimLoading, setClaimLoading] = useState(false);
  const [editingClaim, setEditingClaim] = useState(false);

  // Settings tab (Playback & Display vs Notifications)
  const [settingsTab, setSettingsTab] = useState<'playback' | 'alerts'>('playback');

  // HD Career Card preview lightbox & Rank Badges Rules modal
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardStyle, setCardStyle] = useState<CareerCardStyle>('wrapped-obsidian');
  const [cardPreviewUrl, setCardPreviewUrl] = useState('');
  const [cardBusy, setCardBusy] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);

  // Separate: 1) Voice (2 free Hindi TTS) + 2) Watch screen character (all 18 Meteonets)
  const [voiceId, setVoiceId] = useState<CastId>(CAST_IDS[0]);
  const [toonId, setToonId] = useState<ToonId>('wrestler');
  const [previewMood, setPreviewMood] = useState<Mood>('talk');
  const [speakingDemo, setSpeakingDemo] = useState(false);
  const [stageTilt, setStageTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleStageMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    setStageTilt({ x: -ny * 14, y: nx * 18 });
  };
  const resetStageTilt = () => setStageTilt({ x: 0, y: 0 });

  // Notification preferences
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(PREFS.map((p) => [p.key, p.on]))
  );
  useEffect(() => {
    try {
      const s = localStorage.getItem('gc-prefs');
      if (s) setPrefs(JSON.parse(s));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('gc-prefs', JSON.stringify(prefs));
    } catch {}
  }, [prefs]);

  // Video quality preference
  const [quality, setQuality] = useState<string>(QUALITIES[0]);
  useEffect(() => {
    try {
      setQuality(localStorage.getItem('gc-quality') || QUALITIES[0]);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('gc-quality', quality);
    } catch {}
  }, [quality]);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (useAuthStore.getState()._hasHydrated) setReady(true);
    const unsub = useAuthStore.subscribe((s) => {
      if (s._hasHydrated) setReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    setVoiceId(readCommentatorId());
    setToonId(readToonId());
  }, []);

  const handleSelectVoice = (id: CastId) => {
    setVoiceId(id);
    saveCommentatorId(id);
    try {
      localStorage.setItem('gc-voice', id);
    } catch {}
    setSpeakingDemo(true);
    setPreviewMood('talk');
    window.setTimeout(() => setSpeakingDemo(false), 1300);
    quickNote(`Voice set to ${CAST[id].name} (${CAST[id].role})`);
  };

  const handleSelectToon = (id: ToonId) => {
    setToonId(id);
    saveToonId(id);
    setSpeakingDemo(true);
    setPreviewMood('big');
    window.setTimeout(() => {
      setPreviewMood('talk');
      setSpeakingDemo(false);
    }, 1050);
  };

  const triggerMood = (m: Mood) => {
    setPreviewMood(m);
    setSpeakingDemo(true);
  };

  const cycleToon = () => {
    const idx = TOON_IDS.indexOf(toonId);
    handleSelectToon(TOON_IDS[(idx + 1) % TOON_IDS.length]);
  };

  useEffect(() => {
    apiFetch('/api/matches')
      .then((r) => {
        const list = Array.isArray(r) ? r : [];
        setLiveCount(list.filter((m: { status?: string }) => m.status === 'live').length);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!ready || !token) return;
    apiFetch('/api/growth/my-claimed', { cache: 'no-store' }, token)
      .then((res) => {
        if (res?.claimedName) {
          setClaimedName(res.claimedName);
          setClaimInput(res.claimedName);
        }
        if (res?.claimStatus) setClaimStatus(res.claimStatus);
        if (res?.player) setClaimedStats(res.player);
        if (res?.profilePhotoUrl) setProfilePhotoUrl(res.profilePhotoUrl);
      })
      .catch(() => {});
  }, [ready, token]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    try {
      const t = localStorage.getItem('gc-theme');
      if (t === 'daylight' || t === 'dark') setTheme(t);
      setFrostOn(readFrost());
    } catch {}
    const syncFrost = () => setFrostOn(readFrost());
    window.addEventListener('gc-frost-change', syncFrost);
    return () => window.removeEventListener('gc-frost-change', syncFrost);
  }, []);
  useEffect(() => {
    if (!mounted) return;
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('gc-theme', theme);
    } catch {}
  }, [theme, mounted]);

  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  const email = user?.email || '';
  const displayName = claimedName || nameFromEmail(email);
  const initials = getInitials(displayName);
  const verified = (user as { email_verified?: boolean } | null)?.email_verified;
  const activeToon = TOONS[toonId];
  const activeToonIndex = String(TOON_IDS.indexOf(toonId) + 1).padStart(2, '0');
  const activeVoice = CAST[voiceId];
  const enabledPrefsCount = PREFS.filter((p) => prefs[p.key]).length;

  async function handleProfilePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (!token) {
      router.push('/login');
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
    const prevPhotoUrl = profilePhotoUrl;
    const previewBlob = URL.createObjectURL(file);
    setProfilePhotoUrl(previewBlob);
    setPhotoUploading(true);
    try {
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
      const fd = new FormData();
      fd.append('photo', file);
      const res = await fetch(`${apiBase}/api/growth/my-photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.photoUrl) {
        throw new Error(json?.error || 'Could not upload photo');
      }
      setProfilePhotoUrl(json.photoUrl);
      quickNote('Profile photo updated');
    } catch (err: any) {
      setProfilePhotoUrl(prevPhotoUrl);
      quickNote(err?.message || 'Could not save profile photo');
    } finally {
      try { URL.revokeObjectURL(previewBlob); } catch {}
      setPhotoUploading(false);
    }
  }

  async function handleClaimPlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      router.push('/login');
      return;
    }
    const clean = claimInput.trim();
    if (clean.length < 2) return;
    setClaimLoading(true);
    try {
      const res = await apiFetch(
        '/api/growth/claim-player',
        { method: 'POST', body: JSON.stringify({ playerName: clean }) },
        token
      );
      setClaimedName(res?.claimedName || clean);
      setClaimStatus(res?.claimStatus || 'pending');
      setClaimedStats(res?.player || null);
      setEditingClaim(false);
      quickNote(res?.message || `Linked: ${res?.claimedName || clean}`);
    } catch (err: any) {
      quickNote(err?.message || 'Could not link player name');
    } finally {
      setClaimLoading(false);
    }
  }

  function buildProfileCardPlayer(): CareerCardPlayer {
    return (
      claimedStats || {
        name: displayName,
        city: 'Local Ground',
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
        claimed: claimStatus === 'verified',
        claimStatus,
      }
    );
  }

  async function generateCareerCard(overrideStyle?: CareerCardStyle): Promise<string> {
    const player = buildProfileCardPlayer();
    const origin = typeof window !== 'undefined' ? window.location.host : 'gullycast.app';
    return renderCareerCardAsync(player, {
      style: overrideStyle || cardStyle,
      photoUrl: profilePhotoUrl,
      rank: 1,
      originUrl: origin,
    });
  }

  async function switchProfileCardStyle(nextStyle: CareerCardStyle) {
    setCardStyle(nextStyle);
    setCardBusy(true);
    try {
      const url = await generateCareerCard(nextStyle);
      setCardPreviewUrl(url);
    } catch {
      quickNote('Could not render selected card');
    } finally {
      setCardBusy(false);
    }
  }

  async function openCardPreview() {
    const initialStyle: CareerCardStyle = profilePhotoUrl ? 'wrapped-halo' : 'wrapped-obsidian';
    setCardStyle(initialStyle);
    setCardModalOpen(true);
    setCardBusy(true);
    try {
      const url = await generateCareerCard(initialStyle);
      setCardPreviewUrl(url);
    } catch {
      quickNote('Could not generate card');
      setCardModalOpen(false);
    } finally {
      setCardBusy(false);
    }
  }

  async function downloadMyCareerCard() {
    const dataUrl = cardPreviewUrl || (await generateCareerCard());
    setCardPreviewUrl(dataUrl);
    const filename = `gullycast-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-card.png`;
    try {
      const result = await savePngImage(dataUrl, filename, `${displayName} · Gullycast Card`);
      if (result === 'shared') {
        quickNote('Tap "Save Image" to add to Photos');
      } else if (result === 'downloaded') {
        quickNote('Career card saved as PNG');
      } else if (result === 'unsupported') {
        quickNote('Press & hold the card image → Save to Photos');
      }
    } catch {
      quickNote('Could not save PNG — press & hold image to save');
    }
  }

  const statItems = claimedStats
    ? [
        { label: 'Runs', value: claimedStats.runs },
        { label: 'SR', value: claimedStats.strikeRate.toFixed(0) },
        { label: 'Sixes', value: claimedStats.sixes },
        { label: 'Wkts', value: claimedStats.wickets },
        { label: 'Impact', value: claimedStats.impactScore },
      ]
    : null;

  return (
    <AppShell liveCount={liveCount} unreadCount={0}>
      <div className="min-h-[calc(100dvh-64px)] overflow-x-clip bg-[var(--gc-bg)] text-[var(--gc-text)]">
        <main className="mx-auto w-full max-w-[1200px] px-3 sm:px-6 py-4 sm:py-8 pb-28 lg:pb-14">
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-[minmax(300px,350px)_minmax(0,1fr)] lg:items-start">
            {/* ── LEFT: Player Pass (sticky on desktop, native Dusk Cricket palette) ── */}
            <aside className="lg:sticky lg:top-[84px] min-w-0">
              <section className="relative overflow-hidden rounded-[20px] sm:rounded-[22px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-4 sm:p-6">
                {/* Brand stripe matching Gullycast dusk cricket identity */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[var(--gc-brand)]"
                />

                <div className="flex items-center justify-between text-[12px] text-[var(--gc-text-3)]">
                  <span>{ready && isAdmin() ? 'Organiser Pass' : 'Player Pass'}</span>
                  <span className="tabular-nums text-[var(--gc-text-2)]">Toon {activeToonIndex}</span>
                </div>

                {/* Avatar + Paired Mini Meteonets Companion */}
                <div className="mt-6 flex flex-col items-center text-center">
                  <div className="relative">
                    <div className="w-[92px] h-[92px] sm:w-[104px] sm:h-[104px] rounded-full p-[3px] bg-[var(--gc-brand)]">
                      <div className="w-full h-full rounded-full overflow-hidden bg-[var(--gc-sunken)] grid place-items-center border-2 border-[var(--gc-surface)]">
                        {profilePhotoUrl ? (
                          <img
                            src={profilePhotoUrl}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <span className="font-anton text-[32px] sm:text-[36px] tracking-wide text-[var(--gc-text)]">
                            {initials}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Mini Meteonets buddy perched beside avatar */}
                    <button
                      type="button"
                      onClick={cycleToon}
                      title={`Active toon: ${activeToon.name}. Tap to switch.`}
                      aria-label={`Active character ${activeToon.name}. Tap to switch.`}
                      className="absolute -left-4 sm:-left-6 -bottom-1 cursor-pointer active:scale-90 transition-transform"
                    >
                      <MeteonetsToon id={toonId} size={42} idle />
                    </button>

                    {/* Camera upload */}
                    <label
                      title="Upload profile photo"
                      className={`absolute -right-1 bottom-0 w-9 h-9 rounded-full border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] grid place-items-center text-[var(--gc-text)] hover:bg-[var(--gc-brand)] hover:text-[var(--gc-brand-on)] transition-colors ${
                        photoUploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <Icon name="camera" size={16} />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={photoUploading}
                        onChange={handleProfilePhotoUpload}
                      />
                    </label>
                  </div>

                  <h1 className="font-anton text-[26px] sm:text-[32px] leading-[1.05] tracking-[0.01em] text-[var(--gc-text)] mt-4 sm:mt-5 text-balance max-w-full break-words">
                    {displayName}
                  </h1>
                  <p className="text-[13px] text-[var(--gc-text-3)] mt-1 truncate max-w-full">
                    {email || 'Gullycast member'}
                    {verified === true || claimStatus === 'verified' ? ' · Verified' : ''}
                  </p>
                </div>

                {/* Real Claimed Career Stats OR Inline Link Form */}
                {statItems && !editingClaim ? (
                  <div className="mt-6 pt-5 border-t border-[var(--gc-border)]">
                    <div className="grid grid-cols-5 gap-1 text-center tabular-nums">
                      {statItems.map((s) => (
                        <div key={s.label}>
                          <div className="font-anton text-[18px] sm:text-[21px] leading-none text-[var(--gc-text)]">{s.value}</div>
                          <div className="text-[10px] sm:text-[10.5px] text-[var(--gc-text-3)] mt-1">{s.label}</div>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingClaim(true)}
                      className="mt-3.5 w-full min-h-[36px] text-[12px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors cursor-pointer"
                    >
                      {claimStatus === 'pending' ? 'Approval pending · Edit name' : 'Change scorecard name'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleClaimPlayer} className="mt-6 pt-5 border-t border-[var(--gc-border)] flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="gc-claim-input" className="text-[12px] font-semibold text-[var(--gc-text-2)]">
                        Scorecard player name
                      </label>
                      {editingClaim && (
                        <button
                          type="button"
                          onClick={() => setEditingClaim(false)}
                          className="text-[11.5px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <div className="flex flex-col min-[380px]:flex-row gap-2">
                      <input
                        id="gc-claim-input"
                        value={claimInput}
                        onChange={(e) => setClaimInput(e.target.value)}
                        placeholder="e.g. Virat Patel"
                        className="flex-1 min-w-0 min-h-[44px] rounded-[12px] border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] px-3 text-[13.5px] text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] outline-none focus:border-[var(--gc-brand)] transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={claimLoading || claimInput.trim().length < 2}
                        className="min-h-[44px] px-4 rounded-[12px] bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[12.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 transition-colors"
                      >
                        {claimLoading ? 'Saving…' : claimedName ? 'Save' : 'Link'}
                      </button>
                    </div>
                    <p className="text-[11.5px] text-[var(--gc-text-3)] leading-snug">
                      Match the exact name entered by your scorer to unlock career stats.
                    </p>
                  </form>
                )}

                {/* Competitive Rank Tier & Earned Badges */}
                <div className="mt-4">
                  <PlayerBadgesPanel
                    player={buildProfileCardPlayer()}
                    compact
                    onOpenRules={() => setRulesModalOpen(true)}
                  />
                </div>

                <PlayerClaimCard />

                {/* Primary Actions */}
                <div className="mt-6 flex flex-col gap-2.5">
                  <Button variant="primary" icon="download" block onClick={openCardPreview}>
                    View & Download Card
                  </Button>

                  {ready && isAdmin() && (
                    <Link
                      href="/admin"
                      className="gc-ice-admin-btn w-full min-h-[44px] text-[13px]"
                    >
                      <Icon name="shield" size={15} strokeWidth={2.2} />
                      Open Admin Desk
                    </Link>
                  )}

                  {installEvt && (
                    <Button
                      variant="secondary"
                      block
                      onClick={() => {
                        (installEvt as { prompt?: () => void }).prompt?.();
                        setInstallEvt(null);
                      }}
                    >
                      Install Gullycast App
                    </Button>
                  )}
                </div>

                {/* Sign out footer */}
                <div className="mt-5 pt-4 border-t border-[var(--gc-border)] flex items-center justify-between text-[12px] text-[var(--gc-text-3)]">
                  <span>Gullycast v{pkg.version}</span>
                  <button
                    type="button"
                    onClick={() => setLogoutOpen(true)}
                    className="min-h-[34px] px-2.5 rounded-lg text-[12.5px] font-semibold text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Log out
                  </button>
                </div>
              </section>
            </aside>

            {/* ── RIGHT: 1) Meteonets Commentary Studio  2) Full Settings & Alerts ── */}
            <div className="flex flex-col gap-4 sm:gap-6 min-w-0">
              {/* 1. Meteonets Commentary Studio (consistent Dusk Cricket card) */}
              <section className="rounded-[20px] sm:rounded-[22px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-4 sm:p-6 flex flex-col gap-5 sm:gap-6">
                {/* Spotlight stage */}
                <div className="flex flex-col md:flex-row items-center gap-4 sm:gap-7 pb-5 sm:pb-6 border-b border-[var(--gc-border)]">
                  <button
                    type="button"
                    onPointerMove={handleStageMove}
                    onPointerLeave={resetStageTilt}
                    onPointerCancel={resetStageTilt}
                    onClick={() =>
                      triggerMood(
                        previewMood === 'big'
                          ? 'shock'
                          : previewMood === 'shock'
                            ? 'celebrate'
                            : 'big'
                      )
                    }
                    aria-label={`Play animation for ${activeToon.name}`}
                    className="relative w-[156px] h-[156px] sm:w-[196px] sm:h-[196px] shrink-0 grid place-items-center rounded-2xl meteo-brackets cursor-pointer overflow-hidden pb-3 pt-2 px-3"
                    style={{
                      color: activeToon.accent,
                      background: `radial-gradient(circle at 50% 30%, rgba(255,255,255,0.08) 0%, var(--gc-sunken) 65%)`,
                      boxShadow: `inset 0 0 0 1px var(--gc-border), 0 18px 36px rgba(0,0,0,0.34)`,
                    }}
                  >
                    {/* Studio pedestal horizon line */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-[18%] h-px opacity-25"
                      style={{ background: `linear-gradient(90deg, transparent, ${activeToon.accent}, transparent)` }}
                    />
                    <span className="absolute top-2.5 left-3 text-[10.5px] font-mono tabular-nums text-[var(--gc-text-3)]">
                      {activeToonIndex}
                    </span>
                    <MeteonetsToon
                      id={toonId}
                      size={140}
                      speaking={speakingDemo}
                      mood={previewMood}
                      idle={!speakingDemo && previewMood === 'talk'}
                      reflective
                      tiltX={stageTilt.x}
                      tiltY={stageTilt.y}
                      className="w-full h-full"
                    />
                  </button>

                  <div className="flex-1 min-w-0 w-full flex flex-col gap-4 text-center md:text-left">
                    <div>
                      <p className="text-[12px] text-[var(--gc-text-3)]">
                        Meteonets · {activeToon.vibe}
                      </p>
                      <h2 className="font-anton text-[32px] sm:text-[44px] leading-[0.98] tracking-[0.01em] text-[var(--gc-text)] mt-1">
                        {activeToon.name}
                      </h2>
                      <p className="text-[13px] text-[var(--gc-text-2)] mt-1.5">
                        Live Watch character paired with{' '}
                        <strong className="text-[var(--gc-text)]">{activeVoice.name}</strong> ({activeVoice.role}).
                      </p>
                    </div>

                    {/* 2 Free Voices */}
                    <div>
                      <p className="text-[12px] font-semibold text-[var(--gc-text-2)] mb-2">
                        Commentary voice (2 free Hindi voices)
                      </p>
                      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                        {CAST_IDS.map((id) => {
                          const v = CAST[id];
                          const active = voiceId === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleSelectVoice(id)}
                              aria-pressed={active}
                              className={`min-h-[48px] px-3.5 py-2 rounded-[12px] border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                active
                                  ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)] border-[var(--gc-brand)]'
                                  : 'bg-[var(--gc-sunken)] text-[var(--gc-text)] border-[var(--gc-border)] hover:border-[var(--gc-border-strong)]'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="block text-[14px] font-bold leading-none">{v.name}</span>
                                <span
                                  className={`block text-[11px] mt-1 leading-none truncate ${
                                    active ? 'opacity-80' : 'text-[var(--gc-text-3)]'
                                  }`}
                                >
                                  {v.role}
                                </span>
                              </div>
                              <span className="text-[11px] font-bold shrink-0">
                                {active ? 'Active' : 'Use'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Reaction test buttons */}
                    <div className="flex flex-wrap items-center justify-center md:justify-start gap-1.5">
                      {MOOD_CONTROLS.map((m) => {
                        const on = previewMood === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => triggerMood(m.id)}
                            className={`min-h-[38px] sm:min-h-[34px] px-3 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                              on
                                ? 'bg-[var(--gc-raised)] text-[var(--gc-text)] border-[var(--gc-brand)]'
                                : 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border-[var(--gc-border)] hover:text-[var(--gc-text)]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 18-Meteonets Collector Grid */}
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-3.5">
                    <h3 className="font-anton text-[20px] sm:text-[22px] leading-none text-[var(--gc-text)]">
                      Watch Screen Characters
                    </h3>
                    <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums shrink-0">
                      {activeToonIndex} / {TOON_IDS.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 sm:gap-2.5">
                    {TOON_IDS.map((id, idx) => {
                      const t = TOONS[id];
                      const active = toonId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleSelectToon(id)}
                          aria-pressed={active}
                          className={`group relative flex flex-col items-center justify-between gap-1.5 pt-3 pb-2.5 px-1.5 sm:px-2 rounded-xl bg-[var(--gc-sunken)] meteo-brackets transition-transform duration-150 cursor-pointer hover:scale-[1.03] active:scale-95 min-w-0 ${
                            active ? 'ring-1 ring-[var(--gc-brand)]' : ''
                          }`}
                          style={{
                            color: active ? t.accent : 'var(--gc-border-strong)',
                          }}
                        >
                          <span className="absolute top-1.5 left-2 text-[9.5px] font-mono tabular-nums text-[var(--gc-text-3)]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <MeteonetsToon
                            id={id}
                            size={68}
                            idle={active}
                            speaking={active && speakingDemo}
                            className="w-full max-w-[68px]"
                          />
                          <span
                            className={`text-[11px] sm:text-[11.5px] leading-tight truncate max-w-full ${
                              active
                                ? 'text-[var(--gc-text)] font-bold'
                                : 'text-[var(--gc-text-2)] group-hover:text-[var(--gc-text)]'
                            }`}
                          >
                            {t.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. Restored Complete Settings & Notifications Section */}
              <section className="rounded-[20px] sm:rounded-[22px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] overflow-hidden">
                <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-4 border-b border-[var(--gc-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-anton text-[22px] sm:text-[24px] leading-none text-[var(--gc-text)]">
                      Settings
                    </h2>
                    <p className="text-[12px] sm:text-[12.5px] text-[var(--gc-text-3)] mt-1">
                      {quality} quality · {theme === 'dark' ? 'Dark' : 'Daylight'} theme · {enabledPrefsCount}/{PREFS.length} alerts on
                    </p>
                  </div>

                  {/* Segmented tab switcher */}
                  <div className="flex items-center gap-1 p-1 rounded-[12px] bg-[var(--gc-sunken)] border border-[var(--gc-border)] w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setSettingsTab('playback')}
                      className={`flex-1 sm:flex-none px-3.5 min-h-[38px] sm:min-h-[34px] rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        settingsTab === 'playback'
                          ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                          : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      App & Playback
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsTab('alerts')}
                      className={`flex-1 sm:flex-none px-3.5 min-h-[38px] sm:min-h-[34px] rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        settingsTab === 'alerts'
                          ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                          : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      Notifications
                    </button>
                  </div>
                </div>

                {settingsTab === 'playback' ? (
                  <div className="px-5 sm:px-6 py-5 flex flex-col gap-5">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <p className="text-[12.5px] font-semibold text-[var(--gc-text-2)] mb-2">
                          Default video quality
                        </p>
                        <Select
                          value={quality}
                          onChange={(e) => setQuality(e.target.value)}
                          aria-label="Default video quality"
                        >
                          {QUALITIES.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <p className="text-[12.5px] font-semibold text-[var(--gc-text-2)] mb-2">
                          App theme
                        </p>
                        <Segmented
                          label="Theme"
                          value={theme}
                          onChange={setTheme}
                          items={[
                            { value: 'dark', label: 'Dark', icon: 'moon' },
                            { value: 'daylight', label: 'Daylight', icon: 'sun' },
                          ]}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--gc-border)]">
                      <div>
                        <p className="text-[14px] font-semibold text-[var(--gc-text)]">Winter frost</p>
                        <p className="text-[12.5px] text-[var(--gc-text-3)]">
                          Snow caps, frost corners and drifting crystals.
                        </p>
                      </div>
                      <Toggle
                        on={frostOn}
                        label="Winter frost"
                        onChange={(v) => {
                          setFrostOn(v);
                          applyFrost(v);
                        }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--gc-border)] text-[12.5px]">
                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => {
                            try { sessionStorage.setItem('gc_user_tour_force', '1'); } catch {}
                            router.push('/home');
                          }}
                          className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] underline underline-offset-4 cursor-pointer"
                        >
                          Replay app guide
                        </button>
                        <a
                          href="mailto:support@gullycast.app?subject=Gullycast%20support"
                          className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] underline underline-offset-4"
                        >
                          Support
                        </a>
                      </div>
                      <span className="text-[var(--gc-text-3)] tabular-nums">
                        Gullycast v{pkg.version}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="px-5 sm:px-6 py-2 divide-y divide-[var(--gc-border)]">
                    {PREFS.map((p) => (
                      <div key={p.key} className="flex items-center gap-4 py-3.5">
                        <div className="flex-1 min-w-0">
                          <p className="text-[14px] font-semibold text-[var(--gc-text)]">{p.title}</p>
                          <p className="text-[12.5px] text-[var(--gc-text-3)]">{p.sub}</p>
                        </div>
                        <Toggle
                          on={!!prefs[p.key]}
                          label={p.title}
                          onChange={(v) => setPrefs((s) => ({ ...s, [p.key]: v }))}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>

        {/* HD Career Card Preview Lightbox */}
        {cardModalOpen && (
          <div
            className="fixed inset-0 z-[9999] grid place-items-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={() => setCardModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Career card preview"
          >
            <div
              className="w-full max-w-[420px] rounded-[22px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-4 shadow-2xl flex flex-col gap-3.5 max-h-[92dvh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {CARD_TEMPLATES.filter((t) => !t.premium).map((tpl) => {
                  const active = cardStyle === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => switchProfileCardStyle(tpl.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                          : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl overflow-hidden bg-[var(--gc-sunken)] aspect-[4/5] grid place-items-center border border-[var(--gc-border)]">
                {cardBusy || !cardPreviewUrl ? (
                  <span className="text-[13px] text-[var(--gc-text-3)]">Generating card…</span>
                ) : (
                  <img
                    src={cardPreviewUrl}
                    alt={`${displayName} career card`}
                    className="w-full h-full object-contain block"
                  />
                )}
              </div>
              <div className="flex gap-2.5">
                <Button variant="secondary" block onClick={() => setCardModalOpen(false)}>Close</Button>
                <Button variant="primary" block onClick={downloadMyCareerCard} disabled={cardBusy || !cardPreviewUrl}>
                  Download PNG
                </Button>
              </div>
            </div>
          </div>
        )}

        <TierAndPointsModal
          open={rulesModalOpen}
          onClose={() => setRulesModalOpen(false)}
          player={buildProfileCardPlayer()}
        />

        {/* Logout Confirmation */}
        {logoutOpen && (
          <div
            className="fixed inset-0 z-[9999] grid place-items-center p-5 bg-black/75 backdrop-blur-sm"
            onClick={() => setLogoutOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Log out"
          >
            <div
              className="w-full max-w-[360px] rounded-[22px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] shadow-2xl p-6 text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="font-anton text-[24px] text-[var(--gc-text)]">Log out?</h2>
              <p className="text-[13px] text-[var(--gc-text-3)] mt-1.5">
                Your voice, Watch character and settings stay saved on this device.
              </p>
              <div className="mt-5 flex gap-2.5">
                <Button variant="secondary" block onClick={() => setLogoutOpen(false)}>Cancel</Button>
                <Button variant="destructive" block onClick={() => { setLogoutOpen(false); logout(); router.push('/login'); }}>
                  Log out
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
