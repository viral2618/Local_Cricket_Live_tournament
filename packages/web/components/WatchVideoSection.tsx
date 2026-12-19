'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import VideoPlayer, { type Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreHistory from '@/components/ScoreHistory';
import MatchReport from '@/components/MatchReport';
import LiveChat from '@/components/LiveChat';
import AdBanner from '@/components/AdBanner';
import StreamOffScreen from '@/components/StreamOffScreen';
import { Icon, type IconName } from '@/components/Icon';
import { quickNote } from '@/components/Feedback';
import { BallChip } from '@/components/Ui';
import { CornerFrost, SnowCap, SnowFlurries } from '@/components/WinterFrost';
import type { MatchScore } from '@/hooks/useLiveScore';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { WatchTab } from '@/app/match/[id]/watch/page';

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
}

/* Four destinations in the tab strip, plus Highlights lives on its own page.
   Icons next to labels so nothing depends on colour alone. */
const TABS: { key: WatchTab; label: string; icon: IconName }[] = [
  { key: 'score',   label: 'Live',      icon: 'activity' },
  { key: 'history', label: 'Scorecard', icon: 'scoreboard' },
  { key: 'chat',    label: 'Chat',      icon: 'users' },
  { key: 'report',  label: 'Report',    icon: 'trophy' },
];

/* -- the big scoreboard line --
   Two giant scores like a painted board: the finished first innings and the
   chase in progress, with "need X off Y" between them while there is a
   contest on. One number only while the first innings is being played. */
function ScoreLine({ score }: { score: MatchScore }) {
  const oversLeft = score.totalOvers - score.overs;
  const ballsLeft = Math.max(0, Math.round(oversLeft * 6));
  const target = score.target ?? null;
  const runsNeeded = target !== null ? target - score.runs : null;
  const chaseWon = score.inning === 2 && target !== null && score.runs >= target;
  const defendingWon = score.inning === 2 && target !== null
    && (score.wickets >= 10 || score.overs >= score.totalOvers) && score.runs < target;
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

        {/* first innings, shown once it is in the book */}
        {score.inning === 2 && target !== null && (
          <div className="min-w-0">
            <p className="text-[12px] text-[var(--gc-text-3)] truncate max-w-[200px]">{score.bowlingTeam}</p>
            <div className="flex items-baseline gap-2">
              <span
                className="gc-score text-[var(--gc-text-2)]"
                style={{ fontSize: 'clamp(34px, 4.2vw, 54px)', letterSpacing: '-.02em', lineHeight: 0.95 }}
              >
                {target - 1}
              </span>
              <Overs text={`${score.totalOvers} ov`} />
            </div>
          </div>
        )}

        {/* the innings being played — the biggest thing on the screen */}
        <div className="min-w-0">
          <p className="text-[12.5px] text-[var(--gc-text-2)] font-semibold truncate max-w-[240px]">
            {score.battingTeam} batting
          </p>
          <div className="flex items-baseline gap-2">
            <span
              className="gc-score text-[var(--gc-text)]"
              style={{ fontSize: 'clamp(42px, 5.2vw, 72px)', letterSpacing: '-.03em', lineHeight: 0.95 }}
            >
              {score.runs}/{score.wickets}
            </span>
            <Overs text={`${score.overs} ov`} />
          </div>
        </div>

        {/* the ask, or the result */}
        <div className="pb-2 min-w-0">
          {chaseWon ? (
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={18} />
              {score.battingTeam} won by {10 - score.wickets} wickets
            </span>
          ) : defendingWon ? (
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={18} />
              {score.bowlingTeam} won by {target! - score.runs - 1} runs
            </span>
          ) : score.inning === 2 ? (
            <span className="text-[15px] font-semibold flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-[var(--gc-ochre-ink)]">
                <Icon name="flag" size={16} />
                Target {target}
              </span>
              <span className="text-[var(--gc-text)]">
                Need <b className="tabular-nums" style={{ color: 'var(--gc-ochre-ink)' }}>{runsNeeded}</b>
                {' '}off{' '}
                <b className="tabular-nums" style={{ color: 'var(--gc-ochre-ink)' }}>{ballsLeft}</b>
              </span>
            </span>
          ) : null}
        </div>

        {/* rates, kept quiet */}
        <div className="ml-auto flex items-center gap-5 pb-2 shrink-0">
          <span className="inline-flex items-baseline gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--gc-text-3)]">CRR</span>
            <span className="text-[15px] font-semibold text-[var(--gc-text)] tabular-nums">{score.crr.toFixed(2)}</span>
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

/* one shallow box in the side column */
function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="gc-card gc-frost-card p-5">
      <SnowCap variant="card" icicles={false} />
      <h3 className="text-[13.5px] font-semibold text-[var(--gc-text-3)]">{label}</h3>
      {children}
    </div>
  );
}

