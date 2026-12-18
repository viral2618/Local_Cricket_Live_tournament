'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import VideoPlayer, { type Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreHistory from '@/components/ScoreHistory';
import MatchReport from '@/components/MatchReport';
import MatchScorecard, { LiveFanPulse } from '@/components/MatchScorecard';
import LiveChat from '@/components/LiveChat';
import AdBanner from '@/components/AdBanner';
import StreamOffScreen from '@/components/StreamOffScreen';
import { Icon, type IconName } from '@/components/Icon';
import { quickNote } from '@/components/Feedback';
import { BallChip } from '@/components/Ui';
import type { MatchScore } from '@/hooks/useLiveScore';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { WatchTab } from '@/app/match/[id]/watch/page';
import WinterStadiumEffect from '@/components/WinterStadiumEffect';
import {
  computeBallsRemaining,
  getLegalBalls,
  getMaxWickets,
  type CommentaryLang,
} from '@/lib/scoring';

interface AdItem { id: string; image_url: string; link_url: string | null; title: string; }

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
  onToggleSyncToVideo: () => void;
  manualOffsetSec: number;
  onAdjustOffset: (delta: number) => void;
  lowDataMode: boolean;
  onToggleLowData: () => void;
  commentaryLang: CommentaryLang;
  onToggleLang: () => void;
}

const TABS: { key: WatchTab; label: string; icon: IconName }[] = [
  { key: 'score',   label: 'Live',      icon: 'activity' },
  { key: 'history', label: 'Scorecard', icon: 'scoreboard' },
  { key: 'chat',    label: 'Chat',      icon: 'users' },
  { key: 'report',  label: 'Report',    icon: 'trophy' },
];

function ScoreLine({ score }: { score: MatchScore }) {
  const legalBalls = getLegalBalls(score);
  const ballsLeft = computeBallsRemaining(score.totalOvers, legalBalls);
  const maxW = getMaxWickets(score);
  const target = score.target ?? null;
  const runsNeeded = target !== null ? Math.max(0, target - score.runs) : null;
  const chaseWon = score.inning === 2 && target !== null && score.runs >= target;
  const defendingWon = score.inning === 2 && target !== null
    && (score.wickets >= maxW || legalBalls >= score.totalOvers * 6) && score.runs < target;
  const rrrTone = score.rrr > 12 ? 'var(--gc-live-ink)'
    : score.rrr > 9 ? 'var(--gc-ochre-ink)' : 'var(--gc-green-ink)';

  const Overs = ({ text }: { text: string }) => (
    <span
      className="text-[var(--gc-text-3)] tabular-nums"
      style={{ fontSize: 'clamp(15px, 1.6vw, 18px)', fontWeight: 600, letterSpacing: 0 }}
    >
      {text}
    </span>
  );

  return (
    <div className="border-y border-[var(--gc-border)]">
      <div className="flex items-end gap-4 sm:gap-8 flex-wrap py-3.5 min-w-0">

        {score.inning === 2 && target !== null && (
          <div className="min-w-0">
            <p className="text-[12px] text-[var(--gc-text-3)] truncate max-w-[200px]">
              {score.firstInningSummary?.battingTeam || score.bowlingTeam}
            </p>
            <div className="flex items-baseline gap-2">
              <span
                className="gc-score text-[var(--gc-text-2)] tabular-nums"
                style={{ fontSize: 'clamp(32px, 4vw, 50px)', letterSpacing: '-.02em', lineHeight: 0.95 }}
              >
                {score.firstInningSummary?.runs ?? (target - 1)}
                {score.firstInningSummary?.wickets != null ? `/${score.firstInningSummary.wickets}` : ''}
              </span>
              <Overs text={`${score.firstInningSummary?.overs ?? score.totalOvers} ov`} />
            </div>
          </div>
        )}

        <div className="min-w-0">
          <p className="text-[12.5px] text-[var(--gc-text-2)] font-semibold truncate max-w-[240px] flex items-center gap-2">
            <span>{score.battingTeam || 'Batting'}</span>
            {score.freeHit && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--gc-ochre-ink)]">
                · Free Hit
              </span>
            )}
          </p>
          <div className="flex items-baseline gap-2">
            <span
              className="gc-score text-[var(--gc-text)] tabular-nums"
              style={{ fontSize: 'clamp(42px, 5.2vw, 72px)', letterSpacing: '-.03em', lineHeight: 0.95 }}
            >
              {score.runs}/{score.wickets}
            </span>
            <Overs text={`${score.overs} / ${score.totalOvers} ov`} />
          </div>
        </div>

        <div className="pb-2 min-w-0">
          {score.resultText ? (
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={18} />
              {score.resultText}
            </span>
          ) : chaseWon ? (
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={18} />
              {score.battingTeam} won by {Math.max(1, maxW - score.wickets)} wickets
            </span>
          ) : defendingWon ? (
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={18} />
              {score.bowlingTeam} won by {Math.max(0, target! - score.runs - 1)} runs
            </span>
          ) : score.inning === 2 && target !== null ? (
            <span className="text-[15px] font-semibold flex items-center gap-4 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[var(--gc-ochre-ink)]">
                <Icon name="flag" size={16} />
                Target {target}
              </span>
              <span className="text-[var(--gc-text)]">
                Need <b className="tabular-nums" style={{ color: 'var(--gc-ochre-ink)' }}>{runsNeeded}</b>
                {' '}off{' '}
                <b className="tabular-nums" style={{ color: 'var(--gc-ochre-ink)' }}>{ballsLeft}</b> balls
              </span>
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-5 pb-2 shrink-0">
          <span className="inline-flex items-baseline gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--gc-text-3)]">CRR</span>
            <span className="text-[15px] font-semibold text-[var(--gc-text)] tabular-nums">{(score.crr ?? 0).toFixed(2)}</span>
          </span>
          {score.rrr > 0 && score.inning === 2 && !chaseWon && !defendingWon && (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--gc-text-3)]">RRR</span>
              <span className="text-[15px] font-semibold tabular-nums" style={{ color: rrrTone }}>
                {score.rrr.toFixed(2)}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gc-card p-5">
      <h3 className="text-[13px] font-semibold text-[var(--gc-text-3)]">{label}</h3>
      {children}
    </div>
  );
}

