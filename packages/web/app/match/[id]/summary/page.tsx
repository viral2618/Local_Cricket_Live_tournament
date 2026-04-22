'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { SummaryNavbar, SummaryHeroCard } from '@/components/SummaryHeroCard';
import SummaryHighlightsFeed from '@/components/SummaryHighlightsFeed';

interface Highlight {
  id: string; type: '4' | '6' | 'W'; label: string;
  ytVideoId: string; ytSeconds: number; batter: string; created_at: string;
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

  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [summaryList, setSummaryList] = useState<MatchSummary[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

    // REST — DB se highlights
    fetch(`${API}/api/highlights/${id}`)
      .then(r => r.json())
      .then((data: Highlight[]) => {
        if (Array.isArray(data) && data.length > 0) {
          setSummary(prev => prev ?? {
            matchId: id, matchTitle: 'Match Highlights',
            score: { battingTeam: '', bowlingTeam: '', runs: 0, wickets: 0, overs: 0, totalOvers: 20, matchType: 'T20', inning: 1, target: null, crr: 0 },
            highlights: data, createdAt: data[0]?.created_at || new Date().toISOString(),
          });
        }
      }).catch(() => {});

    // Socket
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:summary:get', { matchId: id });
    });
    socket.on('highlight:summary', (data: MatchSummary) => setSummary(data));
    socket.on('highlight:summary:list', (list: MatchSummary[]) => {
      if (list.length > 0) {
        setSummaryList(list);
        setSummary(list[list.length - 1]);
        setSelectedIdx(list.length - 1);
      }
    });
    return () => socket.disconnect();
  }, [id]);

  if (!mounted) return null;

  // Loading state
  if (!summary) return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">
      <SummaryNavbar matchId={id} />
      <div className="flex-1 flex flex-col items-center justify-center gap-5">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 border-2 border-white/[0.06] border-t-green-500 rounded-full animate-spin" />
          <div className="absolute inset-2 border-2 border-white/[0.04] border-b-emerald-400 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.7s' }} />
        </div>
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-zinc-400 text-sm font-medium">Summary load ho rahi hai...</p>
          <p className="text-zinc-700 text-xs">Highlights tab pe jao ya match reset karo</p>
        </div>
        <button onClick={() => router.push(`/match/${id}/highlights`)}
          className="text-xs text-green-400 border border-green-500/20 px-4 py-2 rounded-xl hover:bg-green-500/10 transition-colors">
          Highlights Dekho
        </button>
      </div>
    </div>
  );

  const fours   = summary.highlights.filter(h => h.type === '4');
  const sixes   = summary.highlights.filter(h => h.type === '6');
  const wickets = summary.highlights.filter(h => h.type === 'W');

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">

      {/* Ambient blobs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -right-32 w-[400px] h-[400px] rounded-full bg-green-600/[0.05] blur-[100px]" />
        <div className="absolute -bottom-20 -left-20 w-[300px] h-[300px] rounded-full bg-blue-500/[0.04] blur-[80px]" />
      </div>

      <SummaryNavbar matchId={id} />

      <div className="relative max-w-3xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-6">

        <SummaryHeroCard
          summary={summary}
          summaryList={summaryList}
          selectedIdx={selectedIdx}
          onSelectSummary={(s, i) => { setSummary(s); setSelectedIdx(i); }}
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
  );
}
