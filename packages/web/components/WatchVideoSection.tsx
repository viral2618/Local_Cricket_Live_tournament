'use client';

import dynamic from 'next/dynamic';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import VideoPlayer, { type Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreHistory from '@/components/ScoreHistory';
import LiveChat from '@/components/LiveChat';
import AdBanner from '@/components/AdBanner';
import DrsOverlay from '@/components/DrsOverlay';
import StreamOffScreen from '@/components/StreamOffScreen';
import AuctionStreamPlayer from '@/components/AuctionStreamPlayer';
import { Icon, type IconName } from '@/components/Icon';
import type { ReplayUnlockState } from '@/lib/replayUnlock';
import { quickNote } from '@/components/Feedback';
import { BallChip, CompletionCheckmark } from '@/components/Ui';
import { CornerFrost, SnowCap, SnowFlurries } from '@/components/WinterFrost';
import { useAuthStore } from '@/store/authStore';
import { registerDevicePush } from '@/lib/firebase-messaging';
import { buildWhatsAppMatchText, renderMatchPosterBlob } from '@/lib/matchPoster';
import { savePngImage } from '@/lib/saveImage';
import type { MatchScore } from '@/hooks/useLiveScore';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { WatchTab } from '@/app/match/[id]/watch/page';

// Lazy-load MatchReport so the xlsx library never weighs down initial watch page load
const MatchReport = dynamic(() => import('@/components/MatchReport'), {
  ssr: false,
  loading: () => (
    <div className="py-10 text-center text-[13.5px] text-[var(--gc-text-3)]">
      Loading match report…
    </div>
  ),
});

interface AdItem {
  id: string;
  image_url: string;
  link_url: string | null;
  title: string;
  sponsor_name?: string;
}

interface Props {
  matchId: string;
  matchTitle: string;
  matchVenue?: string;
  streams: Stream[];
  hasRealStream: boolean;
  loading: boolean;
  streamingEnabled: boolean;
  streamReloadKey: number;
  adBreak: boolean;
  adList: AdItem[];
  overlayAds?: AdItem[];
  viewerCount: number | null;
  score: MatchScore | null;
  matchEnded: boolean;
  teamA: string;
  teamB: string;
  activeTab: WatchTab;
  onTabChange: (t: WatchTab) => void;
  chatReady: boolean;
  onViewerCount: (n: number) => void;
  chatMessages: ChatMessage[];
  chatConnected: boolean;
  onChatSend: (message: string, username: string) => void;
  syncToVideo: boolean;
  onToggleSyncToVideo?: () => void;
  feedOffline?: boolean;
  pausedFrozenSec?: number | null;
  onStreamOffline?: (info?: { reason?: string }) => void;
  onStreamOnline?: () => void;
  onRetryStream?: () => void;
  replayUnlock?: ReplayUnlockState | null;
  replayYtVideoId?: string | null;
  replayVideoUrl?: string | null;
  h2h?: { teamAWins: number; teamBWins: number; ties: number; total: number } | null;
}

const TABS: { key: WatchTab; label: string; icon: IconName }[] = [
  { key: 'score', label: 'Live', icon: 'activity' },
  { key: 'history', label: 'Scorecard', icon: 'scoreboard' },
  { key: 'chat', label: 'Chat', icon: 'users' },
  { key: 'report', label: 'Report', icon: 'trophy' },
];

const DISPLAY_FONT = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

function calcOversToBalls(overs: number): number {
  const whole = Math.floor(overs);
  const part = Math.round((overs - whole) * 10);
  return whole * 6 + part;
}

function calcStrikeRate(runs: number, balls: number): string {
  if (!balls || balls <= 0) return '—';
  return ((runs / balls) * 100).toFixed(1);
}

function calcProjected(score: MatchScore): number | null {
  if (score.inning !== 1 || score.overs <= 0 || score.totalOvers <= 0) return null;
  const ballsBowled = calcOversToBalls(score.overs);
  if (ballsBowled <= 0) return null;
  return Math.round((score.runs / ballsBowled) * score.totalOvers * 6);
}

/* ── Broadcast Scoreboard Band — flush beneath the video stage, zero card clutter ── */
const BroadcastScoreboard = memo(function BroadcastScoreboard({
  score,
  teamA,
  teamB,
  matchEnded,
}: {
  score: MatchScore;
  teamA: string;
  teamB: string;
  matchEnded: boolean;
}) {
  const totalBalls = Math.max(1, score.totalOvers * 6);
  const bowledBalls = Math.min(totalBalls, calcOversToBalls(score.overs));
  const ballsLeft = Math.max(0, totalBalls - bowledBalls);
  const target = score.target ?? null;
  const isChase = score.inning === 2 && target !== null;
  const runsNeeded = isChase ? Math.max(0, target - score.runs) : null;
  const chaseWon = isChase && score.runs >= target;
  const defendingWon =
    isChase && (score.wickets >= 10 || score.overs >= score.totalOvers) && score.runs < target;
  const projected = calcProjected(score);

  const progressRatio = isChase && target && target > 0
    ? Math.min(1, Math.max(0.03, score.runs / target))
    : Math.min(1, Math.max(0.03, bowledBalls / totalBalls));

  const recentBalls = (score.lastBalls || []).slice(-6);
  const remainingSlots = Math.max(0, 6 - recentBalls.length);

  const rrrColor =
    score.rrr > 12
      ? 'var(--gc-live-ink)'
      : score.rrr > 9
        ? 'var(--gc-ochre-ink)'
        : 'var(--gc-green-ink)';

  return (
    <section
      aria-label="Live scoreboard"
      className="gc-ice-rim-glow w-full bg-[var(--gc-surface)] border-t border-b border-[var(--gc-border)]"
    >
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-4 sm:py-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.05fr)_minmax(0,0.85fr)] md:items-center md:gap-6">
          {/* Primary Score Anchor */}
          <div className="flex items-end gap-5 sm:gap-7 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[12px] text-[var(--gc-text-3)] mb-0.5">
                <span className="font-semibold text-[var(--gc-text)] truncate max-w-[180px] sm:max-w-[240px]">
                  {score.battingTeam || teamA}
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  {score.inning === 2 ? '2nd innings' : '1st innings'}
                </span>
              </div>
              <div className="flex items-baseline gap-2.5">
                <span
                  data-testid="live-score"
                  className="gc-score text-[var(--gc-text)] tabular-nums leading-[0.95]"
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 700,
                    fontSize: 'clamp(42px, 5vw, 60px)',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {score.runs}/{score.wickets}
                </span>
                <span className="text-[14px] sm:text-[15px] font-medium text-[var(--gc-text-3)] tabular-nums whitespace-nowrap">
                  {score.overs} / {score.totalOvers} ov
                </span>
              </div>
            </div>

            {isChase && (
              <div className="min-w-0 pl-5 border-l border-[var(--gc-border)] shrink-0">
                <p className="text-[11.5px] text-[var(--gc-text-3)] truncate max-w-[120px]">
                  {score.bowlingTeam || teamB}
                </p>
                <p
                  className="text-[var(--gc-text-2)] font-bold tabular-nums leading-none mt-1"
                  style={{ fontFamily: DISPLAY_FONT, fontSize: 'clamp(24px, 2.8vw, 32px)' }}
                >
                  {Math.max(0, target - 1)}
                </p>
                <p className="text-[11px] text-[var(--gc-text-3)] tabular-nums mt-0.5">
                  Target {target}
                </p>
              </div>
            )}
          </div>

          {/* Match Situation & GPU-composited Progress Bar */}
          <div className="min-w-0 flex flex-col gap-2.5 lg:border-x lg:border-[var(--gc-border)] lg:px-6">
            {chaseWon ? (
              <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--gc-green-ink)]">
                <CompletionCheckmark size={18} label="Match complete" />
                {score.battingTeam || teamA} won by {Math.max(0, 10 - score.wickets)}{' '}
                {10 - score.wickets === 1 ? 'wicket' : 'wickets'}
              </p>
            ) : defendingWon ? (
              <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--gc-green-ink)]">
                <CompletionCheckmark size={18} label="Match complete" />
                {score.bowlingTeam || teamB} won by {Math.max(0, (target ?? 0) - score.runs - 1)}{' '}
                {(target ?? 0) - score.runs - 1 === 1 ? 'run' : 'runs'}
              </p>
            ) : isChase ? (
              <p className="text-[14px] font-medium text-[var(--gc-text)] leading-snug">
                Need{' '}
                <strong className="tabular-nums text-[var(--gc-ochre-ink)]">{runsNeeded}</strong>{' '}
                runs from{' '}
                <strong className="tabular-nums text-[var(--gc-ochre-ink)]">{ballsLeft}</strong>{' '}
                balls
              </p>
            ) : (
              <p className="text-[14px] font-medium text-[var(--gc-text-2)] leading-snug">
                {matchEnded
                  ? 'First innings complete'
                  : projected !== null
                    ? (
                      <>
                        Projected{' '}
                        <strong className="tabular-nums text-[var(--gc-text)]">{projected}</strong>{' '}
                        at current rate
                      </>
                    )
                    : 'Match in progress'}
              </p>
            )}

            <div className="h-[4px] w-full rounded-full bg-[var(--gc-sunken)] overflow-hidden">
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-300 ease-out"
                style={{
                  transform: `scaleX(${progressRatio})`,
                  background: isChase ? 'var(--gc-ochre)' : 'var(--gc-brand)',
                }}
              />
            </div>

            <div className="flex items-center gap-2.5 text-[12.5px] text-[var(--gc-text-3)] flex-wrap tabular-nums">
              <span>
                CRR <strong className="text-[var(--gc-text)] font-semibold">{score.crr.toFixed(2)}</strong>
              </span>
              {isChase && !chaseWon && !defendingWon && score.rrr > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    RRR{' '}
                    <strong className="font-semibold" style={{ color: rrrColor }}>
                      {score.rrr.toFixed(2)}
                    </strong>
                  </span>
                </>
              )}
              {score.partnership > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    P&apos;ship{' '}
                    <strong className="text-[var(--gc-text-2)] font-semibold">
                      {score.partnership}
                    </strong>{' '}
                    ({score.partnershipBalls})
                  </span>
                </>
              )}
              {score.last5OversRuns > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Last 5{' '}
                    <strong className="text-[var(--gc-text-2)] font-semibold">
                      {score.last5OversRuns}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Recent Deliveries (Unboxed) */}
          <div className="min-w-0 flex flex-col gap-2 md:col-span-2 lg:col-span-1 pt-3 md:pt-0 border-t border-[var(--gc-border)] md:border-t-0">
            <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--gc-text-3)]">
              <span className="font-semibold text-[var(--gc-text-2)]">This over</span>
              {score.lastWicket && (
                <span className="truncate max-w-[180px]" title={score.lastWicket}>
                  Last wicket: {score.lastWicket}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {recentBalls.length > 0 ? (
                <>
                  {recentBalls.map((b, i) => (
                    <span
                      key={`${score.inning}-${Math.floor(score.overs)}-${i}-${b}`}
                      className="gc-over-chip inline-flex"
                      style={{ animationDelay: `${Math.min(i, 5) * 45}ms` }}
                    >
                      <BallChip
                        code={b}
                        size="sm"
                        pop={i === recentBalls.length - 1}
                      />
                    </span>
                  ))}
                  {!matchEnded &&
                    Array.from({ length: remainingSlots }).map((_, i) => (
                      <span
                        key={`slot-${i}`}
                        aria-hidden="true"
                        className={`w-7 h-7 rounded-full border border-dashed border-[var(--gc-border-strong)] ${
                          i === 0 ? 'gc-over-slot-next' : ''
                        }`}
                      />
                    ))}
                </>
              ) : (
                <span className="text-[13px] text-[var(--gc-text-3)]">Waiting for first ball</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

/* ── Unboxed Crease Batting & Bowling Deck ── */
const CreaseDeck = memo(function CreaseDeck({
  score,
  sideBySide = false,
}: {
  score: MatchScore;
  sideBySide?: boolean;
}) {
  const batters = useMemo(
    () =>
      [
        {
          name: score.batter1Name,
          runs: score.batter1Runs,
          balls: score.batter1Balls,
          fours: score.batter1Fours,
          sixes: score.batter1Sixes,
          strike: true,
        },
        {
          name: score.batter2Name,
          runs: score.batter2Runs,
          balls: score.batter2Balls,
          fours: score.batter2Fours,
          sixes: score.batter2Sixes,
          strike: false,
        },
      ].filter((b) => b.name && b.name.trim() !== ''),
    [
      score.batter1Name,
      score.batter1Runs,
      score.batter1Balls,
      score.batter1Fours,
      score.batter1Sixes,
      score.batter2Name,
      score.batter2Runs,
      score.batter2Balls,
      score.batter2Fours,
      score.batter2Sixes,
    ]
  );

  const economy = score.bowlerOvers > 0 ? score.bowlerRuns / score.bowlerOvers : 0;

  return (
    <div
      className={
        sideBySide
          ? 'grid gap-6 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] md:items-start'
          : 'flex flex-col gap-6'
      }
    >
      {/* Batters at the crease */}
      <section className="min-w-0">
        <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--gc-border)]">
          <h3 className="text-[14px] font-semibold text-[var(--gc-text)]">At the crease</h3>
          {score.partnership > 0 && (
            <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
              Partnership {score.partnership} ({score.partnershipBalls})
            </span>
          )}
        </div>

        {batters.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11.5px] font-medium text-[var(--gc-text-3)] border-b border-[var(--gc-border)]">
                  <th className="py-2 pr-3 font-medium">Batter</th>
                  <th className="py-2 px-2 text-right font-medium">R</th>
                  <th className="py-2 px-2 text-right font-medium">B</th>
                  <th className="py-2 px-2 text-right font-medium">4s</th>
                  <th className="py-2 px-2 text-right font-medium">6s</th>
                  <th className="py-2 pl-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gc-border)]">
                {batters.map((b, i) => (
                  <tr key={`${b.name}-${i}`} className="text-[13.5px]">
                    <td className="py-2.5 pr-3 font-semibold text-[var(--gc-text)]">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <span className="truncate max-w-[140px] sm:max-w-[200px]">{b.name}</span>
                        {b.strike && (
                          <span className="text-[var(--gc-ochre-ink)] font-bold" aria-label="On strike">
                            *
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-[var(--gc-text)] tabular-nums">
                      {b.runs}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[var(--gc-text-2)] tabular-nums">
                      {b.balls}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[var(--gc-text-3)] tabular-nums">
                      {b.fours}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[var(--gc-text-3)] tabular-nums">
                      {b.sixes}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-[var(--gc-text-2)] tabular-nums">
                      {calcStrikeRate(b.runs, b.balls)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13.5px] text-[var(--gc-text-3)] py-3">No batters at the crease yet.</p>
        )}
      </section>

      {/* Current bowler */}
      <section className="min-w-0">
        <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--gc-border)]">
          <h3 className="text-[14px] font-semibold text-[var(--gc-text)]">Current bowler</h3>
          {score.bowlerName && (
            <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
              Econ {economy.toFixed(2)}
            </span>
          )}
        </div>

        {score.bowlerName ? (
          <div className="pt-3 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[15px] font-semibold text-[var(--gc-text)] truncate">
                {score.bowlerName}
              </span>
              <span
                className="text-[24px] font-bold text-[var(--gc-text)] tabular-nums leading-none shrink-0"
                style={{ fontFamily: DISPLAY_FONT }}
              >
                {score.bowlerWickets}/{score.bowlerRuns}
              </span>
            </div>
            <div className="flex items-center gap-4 text-[13px] text-[var(--gc-text-3)] tabular-nums">
              <span>
                Overs <strong className="text-[var(--gc-text)] font-semibold">{score.bowlerOvers}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Runs <strong className="text-[var(--gc-text)] font-semibold">{score.bowlerRuns}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Wickets{' '}
                <strong className="text-[var(--gc-live-ink)] font-semibold">{score.bowlerWickets}</strong>
              </span>
            </div>
          </div>
        ) : (
          <p className="text-[13.5px] text-[var(--gc-text-3)] py-3">Waiting for bowler figures.</p>
        )}
      </section>
    </div>
  );
});

export default function WatchVideoSection(props: Props) {
  const {
    matchId,
    matchTitle,
    matchVenue,
    streams,
    loading,
    streamingEnabled,
    streamReloadKey,
    adBreak,
    adList,
    overlayAds = [],
    viewerCount,
    score,
    matchEnded,
    teamA,
    teamB,
    activeTab,
    onTabChange,
    chatMessages,
    chatConnected,
    onChatSend,
    syncToVideo,
    onToggleSyncToVideo,
    feedOffline = false,
    pausedFrozenSec = null,
    onStreamOffline,
    onStreamOnline,
    onRetryStream,
    replayUnlock = null,
    replayYtVideoId = null,
    replayVideoUrl = null,
    h2h = null,
  } = props;

  const router = useRouter();
  const authToken = useAuthStore((s) => s.token);
  const [reminded, setReminded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [posterBusy, setPosterBusy] = useState(false);
  const [showAlertPrompt, setShowAlertPrompt] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);

  useEffect(() => {
    if (matchEnded || typeof window === 'undefined' || !('Notification' in window)) {
      setShowAlertPrompt(false);
      return;
    }
    if (Notification.permission !== 'default') {
      setShowAlertPrompt(false);
      return;
    }
    try {
      if (localStorage.getItem('gc_alerts_prompt_dismissed') === '1') {
        setShowAlertPrompt(false);
        return;
      }
    } catch {}
    setShowAlertPrompt(true);
  }, [matchEnded]);

  const dismissAlertPrompt = useCallback(() => {
    setShowAlertPrompt(false);
    try {
      localStorage.setItem('gc_alerts_prompt_dismissed', '1');
    } catch {}
  }, []);

  const enableMatchAlerts = useCallback(async () => {
    if (alertBusy) return;
    setAlertBusy(true);
    try {
      const res = await registerDevicePush(authToken || undefined, matchId);
      if (res.ok) {
        setShowAlertPrompt(false);
        quickNote('Wicket & 6 alerts ON!');
      } else {
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'default') {
          setShowAlertPrompt(false);
        }
        quickNote(res.reason || 'Could not enable alerts');
      }
    } catch {
      quickNote('Could not enable alerts');
    } finally {
      setAlertBusy(false);
    }
  }, [alertBusy, authToken, matchId]);

  const hasStreams = streams.length > 0;
  const streamOff = !loading && (!streamingEnabled || !hasStreams || feedOffline);
  const showReport = matchEnded && !!score;

  // Memoize overlay so chat updates never re-render VideoPlayer
  const scoreOverlayNode = useMemo(
    () => (
      <ScoreOverlay
        matchId={matchId}
        teamA={teamA}
        teamB={teamB}
        score={score}
        syncToVideo={syncToVideo}
      />
    ),
    [matchId, teamA, teamB, score, syncToVideo]
  );

  const buildShareUrl = useCallback(() => {
    if (typeof window === 'undefined') return '';
    const u = new URL(`/match/${matchId}/watch`, window.location.origin);
    u.searchParams.set('src', 'wa');
    return u.toString();
  }, [matchId]);

  const buildWhatsAppText = useCallback(() => {
    const shareUrl = buildShareUrl();
    return buildWhatsAppMatchText({
      matchTitle,
      matchVenue,
      score,
      teamA,
      teamB,
      watchUrl: shareUrl,
      matchEnded,
    });
  }, [buildShareUrl, matchTitle, matchVenue, score, teamA, teamB, matchEnded]);

  const shareMatch = useCallback(async () => {
    const url = buildShareUrl();
    const text = buildWhatsAppText();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: matchTitle, text, url });
        return;
      } catch {
        // Dismissed — fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      quickNote('Match link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }, [buildShareUrl, buildWhatsAppText, matchTitle]);

  const shareWhatsApp = useCallback(async () => {
    const text = buildWhatsAppText();
    try {
      await navigator.clipboard.writeText(text);
      quickNote('WhatsApp match card copied');
    } catch {}
    if (typeof window !== 'undefined') {
      const waHref = `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.location.href = waHref;
    }
  }, [buildWhatsAppText]);

  const sharePoster = useCallback(async () => {
    if (!score || posterBusy) return;
    setPosterBusy(true);
    try {
      const blob = await renderMatchPosterBlob({
        matchTitle,
        matchVenue,
        score,
        teamA,
        teamB,
        matchEnded,
      });
      try {
        await navigator.clipboard.writeText(buildWhatsAppText());
      } catch {}
      const slug = matchTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'match';
      const res = await savePngImage(blob, `gullycast-${slug}.png`, matchTitle);
      if (res === 'shared') quickNote('Poster ready to share!');
      else if (res === 'downloaded') quickNote('Poster saved + caption copied');
    } catch {
      quickNote('Could not generate poster');
    } finally {
      setPosterBusy(false);
    }
  }, [score, posterBusy, matchTitle, matchVenue, teamA, teamB, matchEnded, buildWhatsAppText]);

  const handleToggleSync = useCallback(() => {
    if (!onToggleSyncToVideo) return;
    onToggleSyncToVideo();
    quickNote(syncToVideo ? 'Real-Time ON — fastest score' : 'Video-Sync ON — no spoilers');
  }, [onToggleSyncToVideo, syncToVideo]);

  return (
    <div className="flex flex-col w-full min-w-0">
      {/* ── Single-Row Broadcast Top Bar (compact, 56–60px) with melting-ice overhang ── */}
      <header className="gc-watch-hide-fs relative z-30 w-full bg-[var(--gc-bg)] border-b border-[var(--gc-border)] gc-frost-rim">
        <SnowCap variant="strip" icicles drips />
        <div className="mx-auto w-full max-w-[1200px] px-3 sm:px-6 h-[56px] sm:h-[60px] flex items-center justify-between gap-3">
          {/* Left: Back + Matchup title + unboxed live metadata */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => router.push('/matches')}
              aria-label="Back to matches"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-w-0 sm:px-2.5 rounded-[10px] text-[13px] font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Icon name="arrowL" size={16} />
              <span className="hidden sm:inline">Matches</span>
            </button>

            <div className="min-w-0 flex-1">
              <h1
                className="text-[var(--gc-text)] font-bold truncate leading-tight"
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontSize: 'clamp(19px, 2.2vw, 24px)',
                  letterSpacing: '0.01em',
                }}
              >
                {teamA} <span className="text-[var(--gc-text-3)] font-medium">vs</span> {teamB}
              </h1>
              <div className="flex items-center gap-2 mt-0.5 text-[11.5px] sm:text-[12px] text-[var(--gc-text-3)] min-w-0">
                {!matchEnded ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--gc-live-ink)] shrink-0">
                    <i className="gc-live-dot" aria-hidden="true" />
                    Live
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--gc-green-ink)] shrink-0">
                    <CompletionCheckmark size={15} label="Match final" />
                    Final
                  </span>
                )}
                {!(streamingEnabled && hasStreams && !feedOffline) && viewerCount !== null && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums text-[var(--gc-text-2)] shrink-0">
                      <Icon name="eye" size={12} className="opacity-80 shrink-0" />
                      <span>{viewerCount.toLocaleString()} watching</span>
                    </span>
                  </>
                )}
                {matchVenue && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline shrink-0">·</span>
                    <span className="hidden sm:inline truncate">{matchVenue}</span>
                  </>
                )}
                {h2h && h2h.total > 0 && (
                  <>
                    <span aria-hidden="true" className="hidden md:inline shrink-0">·</span>
                    <span
                      className="hidden md:inline font-semibold text-[var(--gc-ochre-ink)] tabular-nums shrink-0 whitespace-nowrap"
                      title={`Head-to-head across ${h2h.total} completed match${h2h.total === 1 ? '' : 'es'}`}
                    >
                      Badla H2H {h2h.teamAWins}–{h2h.teamBWins}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right: Focused single-line actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => router.push(`/match/${matchId}/highlights`)}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-[10px] text-[13px] font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Icon name="play" size={14} />
              Highlights
            </button>
            <button
              type="button"
              onClick={() => setReminded((v) => !v)}
              aria-pressed={reminded}
              aria-label={reminded ? 'Reminder set' : 'Remind me'}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0 sm:px-3.5 rounded-[10px] border text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                reminded
                  ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                  : 'border-[var(--gc-border)] bg-transparent hover:bg-[var(--gc-raised)] text-[var(--gc-text)]'
              }`}
            >
              <Icon name={reminded ? 'check' : 'clock'} size={15} />
              <span className="hidden sm:inline">{reminded ? 'Saved' : 'Remind'}</span>
            </button>
            <button
              type="button"
              onClick={shareWhatsApp}
              aria-label="Share on WhatsApp"
              className="hidden sm:inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-[10px] border border-[var(--gc-green)]/35 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] hover:brightness-110 text-[12.5px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={shareMatch}
              aria-label={copied ? 'Link copied' : 'Share match'}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0 sm:px-4 rounded-[10px] bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Icon name={copied ? 'check' : 'share'} size={15} />
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Pure Cinema Video Stage — edge-to-edge on mobile, crisp obsidian framing on desktop ── */}
      <div className="gc-player-stage-fs relative w-full bg-[#070a12] border-b border-[var(--gc-border)] overflow-hidden">
        {/* Subtle dendritic frost framing strictly in outer desktop margins (never blocks the pitch) */}
        <div className="hidden xl:block pointer-events-none select-none absolute inset-0 z-10 opacity-60">
          <CornerFrost corner="tl" size={58} tone="light" />
          <CornerFrost corner="tr" size={58} tone="light" />
        </div>
        <div className="relative w-full max-w-[1120px] mx-auto">
          {matchEnded && replayUnlock?.locked ? (
            <StreamOffScreen
              matchTitle={matchTitle}
              matchId={matchId}
              streamingEnabled={false}
              feedOffline
              mode="ended"
              replayUnlock={replayUnlock}
            />
          ) : matchEnded && (replayYtVideoId || replayVideoUrl) ? (
            replayYtVideoId ? (
              <AuctionStreamPlayer
                videoId={replayYtVideoId}
                title={matchTitle}
                status="ended"
                replayLabel="Full Replay"
                posterFirst
                posterUrl="/splash/stadium-dusk-wide.webp"
                footerMeta={matchVenue ? `${matchTitle} · ${matchVenue}` : matchTitle}
                autoplay={false}
                className="rounded-none sm:rounded-2xl border-0 sm:border sm:border-white/10"
              />
            ) : (
              <VideoPlayer
                streams={[{ key: 'replay', label: 'Full Replay', hls_url: replayVideoUrl!, isPrimary: true }]}
                reloadKey={streamReloadKey}
                matchId={matchId}
                scoreOverlay={null}
                viewerCount={viewerCount}
              />
            )
          ) : streamingEnabled && hasStreams && !feedOffline ? (
            <div className="relative w-full">
              <VideoPlayer
                streams={streams}
                reloadKey={streamReloadKey}
                matchId={matchId}
                scoreOverlay={scoreOverlayNode}
                viewerCount={viewerCount}
                onStreamOffline={onStreamOffline}
                onStreamOnline={onStreamOnline}
              />
              {!adBreak && (
                <DrsOverlay matchId={matchId} hasRightRail />
              )}
              {adBreak && (adList.length > 0 || overlayAds.length > 0) && (
                <div className="absolute inset-0 z-30">
                  <AdBanner ads={adList.length > 0 ? adList : overlayAds} />
                </div>
              )}
            </div>
          ) : streamOff ? (
            <StreamOffScreen
              matchTitle={matchTitle}
              matchId={matchId}
              streamingEnabled={streamingEnabled}
              feedOffline={feedOffline}
              pausedSec={pausedFrozenSec}
              mode={matchEnded ? 'ended' : (feedOffline || !streamingEnabled) ? 'paused' : 'intro'}
              replayUnlock={matchEnded ? replayUnlock : null}
              onRetry={onRetryStream}
            />
          ) : (
            <StreamOffScreen
              matchTitle={matchTitle}
              matchId={matchId}
              streamingEnabled={streamingEnabled}
              feedOffline={false}
              mode="intro"
              onRetry={onRetryStream}
            />
          )}
        </div>
      </div>

      {/* ── Flush Broadcast Scoreboard Band ── */}
      {score && !adBreak && (
        <BroadcastScoreboard
          score={score}
          teamA={teamA}
          teamB={teamB}
          matchEnded={matchEnded}
        />
      )}

      {/* ── Editorial Underline Tab Bar ── */}
      <div className="gc-ice-rim-glow gc-low-sticky-bar sticky top-0 z-20 bg-[var(--gc-bg)]/96 backdrop-blur-md border-b border-[var(--gc-border)]">
        <div className="mx-auto w-full max-w-[1200px] px-2 sm:px-6 flex items-center justify-between gap-2">
          <nav
            aria-label="Match sections"
            className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1"
          >
            {TABS.map((t) => {
              const on = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => onTabChange(t.key)}
                  aria-current={on ? 'page' : undefined}
                  className={`relative shrink-0 inline-flex items-center gap-1.5 sm:gap-2 min-h-[46px] px-2.5 sm:px-4 text-[13px] sm:text-[13.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    t.key === 'chat' ? 'lg:hidden ' : ''
                  }${
                    on
                      ? 'text-[var(--gc-text)]'
                      : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
                  }`}
                >
                  <Icon name={t.icon} size={15} />
                  <span>{t.label}</span>
                  {t.key === 'chat' && chatMessages.length > 0 && (
                    <span className="text-[11.5px] font-medium text-[var(--gc-text-3)] tabular-nums">
                      {chatMessages.length}
                    </span>
                  )}
                  {on && (
                    <span
                      className="absolute left-2.5 right-2.5 sm:left-3 sm:right-3 bottom-0 h-[2px]"
                      style={{ background: 'var(--gc-brand)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {onToggleSyncToVideo && hasStreams && !matchEnded && (
            <button
              type="button"
              onClick={handleToggleSync}
              aria-pressed={syncToVideo}
              title={syncToVideo ? 'Score follows video (no spoiler). Tap for fastest Real-Time.' : 'Fastest Real-Time score. Tap to sync score with video.'}
              className={`ml-auto shrink-0 inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-full border text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                syncToVideo
                  ? 'border-[var(--gc-green)]/60 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: syncToVideo ? 'var(--gc-green)' : 'var(--gc-ochre)' }}
                aria-hidden="true"
              />
              <span>{syncToVideo ? 'Video-Sync' : 'Real-Time'}</span>
            </button>
          )}
          {score?.tossInfo && !(onToggleSyncToVideo && hasStreams && !matchEnded) && (
            <span className="ml-auto hidden md:inline text-[12px] text-[var(--gc-text-3)] truncate max-w-[320px] pl-4 pr-1">
              {score.tossInfo}
            </span>
          )}
        </div>
      </div>

      {/* ── Main Content Workspace (Whitespace & hairlines — subtle ambient winter drift) ── */}
      <main className="relative mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-6 sm:py-7 flex-1 min-w-0">
        <SnowFlurries variant="watch" className="z-0 opacity-75" />
        <div className="relative z-[1]">
        {activeTab === 'score' && (
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
            {/* Ball-by-ball feed */}
            <section className="min-w-0">
              {showAlertPrompt && (
                <div className="mb-4 px-3.5 py-2.5 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="grid place-items-center w-8 h-8 rounded-lg bg-[var(--gc-brand-tint)] text-[var(--gc-ochre-ink)] shrink-0">
                      <Icon name="bell" size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[var(--gc-text)] leading-tight truncate">
                        Wicket &amp; 6 alerts on karo?
                      </p>
                      <p className="text-[11.5px] text-[var(--gc-text-3)] leading-tight truncate">
                        Instant ping for every big shot and wicket
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={alertBusy}
                      onClick={enableMatchAlerts}
                      className="min-h-[34px] px-3 rounded-lg bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[12px] font-bold transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {alertBusy ? 'Enabling…' : 'On karo'}
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss alerts prompt"
                      onClick={dismissAlertPrompt}
                      className="grid place-items-center w-[30px] h-[30px] rounded-lg text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors cursor-pointer"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 pb-2.5 mb-1 border-b border-[var(--gc-border)]">
                <h2 className="text-[15px] font-semibold text-[var(--gc-text)]">Ball by ball</h2>
                {score && (
                  <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
                    Over {score.overs} · CRR {score.crr.toFixed(2)}
                  </span>
                )}
              </div>
              <ScoreHistory matchId={matchId} syncToVideo={syncToVideo} score={score} />
            </section>

            {/* Crease & Highlights rail */}
            <aside className="flex flex-col gap-7 xl:sticky xl:top-[64px]">
              {score && <CreaseDeck score={score} />}

              <section className="pt-5 border-t border-[var(--gc-border)] flex flex-col gap-3">
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--gc-text)]">Highlights</h3>
                  <p className="text-[13px] text-[var(--gc-text-3)] mt-1 leading-relaxed">
                    Sixes, boundaries, and wickets clipped straight from the live stream.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(`/match/${matchId}/highlights`)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[10px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[13.5px] font-semibold text-[var(--gc-text)] transition-colors whitespace-nowrap flex-1 sm:flex-none cursor-pointer"
                  >
                    <Icon name="play" size={14} />
                    Watch highlights
                  </button>
                  {score && (score.runs > 0 || score.wickets > 0 || matchEnded) && (
                    <button
                      type="button"
                      disabled={posterBusy}
                      onClick={sharePoster}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[10px] border border-[var(--gc-green)]/45 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] hover:brightness-110 text-[13.5px] font-semibold transition-all whitespace-nowrap flex-1 sm:flex-none disabled:opacity-50 cursor-pointer"
                    >
                      <Icon name="share" size={14} />
                      {posterBusy ? 'Creating…' : matchEnded ? 'Result Poster' : 'Score Poster'}
                    </button>
                  )}
                </div>
              </section>

              <section className="pt-5 border-t border-[var(--gc-border)] flex flex-col gap-3">
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--gc-text)]">Playing in this match?</h3>
                  <p className="text-[13px] text-[var(--gc-text-3)] mt-1 leading-relaxed">
                    Claim your player handle for verified stats, weekly city rankings &amp; shareable career cards.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => router.push('/leaderboard')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-[10px] bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Icon name="trophy" size={14} />
                    City Leaderboard
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push('/profile')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-[10px] border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Claim Career Card
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="flex flex-col gap-8">
            {score && <CreaseDeck score={score} sideBySide />}
            <section className="min-w-0">
              <div className="flex items-baseline justify-between gap-3 pb-2.5 mb-1 border-b border-[var(--gc-border)]">
                <h2 className="text-[15px] font-semibold text-[var(--gc-text)]">
                  Over by over timeline
                </h2>
                {score && (
                  <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
                    {score.runs}/{score.wickets} ({score.overs} ov)
                  </span>
                )}
              </div>
              <ScoreHistory matchId={matchId} syncToVideo={syncToVideo} score={score} />
            </section>
            {showReport && score && (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            )}
          </div>
        )}

        {activeTab === 'chat' && (
          <div className="lg:hidden flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-[var(--gc-text)]">Match chat</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--gc-text-3)]">
                <i
                  className={`w-[7px] h-[7px] rounded-full ${
                    chatConnected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'
                  }`}
                />
                {chatConnected ? 'Connected' : 'Connecting'}
              </span>
            </div>
            <div
              className="rounded-[12px] border border-[var(--gc-border)] overflow-hidden"
              style={{ height: 'min(68dvh, 520px)' }}
            >
              <LiveChat
                messages={chatMessages}
                connected={chatConnected}
                onSend={onChatSend}
                showHeader={false}
                breakLabel={
                  adBreak
                    ? 'Ad Break'
                    : matchEnded
                      ? 'Match Final'
                      : score?.isInningOver
                        ? 'Innings Break'
                        : null
                }
                teamA={teamA}
                teamB={teamB}
                matchId={matchId}
                showPredict={!matchEnded && !adBreak && !score?.isInningOver}
              />
            </div>
          </div>
        )}

        {activeTab === 'report' && (
          <div className="flex flex-col gap-5">
            {showReport && score ? (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            ) : (
              <section className="py-16 text-center flex flex-col items-center gap-3 border-t border-[var(--gc-border)]">
                <span className="w-12 h-12 rounded-full grid place-items-center bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-ochre-ink)]">
                  <Icon name="trophy" size={22} />
                </span>
                <h2
                  className="text-[24px] font-bold text-[var(--gc-text)] leading-tight"
                  style={{ fontFamily: DISPLAY_FONT }}
                >
                  Match report unlocks after the final ball
                </h2>
                <p className="text-[14px] text-[var(--gc-text-2)] max-w-[44ch] leading-relaxed">
                  Complete scorecard, batter and bowler figures, summary, and Excel download will
                  appear here once the match ends.
                </p>
              </section>
            )}
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