export default function WatchVideoSection(props: Props) {
  const {
    matchId, matchTitle, matchVenue, streams, hasRealStream, loading, streamingEnabled,
    streamReloadKey, adBreak, adList, viewerCount, score, matchEnded, teamA, teamB,
    activeTab, onTabChange, chatMessages, chatConnected, onChatSend,
    syncToVideo, onToggleSyncToVideo, manualOffsetSec, onAdjustOffset,
    lowDataMode, onToggleLowData, commentaryLang, onToggleLang,
  } = props;

  const router = useRouter();
  const [reminded, setReminded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [watchUrl, setWatchUrl] = useState('');
  const [winterMode, setWinterMode] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setWatchUrl(window.location.href);
    setReminded(localStorage.getItem(`gc_remind_${matchId}`) === '1');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2;
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    setWinterMode(!reduced && !lowCores && !saveData && !lowDataMode);
  }, [matchId, lowDataMode]);

  const previewCommentaryVoice = () => {
    if (typeof window === 'undefined') return;
    const existing = document.getElementById('gc-voice-preview') as HTMLAudioElement | null;
    if (existing && !existing.paused) {
      existing.pause();
      setPreviewPlaying(false);
      return;
    }
    const apiBase = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
    const voice = commentaryLang === 'hi' ? 'hi-IN-MadhurNeural' : 'en-IN-PrabhatNeural';
    const mood = score?.lastBallEvent?.highlight === '6'
      ? 'six'
      : score?.lastBallEvent?.highlight === 'W'
        ? 'wicket'
        : score?.lastBallEvent?.highlight === '4'
          ? 'four'
          : 'six';
    const audio = existing || Object.assign(new Audio(), { id: 'gc-voice-preview' });
    if (!existing) {
      audio.style.display = 'none';
      audio.onended = () => setPreviewPlaying(false);
      audio.onpause = () => setPreviewPlaying(false);
      audio.onerror = () => setPreviewPlaying(false);
      document.body.appendChild(audio);
    }
    audio.src = `${apiBase}/api/commentary/sample.mp3?voice=${encodeURIComponent(voice)}&lang=${commentaryLang}&mood=${mood}&t=${Date.now()}`;
    setPreviewPlaying(true);
    audio.play().catch(() => {
      setPreviewPlaying(false);
      quickNote('Tap audio control to preview commentary voice');
    });
  };

  const toggleRemind = () => {
    setReminded((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        if (next) localStorage.setItem(`gc_remind_${matchId}`, '1');
        else localStorage.removeItem(`gc_remind_${matchId}`);
      }
      quickNote(next ? 'Match alerts & 15-min reminder saved' : 'Reminder removed');
      return next;
    });
  };

  const hasStreams = streams.length > 0;
  const streamOff = !loading && (!streamingEnabled || !hasStreams);
  const showReport = matchEnded && !!score;

  const whatsappText = [
    `🏏 LIVE: ${matchTitle}`,
    score ? `${score.battingTeam}: ${score.runs}/${score.wickets} (${score.overs} ov)` : null,
    matchVenue ? `📍 ${matchVenue}` : null,
    watchUrl ? `Watch live: ${watchUrl}` : null,
  ].filter(Boolean).join('\n');

  const shareMatch = async () => {
    const url = watchUrl || (typeof window !== 'undefined' ? window.location.href : '');
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ title: matchTitle, text: whatsappText, url }); return; } catch {}
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      quickNote('Match link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const bowlerBalls = score
    ? Math.floor(score.bowlerOvers) * 6 + Math.round((score.bowlerOvers % 1) * 10)
    : 0;
  const economy = score && bowlerBalls > 0 ? (score.bowlerRuns * 6) / bowlerBalls : 0;

  const batters = score
    ? [1, 2].map((n) => ({
        name: n === 1 ? score.batter1Name : score.batter2Name,
        runs: n === 1 ? score.batter1Runs : score.batter2Runs,
        balls: n === 1 ? score.batter1Balls : score.batter2Balls,
        fours: n === 1 ? score.batter1Fours : score.batter2Fours,
        sixes: n === 1 ? score.batter1Sixes : score.batter2Sixes,
        strike: n === 1,
      })).filter((b) => b.name)
    : [];

  return (
    <div className="flex flex-col w-full min-w-0">

      {/* Match head */}
      <div className="max-w-[1080px] w-full mx-auto px-4 sm:px-6">

        <p className="pt-3 pb-2 text-[13px] text-[var(--gc-text-3)] flex items-center gap-2 min-w-0">
          <button
            onClick={() => router.push('/matches')}
            className="inline-flex items-center gap-1 h-8 px-2.5 -ml-1 rounded-[8px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors shrink-0 whitespace-nowrap"
          >
            <Icon name="arrowL" size={15} />
            Matches
          </button>
          <span aria-hidden="true">/</span>
          <span className="truncate">{matchTitle}</span>
        </p>

        <div className="flex items-end justify-between gap-4 pb-3.5 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 min-h-[22px] text-[13px] text-[var(--gc-text-3)]">
              {!matchEnded ? (
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--gc-live-ink)]">
                  <i className="gc-live-dot" aria-hidden="true" />
                  Live{score ? ` · over ${score.overs}` : ''}
                </span>
              ) : (
                <span className="font-semibold text-[var(--gc-green-ink)]">Completed</span>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-[var(--gc-text-2)] tabular-nums">
                <Icon name="eye" size={13} />
                {(viewerCount ?? 0).toLocaleString()} watching
              </span>
            </div>
            <h1
              className="mt-1.5 truncate"
              style={{
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 700, letterSpacing: '-.01em',
                fontSize: 'clamp(26px, 4vw, 40px)', lineHeight: 1.08,
              }}
            >
              {teamA} <span className="font-semibold" style={{ color: 'var(--gc-text-3)' }}>vs</span> {teamB}
            </h1>
            {(matchVenue || score?.tossInfo) && (
              <p className="text-[13px] text-[var(--gc-text-3)] mt-1 truncate">
                {[matchVenue, score?.tossInfo].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              onClick={toggleRemind}
              aria-pressed={reminded}
              className="gc-btn gc-btn--secondary whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
            >
              <Icon name={reminded ? 'check' : 'bell'} size={14} />
              {reminded ? 'Following' : 'Follow'}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
              target="_blank"
              rel="noreferrer"
              className="gc-btn gc-btn--secondary whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
            >
              <Icon name="share" size={14} />
              WhatsApp
            </a>
            <button
              onClick={() => setShowQr(true)}
              className="gc-btn gc-btn--secondary whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
              title="Show ground QR code"
            >
              QR
            </button>
            <button onClick={shareMatch} className="gc-btn gc-btn--primary whitespace-nowrap min-h-[44px] sm:min-h-[38px]">
              <Icon name="share" size={14} />
              {copied ? 'Copied' : 'Share'}
            </button>
          </div>
        </div>

        {score && !adBreak && <ScoreLine score={score} />}
      </div>

      {/* Stream stage + compact real-time / low-data / offset control strip */}
      <div className="relative w-full bg-black border-b border-[var(--gc-border)]">
        <WinterStadiumEffect active={winterMode} />
        <div className="w-full max-w-[900px] mx-auto relative z-20">
          {lowDataMode ? (
            <div className="w-full py-8 px-5 bg-[var(--gc-surface)] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <p className="text-[13px] font-semibold text-[var(--gc-text)]">Low-Data Scoreboard Mode Active</p>
                <p className="text-[12px] text-[var(--gc-text-3)] mt-0.5">
                  Video is paused to save mobile data. Instant ball-by-ball score, commentary & chat remain live.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleLowData}
                className="gc-btn gc-btn--secondary whitespace-nowrap shrink-0"
                style={{ minHeight: 36 }}
              >
                Resume Video
              </button>
            </div>
          ) : streamingEnabled && hasStreams ? (
            <>
              <VideoPlayer
                streams={streams}
                reloadKey={streamReloadKey}
                matchId={matchId}
                scoreOverlay={<ScoreOverlay matchId={matchId} teamA={teamA} teamB={teamB} score={score} />}
              />
              {adBreak && adList.length > 0 && <AdBanner ads={adList} />}
            </>
          ) : streamOff ? (
            <StreamOffScreen matchTitle={matchTitle} matchId={matchId} />
          ) : (
            <div className="w-full aspect-video bg-[var(--gc-sunken)] grid place-items-center">
              <div className="flex flex-col items-center gap-3">
                <div className="gc-skel" style={{ width: 120, height: 8, borderRadius: 4 }} />
                <p className="text-[13px] text-[var(--gc-text-3)]">Loading the stream</p>
              </div>
            </div>
          )}
        </div>

        {/* Crisp broadcast utility strip */}
        <div className="w-full bg-[var(--gc-surface)] border-t border-[var(--gc-border)] relative z-20">
          <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3 flex-wrap text-[12px]">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onToggleSyncToVideo}
                disabled={!hasRealStream}
                className={`h-7 px-2.5 rounded-[6px] border text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                  syncToVideo
                    ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                    : 'border-[var(--gc-green)] bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'
                } disabled:opacity-50`}
                title="Switch between Instant Real-Time score and YouTube video delay sync"
              >
                {syncToVideo ? 'Sync to Video' : 'Instant Live'}
              </button>

              {syncToVideo && (
                <div className="flex items-center gap-1 text-[11px] text-[var(--gc-text-2)]">
                  <span className="text-[var(--gc-text-3)] mr-0.5">Offset:</span>
                  {[-5, -1, 0, 1, 5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => onAdjustOffset(delta)}
                      className="h-6 px-1.5 rounded-[5px] border border-[var(--gc-border)] bg-[var(--gc-sunken)] hover:bg-[var(--gc-raised)] tabular-nums"
                    >
                      {delta === 0 ? `${manualOffsetSec > 0 ? '+' : ''}${manualOffsetSec}s` : `${delta > 0 ? '+' : ''}${delta}s`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setWinterMode(!winterMode)}
                className={`min-h-[38px] px-3 rounded-[6px] border text-[11.5px] font-semibold whitespace-nowrap transition-colors ${
                  winterMode
                    ? 'border-cyan-400 bg-cyan-950/40 text-cyan-200'
                    : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)]'
                }`}
              >
                Winter: {winterMode ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={onToggleLang}
                className="min-h-[38px] px-3 rounded-[6px] border border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-[11.5px] font-semibold whitespace-nowrap"
              >
                {commentaryLang === 'en' ? 'EN · Switch Hinglish' : 'Hinglish · Switch EN'}
              </button>
              <button
                type="button"
                onClick={previewCommentaryVoice}
                aria-pressed={previewPlaying}
                className={`min-h-[38px] px-3 rounded-[6px] border text-[11.5px] font-semibold whitespace-nowrap transition-colors ${
                  previewPlaying
                    ? 'border-[var(--gc-brand)] bg-[var(--gc-brand)] text-[var(--gc-bg)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
                title="Audition expressive AI commentary voice"
              >
                {previewPlaying ? 'Stop Voice' : (commentaryLang === 'hi' ? 'Hear Hindi Voice' : 'Hear Voice')}
              </button>
              <button
                type="button"
                onClick={onToggleLowData}
                className={`min-h-[38px] px-3 rounded-[6px] border text-[11.5px] font-semibold whitespace-nowrap transition-colors ${
                  lowDataMode
                    ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                {lowDataMode ? 'Low-Data: On' : 'Low-Data'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Tab strip */}
      <div className="max-w-[1080px] w-full mx-auto sm:px-6">
        <nav
          aria-label="Match sections"
          className="sticky top-0 z-20 px-4 sm:px-0 flex gap-1 border-b border-[var(--gc-border)] bg-[var(--gc-bg)] overflow-x-auto no-scrollbar"
        >
          {TABS.map((t) => {
            const on = activeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => onTabChange(t.key)}
                aria-current={on ? 'page' : undefined}
                className={`relative shrink-0 inline-flex items-center gap-2 min-h-[46px] px-3 sm:px-4 transition-colors whitespace-nowrap ${
                  t.key === 'chat' ? 'lg:hidden ' : ''
                }${
                  on ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
                }`}
                style={{
                  fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                  fontWeight: 600, fontSize: 14, letterSpacing: '.06em', textTransform: 'uppercase',
                }}
              >
                <Icon name={t.icon} size={16} />
                {t.label}
                {t.key === 'chat' && chatMessages.length > 0 && (
                  <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">
                    ({chatMessages.length})
                  </span>
                )}
                {on && (
                  <span className="absolute left-2 right-2 bottom-0 h-[2px] rounded-t-[2px]" style={{ background: 'var(--gc-brand)' }} />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab body */}
      <div className="max-w-[1080px] w-full mx-auto px-4 sm:px-6 py-6 flex-1 min-w-0">

        {activeTab === 'score' && (
          <div className="flex flex-col gap-4">
            <div className="gc-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
              <div className="flex-1 min-w-0">
                <p className="gc-h3 text-[var(--gc-text)]">Highlights & clips</p>
                <p className="text-[13px] text-[var(--gc-text-3)] mt-0.5">4s, 6s, and wickets synced straight from the live stream.</p>
              </div>
              <button onClick={() => router.push(`/match/${matchId}/highlights`)} className="gc-btn gc-btn--secondary shrink-0 whitespace-nowrap" style={{ minHeight: 40 }}>
                <Icon name="play" size={15} /> View highlights
              </button>
            </div>
            <div className="xl:grid xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:gap-8">
              <section className="min-w-0">
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <h2 className="gc-chalk gc-h3">Ball by ball</h2>
                  {score && (
                    <span className="text-[12.5px] text-[var(--gc-text-2)] tabular-nums">
                      Partnership {score.partnership} ({score.partnershipBalls})
                    </span>
                  )}
                </div>
                <ScoreHistory matchId={matchId} score={score} lang={commentaryLang} />
              </section>
              <aside className="mt-8 xl:mt-9 xl:sticky xl:top-[58px] self-start grid gap-4">
                <Box label="At the crease">
                  {batters.length ? (
                    <div>
                      {batters.map((b, i) => (
                        <div key={b.name ?? i} className={`flex items-baseline justify-between gap-3 py-2 ${i < batters.length - 1 ? 'border-b border-[var(--gc-border)]' : ''}`}>
                          <span className="text-[13.5px] font-semibold text-[var(--gc-text)] truncate">
                            {b.name}
                            {b.strike && <i className="ml-1.5 inline-block w-[6px] h-[6px] rounded-full align-middle" style={{ background: 'var(--gc-ochre)' }} title="On strike" />}
                          </span>
                          <span className="text-[13.5px] tabular-nums shrink-0">
                            <b className="text-[var(--gc-text)]">{b.runs}</b>
                            <span className="text-[var(--gc-text-3)]"> ({b.balls}b, {b.fours}×4, {b.sixes}×6)</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-[13px] text-[var(--gc-text-3)] pt-2">Waiting for batters to take guard.</p>}
                </Box>
                {score?.bowlerName && (
                  <Box label="Bowling">
                    <div className="flex items-baseline justify-between gap-3 py-2">
                      <span className="text-[13.5px] font-semibold text-[var(--gc-text)] truncate">{score.bowlerName}</span>
                      <span className="text-[13.5px] tabular-nums shrink-0">
                        <b className="text-[var(--gc-text)]">{score.bowlerOvers}-{score.bowlerRuns}-{score.bowlerWickets}</b>
                        <span className="text-[var(--gc-text-3)]"> · econ {economy.toFixed(2)}</span>
                      </span>
                    </div>
                  </Box>
                )}
                <Box label="Recent balls">
                  {score && score.lastBalls.length > 0 ? (
                    <div className="flex items-center gap-1.5 flex-wrap pt-2.5">
                      {score.lastBalls.slice(-8).map((b, i) => <BallChip key={i} code={b} size="sm" />)}
                    </div>
                  ) : <p className="text-[13px] text-[var(--gc-text-3)] pt-2">No balls bowled yet.</p>}
                  {score?.lastWicket && (
                    <p className="text-[12px] text-[var(--gc-live-ink)] mt-3 truncate" title={score.lastWicket}>
                      Last wicket: {score.lastWicket}
                    </p>
                  )}
                </Box>
                <LiveFanPulse matchId={matchId} teamA={teamA} teamB={teamB} />
              </aside>
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="flex flex-col gap-6">
            <h2 className="gc-chalk gc-h3">Full scorecard</h2>
            <MatchScorecard score={score} matchTitle={matchTitle} matchVenue={matchVenue} matchEnded={matchEnded} />
            <div className="pt-2">
              <h3 className="text-[13px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-3">Over-by-over breakdown</h3>
              <ScoreHistory matchId={matchId} score={score} lang={commentaryLang} />
            </div>
            {showReport && score && (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            )}
          </div>
        )}

        {activeTab === 'chat' && (
          <div className="lg:hidden flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="gc-chalk gc-h3">Match chat</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--gc-text-3)]">
                <i className={`w-[7px] h-[7px] rounded-full ${chatConnected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'}`} />
                {chatConnected ? 'Connected' : 'Connecting'}
              </span>
            </div>
            <div className="gc-card overflow-hidden" style={{ minHeight: 420 }}>
              <LiveChat messages={chatMessages} connected={chatConnected} onSend={onChatSend} showHeader={false} />
            </div>
          </div>
        )}

        {activeTab === 'report' && (
          <div className="flex flex-col gap-5">
            <h2 className="gc-chalk gc-h3">Match report</h2>
            <MatchScorecard score={score} matchTitle={matchTitle} matchVenue={matchVenue} matchEnded={matchEnded} />
            {showReport && score ? (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            ) : (
              <div className="gc-card">
                <div className="flex flex-col items-center text-center gap-3 py-10 px-5">
                  <span className="w-12 h-12 rounded-full grid place-items-center bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[var(--gc-text-3)]">
                    <Icon name="trophy" size={24} />
                  </span>
                  <p className="gc-h3">Full downloadable report unlocks when the match ends</p>
                  <p className="text-[13.5px] text-[var(--gc-text-2)] max-w-[38ch]">
                    Live batting & bowling tables above update ball-by-ball. Once the final ball is scored, the complete summary and Excel export appear here.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ground QR Modal */}
      {showQr && watchUrl && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onClick={() => setShowQr(false)}
        >
          <div
            className="gc-card w-full max-w-[320px] p-5 text-center flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[14px] font-bold text-[var(--gc-text)]">Scan to watch live</p>
            <p className="text-[12px] text-[var(--gc-text-3)]">{matchTitle}</p>
            <div className="bg-white p-3 rounded-[10px]">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(watchUrl)}`}
                alt="Match live stream QR code"
                width={200}
                height={200}
                className="block"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowQr(false)}
              className="gc-btn gc-btn--secondary w-full"
              style={{ minHeight: 38 }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
