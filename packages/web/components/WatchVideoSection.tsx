'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import VideoPlayer, { type Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreBar from '@/components/ScoreBar';
import ScoreHistory from '@/components/ScoreHistory';
import MatchReport from '@/components/MatchReport';
import LiveChat from '@/components/LiveChat';
import AdBanner from '@/components/AdBanner';
import StreamOffScreen from '@/components/StreamOffScreen';
import { Icon, type IconName } from '@/components/Icon';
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

/* Curated broadcast names. The stored stream label is often a shouty test
   string, so we name cameras ourselves and only fall back to the label if it
   reads like a real name. */
const CAM_NAMES = ['Main camera', 'Bowler end', 'Crowd', 'Side angle', 'Fourth camera'];

function camName(stream: Stream, i: number): string {
  const label = (stream.label || '').trim();
  const looksReal = label && label.length <= 24 && !/^https?:/i.test(label) && /^[a-z]/i.test(label);
  return looksReal ? label : CAM_NAMES[i] || `Camera ${i + 1}`;
}

const CAM_TINTS = [
  'linear-gradient(135deg,#4f8a5b,#2f5238)',
  'linear-gradient(135deg,#d9a441,#8a6212)',
  'linear-gradient(135deg,#5b7c99,#2f4356)',
  'linear-gradient(135deg,#7a4e8c,#452852)',
];

export default function WatchVideoSection(props: Props) {
  const {
    matchId, matchTitle, matchVenue, streams, loading, streamingEnabled,
    streamReloadKey, adBreak, adList, viewerCount, score, matchEnded, teamA, teamB,
    activeTab, onTabChange, chatMessages, chatConnected, onChatSend,
  } = props;

  const router = useRouter();
  const [activeCam, setActiveCam] = useState(0);

  const hasStreams = streams.length > 0;
  const streamOff = !loading && (!streamingEnabled || !hasStreams);
  const showReport = matchEnded && !!score;

  return (
    <div className="flex flex-col w-full min-w-0">

      {/* match header: back, title, status, viewers */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[var(--gc-border)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => router.back()}
            aria-label="Go back"
            className="shrink-0 w-9 h-9 grid place-items-center rounded-[8px] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors"
          >
            <Icon name="arrowL" size={17} />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-bold text-[var(--gc-text)] truncate">{matchTitle}</h1>
              {!matchEnded ? (
                <span className="gc-badge gc-badge--live shrink-0"><i className="gc-live-dot" />Live</span>
              ) : (
                <span className="gc-badge gc-badge--done shrink-0">Completed</span>
              )}
            </div>
            {matchVenue && (
              <p className="text-[12px] text-[var(--gc-text-3)] flex items-center gap-1 mt-0.5 truncate">
                <Icon name="pin" size={12} />{matchVenue}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[8px] border border-[var(--gc-border)] text-[12.5px] text-[var(--gc-text-2)]">
            <Icon name="eye" size={14} />
            <span className="tabular-nums">{(viewerCount ?? 0).toLocaleString()}</span>
            <span className="hidden md:inline">watching</span>
          </span>
          <button
            aria-label="Share this match"
            className="w-9 h-9 grid place-items-center rounded-[8px] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)] transition-colors"
          >
            <Icon name="share" size={17} />
          </button>
        </div>
      </header>

      {/* player */}
      <div className="relative w-full bg-black">
        {streamingEnabled && hasStreams ? (
          <>
            <VideoPlayer
              streams={streams}
              reloadKey={streamReloadKey}
              matchId={matchId}
              scoreOverlay={<ScoreOverlay matchId={matchId} teamA={teamA} teamB={teamB} />}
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

      {/* camera switcher */}
      {hasStreams && !adBreak && (
        <div className="flex gap-2 px-4 sm:px-5 py-2.5 overflow-x-auto no-scrollbar border-b border-[var(--gc-border)]">
          {streams.map((s, i) => (
            <button
              key={s.key}
              onClick={() => setActiveCam(i)}
              aria-pressed={i === activeCam}
              aria-label={`Switch to ${camName(s, i)}`}
              className={`shrink-0 inline-flex items-center gap-2 h-[34px] pl-[5px] pr-3 rounded-[999px] border transition-colors ${
                i === activeCam
                  ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                  : 'border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:border-[var(--gc-text-3)]'
              }`}
            >
              <span className="w-[40px] h-[24px] rounded-[5px] overflow-hidden shrink-0">
                <span className="block w-full h-full" style={{ background: CAM_TINTS[i % CAM_TINTS.length] }} />
              </span>
              <span className={`text-[12.5px] font-semibold ${i === activeCam ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-2)]'}`}>
                {camName(s, i)}
              </span>
              {i === activeCam && <i className="gc-live-dot" />}
            </button>
          ))}
        </div>
      )}

      {/* the score bar sits directly under the video, so the score is one glance away */}
      {!adBreak && <ScoreBar matchId={matchId} />}

      {/* tab strip */}
      <nav
        aria-label="Match sections"
        className="sticky top-0 z-20 flex gap-1 px-3 sm:px-5 border-b border-[var(--gc-border)] bg-[var(--gc-bg)] overflow-x-auto no-scrollbar"
      >
        {TABS.map((t) => {
          const on = activeTab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => onTabChange(t.key)}
              aria-current={on ? 'page' : undefined}
              className={`relative shrink-0 inline-flex items-center gap-2 min-h-[46px] px-3 transition-colors ${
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

      {/* tab body */}
      <div className="px-4 sm:px-5 py-5 flex-1 min-w-0">

        {activeTab === 'score' && (
          <div className="flex flex-col gap-6">
            <section>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h2 className="gc-chalk gc-h3">This over</h2>
                {score && (
                  <span className="text-[12.5px] text-[var(--gc-text-2)]">
                    Run rate {score.crr}
                    {score.target && score.inning === 2 ? ` \u00b7 needed ${score.rrr}` : ''}
                  </span>
                )}
              </div>
              <div className="gc-card overflow-hidden">
                <ScoreHistory matchId={matchId} />
              </div>
            </section>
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
          <div className="flex flex-col gap-4">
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
