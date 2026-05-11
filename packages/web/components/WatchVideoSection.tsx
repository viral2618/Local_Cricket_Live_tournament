'use client';
import { useRouter } from 'next/navigation';
import VideoPlayer, { Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreBar from '@/components/ScoreBar';
import ScoreHistory from '@/components/ScoreHistory';
import MatchReport from '@/components/MatchReport';
import StreamOffScreen from '@/components/StreamOffScreen';
import AdSlider from '@/components/AdBanner';
import LiveChat from '@/components/LiveChat';
import type { MatchScore } from '@/hooks/useLiveScore';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { WatchTab } from '@/app/match/[id]/watch/page';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; }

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
  onTabChange: (tab: WatchTab) => void;
  chatReady: boolean;
  onViewerCount: (n: number) => void;
  chatMessages: ChatMessage[];
  chatConnected: boolean;
  onChatSend: (message: string, username: string) => void;
}

const TABS: { key: WatchTab; label: string }[] = [
  { key: 'score',   label: 'Score'   },
  { key: 'chat',    label: 'Chat'    },
  { key: 'history', label: 'History' },
  { key: 'report',  label: 'Report'  },
];

export default function WatchVideoSection({
  matchId, matchTitle, matchVenue, streams, hasRealStream,
  loading, streamingEnabled, streamReloadKey,
  adBreak, adList, viewerCount, score, matchEnded, teamA, teamB,
  activeTab, onTabChange, chatReady, onViewerCount,
  chatMessages, chatConnected, onChatSend,
}: Props) {
  const router = useRouter();

  return (
    <div className="flex flex-col w-full">

      {/* ── Desktop match info bar ── */}
      <div
        className="hidden lg:flex items-center justify-between px-5 py-3 border-b border-white/[0.06]"
        style={{ background: 'linear-gradient(180deg, rgba(15,15,26,1) 0%, rgba(12,12,22,1) 100%)' }}
      >
        <div className="flex items-center gap-3">
          {hasRealStream ? (
            <span
              className="flex items-center gap-1.5 text-white text-[9px] font-black px-2.5 py-1 rounded-lg tracking-widest"
              style={{ background: 'linear-gradient(135deg,#ef4444,#dc2626)', boxShadow: '0 0 12px rgba(239,68,68,0.45)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />LIVE
            </span>
          ) : (
            <span className="text-[9px] bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2 py-0.5 rounded-lg font-black tracking-widest">DEMO</span>
          )}
          <h1 className="text-white font-bold text-sm">{matchTitle}</h1>
          {matchVenue && (
            <span className="text-zinc-600 text-xs flex items-center gap-1">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
              </svg>
              {matchVenue}
            </span>
          )}
        </div>
        {viewerCount !== null && (
          <div className="flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] px-3 py-1.5 rounded-full">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
            <span className="text-zinc-400 text-xs tabular-nums font-medium">{viewerCount.toLocaleString()} watching</span>
          </div>
        )}
      </div>

      {/* ── Video Player — edge-to-edge ── */}
      <div className="w-full bg-black relative">
        {loading ? (
          <div className="w-full aspect-video bg-[#080810] flex flex-col items-center justify-center gap-5">
            {/* Animated rings */}
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-2 border-white/[0.04]" />
              <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet-500 animate-spin" />
              <div className="absolute inset-1.5 rounded-full border-2 border-transparent border-t-blue-400 animate-spin" style={{ animationDuration: '0.8s', animationDirection: 'reverse' }} />
              <div className="absolute inset-3 rounded-full border-2 border-transparent border-t-cyan-400 animate-spin" style={{ animationDuration: '0.5s' }} />
            </div>
            <div className="flex flex-col items-center gap-1">
              <p className="text-white/70 text-sm font-semibold">Loading Stream</p>
              <p className="text-zinc-600 text-xs">Please wait...</p>
            </div>
          </div>
        ) : adBreak ? (
          <AdSlider ads={adList} />
        ) : !streamingEnabled ? (
          <StreamOffScreen matchTitle={matchTitle} matchId={matchId} />
        ) : (
          <VideoPlayer
            streams={streams}
            scoreOverlay={<ScoreOverlay matchId={matchId} teamA={teamA} teamB={teamB} />}
            reloadKey={streamReloadKey}
          />
        )}
      </div>

      {/* ── Score Strip — directly below video ── */}
      <div
        className="w-full border-b border-white/[0.06]"
        style={{ background: 'linear-gradient(180deg, rgba(16,16,28,1) 0%, rgba(13,13,22,1) 100%)' }}
      >
        <ScoreBar matchId={matchId} />
      </div>

      {/* ── Mobile match info bar ── */}
      <div
        className="lg:hidden flex items-center justify-between px-4 py-2.5 border-b border-white/[0.05]"
        style={{ background: 'rgba(10,10,20,0.9)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-white/90 font-semibold text-sm truncate">{matchTitle}</h2>
          {matchVenue && <span className="text-zinc-600 text-xs hidden xs:block flex-shrink-0">· {matchVenue}</span>}
        </div>
        {viewerCount !== null && (
          <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
            <span className="text-zinc-500 text-xs tabular-nums">{viewerCount.toLocaleString()}</span>
          </div>
        )}
      </div>

      {/* ── Tab Bar (mobile only) — capsule chips ── */}
      <div
        className="lg:hidden flex items-center gap-2 px-3 py-2.5 sticky z-20 overflow-x-auto"
        style={{
          top: '54px',
          background: 'linear-gradient(180deg, rgba(10,10,20,0.98) 0%, rgba(8,8,16,0.98) 100%)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          scrollbarWidth: 'none',
        }}
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => onTabChange(tab.key)}
              className="flex-shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-200"
              style={isActive ? {
                background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                color: '#fff',
                boxShadow: '0 0 14px rgba(99,102,241,0.55), 0 2px 8px rgba(0,0,0,0.4)',
              } : {
                background: 'rgba(255,255,255,0.05)',
                color: 'rgba(161,161,170,1)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── Tab Content (mobile only) ── */}
      <div className="lg:hidden" style={{ background: 'rgba(9,9,18,1)' }}>

        {/* Score Tab */}
        {activeTab === 'score' && (
          <div className="flex flex-col animate-tab-in">
            {matchEnded && (
              <div className="mx-3 mt-3 relative overflow-hidden rounded-2xl border border-green-500/20 flex items-center justify-between gap-3 px-4 py-3.5"
                style={{ background: 'linear-gradient(135deg, rgba(34,197,94,0.1) 0%, rgba(16,185,129,0.05) 100%)' }}
              >
                <div className="absolute inset-0 rounded-2xl" style={{ background: 'linear-gradient(135deg, rgba(34,197,94,0.05), transparent)', pointerEvents: 'none' }} />
                <div className="absolute top-0 left-0 right-0 h-[1px]" style={{ background: 'linear-gradient(90deg, transparent, rgba(34,197,94,0.6), transparent)' }} />
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.25)' }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                  </div>
                  <div>
                    <p className="text-white font-bold text-sm">Match Summary Ready!</p>
                    <p className="text-zinc-500 text-xs mt-0.5">Highlights aur stats dekho</p>
                  </div>
                </div>
                <button
                  onClick={() => router.push(`/match/${matchId}/summary`)}
                  className="flex items-center gap-1.5 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex-shrink-0"
                  style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)', boxShadow: '0 4px 12px rgba(34,197,94,0.3)' }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                  View
                </button>
              </div>
            )}

            {/* Stream meta pill */}
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/[0.04]">
              <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-full px-2.5 py-1">
                <span className={`w-1.5 h-1.5 rounded-full ${hasRealStream ? 'bg-red-500 animate-pulse' : 'bg-yellow-500'}`} />
                <span className="text-zinc-500 text-[10px] font-medium">{hasRealStream ? 'Live Stream' : 'Demo Stream'}</span>
              </div>
              <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-full px-2.5 py-1">
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
                  <path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>
                </svg>
                <span className="text-zinc-500 text-[10px] font-medium">{streams.length} cam{streams.length !== 1 ? 's' : ''}</span>
              </div>
            </div>

            {score ? (
              <div className="flex flex-col gap-3 px-3 py-3">

                {/* Main score */}
                <div className="rounded-2xl border border-white/[0.07] p-4 flex flex-col gap-3"
                  style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-zinc-500 text-[10px] uppercase tracking-wider">{score.battingTeam} · Inning {score.inning}</p>
                      <p className="text-white font-black text-3xl tabular-nums mt-0.5">{score.runs}<span className="text-zinc-500 font-normal text-xl">/{score.wickets}</span></p>
                      <p className="text-zinc-500 text-xs mt-0.5">({score.overs}/{score.totalOvers} ov) · {score.matchType}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex flex-col items-end">
                        <span className="text-zinc-600 text-[9px] uppercase tracking-wider">CRR</span>
                        <span className="text-green-400 font-black text-lg tabular-nums">{score.crr.toFixed(2)}</span>
                      </div>
                      {score.rrr > 0 && (
                        <div className="flex flex-col items-end">
                          <span className="text-zinc-600 text-[9px] uppercase tracking-wider">RRR</span>
                          <span className="text-orange-400 font-black text-lg tabular-nums">{score.rrr.toFixed(2)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  {score.target && (
                    <div className="flex items-center gap-2 bg-yellow-500/10 border border-yellow-500/20 rounded-xl px-3 py-2">
                      <span className="text-yellow-400 text-xs font-bold">Target: {score.target}</span>
                      <span className="text-zinc-600 text-xs">· Need {score.target - score.runs} off {Math.round((score.totalOvers - score.overs) * 6)} balls</span>
                    </div>
                  )}
                </div>

                {/* Batters */}
                <div className="rounded-2xl border border-white/[0.07] overflow-hidden"
                  style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <p className="text-zinc-600 text-[10px] uppercase tracking-wider px-4 pt-3 pb-2">Batting</p>
                  {[{ name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, onStrike: true },
                    { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, onStrike: false }]
                    .filter(b => b.name)
                    .map((b, i) => (
                      <div key={i} className="flex items-center justify-between px-4 py-2.5 border-t border-white/[0.04]">
                        <div className="flex items-center gap-2">
                          {b.onStrike && <span className="w-1.5 h-1.5 rounded-full bg-green-400 flex-shrink-0" />}
                          <span className="text-white text-sm font-semibold">{b.name}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-white font-black tabular-nums">{b.runs}<span className="text-zinc-600 font-normal">({b.balls})</span></span>
                          <span className="text-zinc-600">{b.fours}×4 · {b.sixes}×6</span>
                        </div>
                      </div>
                    ))}
                </div>

                {/* Bowler */}
                {score.bowlerName && (
                  <div className="rounded-2xl border border-white/[0.07] overflow-hidden"
                    style={{ background: 'rgba(255,255,255,0.02)' }}>
                    <p className="text-zinc-600 text-[10px] uppercase tracking-wider px-4 pt-3 pb-2">Bowling</p>
                    <div className="flex items-center justify-between px-4 py-2.5 border-t border-white/[0.04]">
                      <span className="text-white text-sm font-semibold">{score.bowlerName}</span>
                      <span className="text-zinc-400 text-xs tabular-nums">{score.bowlerOvers} ov · {score.bowlerRuns} runs · <span className="text-red-400 font-bold">{score.bowlerWickets}W</span></span>
                    </div>
                  </div>
                )}

                {/* Last balls + partnership */}
                <div className="rounded-2xl border border-white/[0.07] p-4 flex flex-col gap-3"
                  style={{ background: 'rgba(255,255,255,0.02)' }}>
                  {score.lastBalls.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-600 text-[10px] uppercase tracking-wider mr-1">This over</span>
                      {score.lastBalls.slice(-6).map((ball, i) => {
                        const ballColor: Record<string, string> = { '0': 'bg-zinc-700 text-zinc-300', '4': 'bg-blue-500 text-white', '6': 'bg-green-500 text-white', 'W': 'bg-red-500 text-white', 'WD': 'bg-yellow-500 text-black', 'NB': 'bg-orange-500 text-white' };
                        return <span key={i} className={`w-7 h-7 rounded-full text-[10px] font-black flex items-center justify-center ${ballColor[ball] || 'bg-zinc-600 text-white'}`}>{ball}</span>;
                      })}
                    </div>
                  )}
                  <div className="flex items-center gap-4 text-xs">
                    <span className="text-zinc-600">Partnership: <span className="text-zinc-300">{score.partnership}({score.partnershipBalls})</span></span>
                    <span className="text-zinc-600">Last 5 ov: <span className="text-zinc-300">{score.last5OversRuns} runs</span></span>
                  </div>
                  {score.lastWicket && <p className="text-zinc-600 text-xs">Last wkt: <span className="text-red-400">{score.lastWicket}</span></p>}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 gap-4">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3f3f46" strokeWidth="1.5">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                </div>
                <div className="text-center">
                  <p className="text-zinc-500 text-sm font-medium">Score abhi available nahi</p>
                  <p className="text-zinc-700 text-xs mt-1">Match shuru hone ka wait karo</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Chat Tab */}
        {activeTab === 'chat' && (
          <div className="flex flex-col animate-tab-in" style={{ height: 'calc(100svh - 220px)', minHeight: '400px' }}>
            <LiveChat messages={chatMessages} connected={chatConnected} onSend={onChatSend} />
          </div>
        )}

        {/* History Tab */}
        {activeTab === 'history' && (
          <div className="p-3 animate-tab-in">
            {score ? (
              <ScoreHistory matchId={matchId} />
            ) : (
              <div className="flex flex-col items-center justify-center py-16 gap-4">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3f3f46" strokeWidth="1.5">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                </div>
                <p className="text-zinc-500 text-sm">History abhi available nahi</p>
              </div>
            )}
          </div>
        )}

        {/* Report Tab */}
        {activeTab === 'report' && (
          <div className="p-3 animate-tab-in">
            {matchEnded && score ? (
              <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
            ) : (
              <div className="flex flex-col items-center justify-center py-16 gap-4">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3f3f46" strokeWidth="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
                  </svg>
                </div>
                <div className="text-center">
                  <p className="text-zinc-500 text-sm font-medium">Report match khatam hone ke baad</p>
                  <p className="text-zinc-700 text-xs mt-1">Match end hone ka wait karo</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Desktop content (below video) ── */}
      <div className="hidden lg:flex flex-col" style={{ background: 'rgba(9,9,18,1)' }}>

        {/* Match ended banner */}
        {matchEnded && (
          <div className="mx-5 mt-5 relative overflow-hidden rounded-2xl border border-green-500/20 flex items-center justify-between gap-3 px-5 py-4"
            style={{ background: 'linear-gradient(135deg, rgba(34,197,94,0.1) 0%, rgba(16,185,129,0.04) 100%)' }}
          >
            <div className="absolute top-0 left-0 right-0 h-[1px]" style={{ background: 'linear-gradient(90deg, transparent, rgba(34,197,94,0.6), transparent)' }} />
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.25)' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                </svg>
              </div>
              <div>
                <p className="text-white font-bold text-sm">Match Summary Ready!</p>
                <p className="text-zinc-500 text-xs mt-0.5">Highlights reel aur match stats dekho</p>
              </div>
            </div>
            <button
              onClick={() => router.push(`/match/${matchId}/summary`)}
              className="flex items-center gap-1.5 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #22c55e, #16a34a)', boxShadow: '0 4px 16px rgba(34,197,94,0.3)' }}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              View Summary
            </button>
          </div>
        )}

        {score && (
          <div className="px-5 mt-5">
            <ScoreHistory matchId={matchId} />
          </div>
        )}

        {matchEnded && score && (
          <div className="px-5 mt-4 pb-5">
            <MatchReport score={score} matchTitle={matchTitle} matchVenue={matchVenue} />
          </div>
        )}

        {/* Stream meta */}
        <div className="flex items-center gap-2 px-5 py-3 mt-2 mb-4 border-t border-white/[0.04]">
          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-full px-2.5 py-1">
            <span className={`w-1.5 h-1.5 rounded-full ${hasRealStream ? 'bg-red-500 animate-pulse' : 'bg-yellow-500'}`} />
            <span className="text-zinc-600 text-[10px] font-medium">{hasRealStream ? 'Live Stream' : 'Demo Stream'}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-full px-2.5 py-1">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
              <path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>
            </svg>
            <span className="text-zinc-600 text-[10px] font-medium">{streams.length} camera{streams.length !== 1 ? 's' : ''}</span>
          </div>
          {hasRealStream && streams.length > 0 && (
            <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-full px-2.5 py-1">
              <span className="text-zinc-600 text-[10px] font-medium truncate max-w-[120px]">{streams[0].label}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
