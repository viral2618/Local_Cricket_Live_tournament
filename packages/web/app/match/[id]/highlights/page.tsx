'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import HighlightsScoreboard from '@/components/HighlightsScoreboard';
import HighlightsFeed from '@/components/HighlightsFeed';

interface Match { id: string; title: string; venue: string; status: string; }
interface Highlight {
  id: string;
  type: '4' | '6' | 'W';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at: string;
}

export default function HighlightsPage() {
  const { id } = useParams<{ id: string }>();
  const score = useLiveScore(id);
  const [match, setMatch] = useState<Match | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
  }, [id]);

  // REST fetch
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    fetch(`${API}/api/highlights/${id}`)
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) {
          setHighlights(prev => JSON.stringify(prev) !== JSON.stringify(data) ? data : prev);
        }
      }).catch(() => {});
  }, [id]);

  // Socket — live updates
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:get', { matchId: id });
    });
    socket.on('highlight:list', (list: Highlight[]) => setHighlights(list));
    return () => socket.disconnect();
  }, [id]);

  const matchEnded =
    match?.status === 'completed' ||
    (!!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target || score.wickets >= 10 || score.overs >= score.totalOvers
    ));

  const fours   = highlights.filter(h => h.type === '4');
  const sixes   = highlights.filter(h => h.type === '6');
  const wickets = highlights.filter(h => h.type === 'W');

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">

      <HighlightsNavbar
        matchId={id}
        matchTitle={mounted ? (match?.title ?? null) : null}
        matchEnded={!!matchEnded}
        isLive={!!score}
        mounted={mounted}
      />

      <div className="max-w-3xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-6">

        {/* Match header */}
        <div className="flex flex-col gap-1 opacity-0 animate-fade-in" style={{ animationFillMode: 'forwards' }}>
          <h1 className="text-white font-bold text-xl sm:text-2xl">
            {mounted ? (match?.title || 'Match Highlights') : 'Match Highlights'}
          </h1>
          {match?.venue && (
            <p className="text-zinc-600 text-sm flex items-center gap-1.5">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
              </svg>
              {match.venue}
            </p>
          )}
        </div>

        {/* Scoreboard */}
        {score ? (
          <HighlightsScoreboard
            score={score}
            foursCount={fours.length}
            sixesCount={sixes.length}
            wicketsCount={wickets.length}
          />
        ) : (
          <div className="flex justify-center py-12">
            <div className="relative w-10 h-10">
              <div className="absolute inset-0 border-2 border-white/[0.06] border-t-green-500 rounded-full animate-spin" />
              <div className="absolute inset-1.5 border-2 border-white/[0.04] border-b-emerald-400 rounded-full animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.7s' }} />
            </div>
          </div>
        )}

        {/* Highlights feed */}
        {mounted && (
          <HighlightsFeed
            highlights={highlights}
            foursCount={fours.length}
            sixesCount={sixes.length}
            wicketsCount={wickets.length}
          />
        )}
      </div>
    </div>
  );
}