export default function WatchVideoSection(props: Props) {
  const {
    matchId, matchTitle, matchVenue, streams, loading, streamingEnabled,
    streamReloadKey, adBreak, adList, viewerCount, score, matchEnded, teamA, teamB,
    activeTab, onTabChange, chatMessages, chatConnected, onChatSend,
  } = props;

  const router = useRouter();
  const [reminded, setReminded] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasStreams = streams.length > 0;
  const streamOff = !loading && (!streamingEnabled || !hasStreams);
  const showReport = matchEnded && !!score;

  const shareMatch = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ title: matchTitle, url }); return; } catch { /* share dismissed â€” fall through */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      quickNote('Match link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable â€” nothing to do */ }
  };

  /* live pitch info for the side column */
  const economy = score && score.bowlerOvers > 0 ? score.bowlerRuns / score.bowlerOvers : 0;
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

      {/* -- match head: crumb, big title, actions -- */}
      <div className="relative overflow-hidden">
        <SnowFlurries />
        <div className="relative z-[1] max-w-[1080px] w-full mx-auto px-4 sm:px-6">

        <p className="pt-3 pb-2 text-[13px] text-[var(--gc-text-3)] flex items-center gap-2 min-w-0">
          <button
            onClick={() => router.push('/matches')}
            className="inline-flex items-center gap-1 h-8 px-2.5 -ml-1 rounded-[8px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors shrink-0"
          >
            <Icon name="arrowL" size={15} />
            Matches
          </button>
          <span aria-hidden="true">/</span>
          <span className="truncate">{matchTitle}</span>
        </p>

        <div className="flex items-end justify-between gap-4 pb-3.5 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 min-h-[22px]">
              {!matchEnded ? (
                <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[var(--gc-live-ink)]">
                  <i className="gc-live-dot" aria-hidden="true" />
                  Live{score ? `, over ${score.overs}` : ''}
                </span>
              ) : (
                <span className="gc-badge gc-badge--done shrink-0">Completed</span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1.5 h-[22px] px-2.5 rounded-full border border-[var(--gc-border)] text-[12px] text-[var(--gc-text-2)]">
                <Icon name="eye" size={13} />
                <span className="tabular-nums">{(viewerCount ?? 0).toLocaleString()}</span>
                watching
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
            {matchVenue && (
              <p className="text-[13.5px] text-[var(--gc-text-3)] mt-1 truncate">{matchVenue}</p>
            )}
            {score?.tossInfo && (
              <p className="text-[13px] text-[var(--gc-text-3)] mt-0.5 truncate">{score.tossInfo}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setReminded((v) => !v)}
              aria-pressed={reminded}
              className="gc-btn gc-btn--secondary"
              style={{ minHeight: 42 }}
            >
              <Icon name="clock" size={15} />
              {reminded ? 'Reminder set' : 'Remind me'}
            </button>
            <button onClick={shareMatch} className="gc-btn gc-btn--primary" style={{ minHeight: 42 }}>
              <Icon name="share" size={15} />
              {copied ? 'Link copied' : 'Share match'}
            </button>
          </div>
        </div>

        {score && !adBreak && <ScoreLine score={score} />}
        </div>
      </div>

      {/* player — centered stage keeps 16:9 pure and keeps laptop tabs reachable */}
      <div className="relative w-full bg-black gc-frost-rim">
        <div className="relative w-full max-w-[900px] mx-auto">
          <SnowCap variant="player" sparkles />
          <CornerFrost corner="tl" size={44} className="z-10 hidden sm:block" />
          <CornerFrost corner="tr" size={44} className="z-10 hidden sm:block" />
          {streamingEnabled && hasStreams ? (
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
      </div>

      {/* tab strip */}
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
                className={`relative shrink-0 inline-flex items-center gap-2 min-h-[46px] px-3 sm:px-4 transition-colors ${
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
                  <span className="gc-badge gc-badge--ghost" style={{ height: 18, fontSize: 10 }}>
                    {chatMessages.length}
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

      {/* tab body */}
      <div className="max-w-[1080px] w-full mx-auto px-4 sm:px-6 py-6 flex-1 min-w-0">

        {/* live: commentary list at the left, live pitch info in a side column */}
        {activeTab === 'score' && (
          <div className="flex flex-col gap-4">
            <div className="gc-card gc-frost-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
              <SnowCap variant="wide" icicles={false} />
              <div className="flex-1 min-w-0">
                <p className="gc-h3 text-[var(--gc-text)]">Highlights & clips</p>
                <p className="text-[13px] text-[var(--gc-text-3)] mt-0.5">4s, 6s, wickets - captured from live stream timing.</p>
              </div>
              <button onClick={() => router.push(`/match/${matchId}/highlights`)} className="gc-btn gc-btn--secondary shrink-0" style={{ minHeight: 42 }}>
                <Icon name="play" size={15} /> View highlights
              </button>
            </div>
            <div className="xl:grid xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] xl:gap-10">
              <section className="min-w-0">
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <h2 className="gc-chalk gc-h3">Ball by ball</h2>
                  {score && (
                    <span className="text-[12.5px] text-[var(--gc-text-2)] tabular-nums">
                      Partnership {score.partnership} ({score.partnershipBalls})
                    </span>
                  )}
                </div>
                <ScoreHistory matchId={matchId} />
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
                            <span className="text-[var(--gc-text-3)]"> ({b.balls}b, {b.fours}x4, {b.sixes}x6)</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-[13px] text-[var(--gc-text-3)] pt-2">No batters in.</p>}
                </Box>
                {score?.bowlerName && (
                  <Box label="Bowling">
                    <div className="flex items-baseline justify-between gap-3 py-2">
                      <span className="text-[13.5px] font-semibold text-[var(--gc-text)] truncate">{score.bowlerName}</span>
                      <span className="text-[13.5px] tabular-nums shrink-0">
                        <b className="text-[var(--gc-text)]">{score.bowlerOvers}-{score.bowlerRuns}-{score.bowlerWickets}</b>
                        <span className="text-[var(--gc-text-3)]">, econ {economy.toFixed(2)}</span>
                      </span>
                    </div>
                  </Box>
                )}
                <Box label="This over">
                  {score && score.lastBalls.length > 0 ? (
                    <div className="flex items-center gap-1.5 flex-wrap pt-2.5">
                      {score.lastBalls.slice(-6).map((b, i) => <BallChip key={i} code={b} size="sm" />)}
                    </div>
                  ) : <p className="text-[13px] text-[var(--gc-text-3)] pt-2">The over has not started.</p>}
                  {score?.lastWicket && <p className="text-[12px] text-[var(--gc-text-3)] mt-3 truncate" title={score.lastWicket}>Last wicket, {score.lastWicket}</p>}
                </Box>
              </aside>
            </div>
          </div>
        )}
        {activeTab === 'history' && (
          <div className="flex flex-col gap-5">
            <h2 className="gc-chalk gc-h3">Full scorecard</h2>
            <ScoreHistory matchId={matchId} />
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
                <i
                  className={`w-[7px] h-[7px] rounded-full ${
                    chatConnected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'
                  }`}
                />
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
            {showReport && score ? (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            ) : (
              <div className="gc-card">
                <div className="flex flex-col items-center text-center gap-3 py-12 px-5">
                  <span className="w-12 h-12 rounded-full grid place-items-center bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[var(--gc-text-3)]">
                    <Icon name="trophy" size={24} />
                  </span>
                  <p className="gc-h3">The report appears here once the match ends</p>
                  <p className="text-[13.5px] text-[var(--gc-text-2)] max-w-[34ch]">
                    It has the full scorecard, the key stats, a plain-English summary and an
                    Excel download.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


