'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { appSocket } from '@/lib/appSocket';
import { SummaryNavbar, SummaryHeroCard } from '@/components/SummaryHeroCard';
import SummaryHighlightsFeed from '@/components/SummaryHighlightsFeed';
import Watermark from '@/components/Watermark';

interface Highlight {
  id: string; type: '4' | '6' | 'W' | 'NB' | 'WD'; label: string;
  ytVideoId: string; ytSeconds: number; batter: string; clipUrl?: string; created_at: string;
}
interface MatchScore {
  battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; overs: number; totalOvers: number;
  matchType: string; inning: number; target: number | null; crr: number;
}
interface MatchSummary {
  matchId: string; matchTitle: string; score: MatchScore;
  highlights: Highlight[]; createdAt: string;
}

export default function SummaryPage() {
  const { id: rawId } = useParams<{ id: string }>();
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();

  const [summaryList, setSummaryList] = useState<MatchSummary[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
  setMounted(true);
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

  // REST fetch first — DB-backed, survives server restarts
  fetch(`${API}/api/summaries/${id}`)
  .then(r => r.json())
  .then((list: MatchSummary[]) => {
  if (Array.isArray(list) && list.length > 0) {
  setSummaryList(list);
  setSelectedIdx(list.length - 1);
  }
  setLoading(false);
  })
  .catch(() => setLoading(false));

  // Socket — for live updates when admin resets mid-session
  const socket = appSocket(API);
  socket.on('connect', () => {
  socket.emit('join:match', id);
  socket.emit('highlight:summary:get', { matchId: id });
  });
  socket.on('highlight:summary:list', (list: MatchSummary[]) => {
  if (list.length > 0) {
  setSummaryList(list);
  setSelectedIdx(prev => {
  // Only auto-advance to latest if user was already on latest
  const wasOnLatest = prev === summaryList.length - 1;
  return wasOnLatest ? list.length - 1 : prev;
  });
  setLoading(false);
  }
  });
  // Single new summary pushed (e.g. just reset)
  socket.on('highlight:summary', (data: MatchSummary) => {
  setSummaryList(prev => {
  const exists = prev.some(s => s.createdAt === data.createdAt);
  if (exists) return prev;
  const updated = [...prev, data];
  setSelectedIdx(updated.length - 1);
  return updated;
  });
  setLoading(false);
  });
  return () => { socket.disconnect(); };
  }, [id]);

  if (!mounted) return null;

  const summary = summaryList[selectedIdx] ?? null;

  // Loading state
  if (loading || !summary) return (
  <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">
  <SummaryNavbar matchId={id} />
  <div className="flex-1 flex flex-col items-center justify-center gap-5 px-4">
  {loading ? (
  <>
  <div className="relative w-12 h-12">
  <div className="absolute inset-0 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
  <div className="absolute inset-2 border-2 border-transparent border-b-[var(--gc-green)] rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.7s' }} />
  </div>
  <p className="text-[var(--gc-text-3)] text-sm">Loading the summary...</p>
  </>
  ) : (
  <>
  <div className="w-16 h-16 rounded-2xl bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] flex items-center justify-center">
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="1.5">
  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
  </svg>
  </div>
  <div className="flex flex-col items-center gap-1.5 text-center">
  <p className="text-[var(--gc-text-2)] text-sm font-medium">No summary found</p>
  <p className="text-[var(--gc-text-3)] text-xs">The summary appears here once the match is reset</p>
  </div>
  <button onClick={() => router.push(`/match/${id}/highlights`)}
  className="text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/40 px-4 py-2 rounded-xl hover:bg-[var(--gc-green-tint)]/70 transition-colors">
  <span className="text-xs font-semibold">Highlights Dekho</span>
  </button>
  </>
  )}
  </div>
  </div>
  );

  const fours  = summary.highlights.filter(h => h.type === '4');
  const sixes  = summary.highlights.filter(h => h.type === '6');
  const wickets = summary.highlights.filter(h => h.type === 'W');

  return (
  <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">

  {/* Ambient blobs */}
  <div className="fixed inset-0 pointer-events-none overflow-hidden">
  <div />
  <div />
  </div>

  <div className="relative flex-1 flex flex-col">
  <Watermark />

  <SummaryNavbar matchId={id} />

  <div className="relative max-w-3xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-6">

  <SummaryHeroCard
  summary={summary}
  summaryList={summaryList}
  selectedIdx={selectedIdx}
  onSelectSummary={(s, i) => { setSelectedIdx(i); }}
  foursCount={fours.length}
  sixesCount={sixes.length}
  wicketsCount={wickets.length}
  />

  <SummaryHighlightsFeed
  highlights={summary.highlights}
  foursCount={fours.length}
  sixesCount={sixes.length}
  wicketsCount={wickets.length}
  />
  </div>
  </div>
  </div>
  );
}
