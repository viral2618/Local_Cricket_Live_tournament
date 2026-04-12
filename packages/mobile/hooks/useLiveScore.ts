import { useEffect, useState } from 'react';
import { getMatchSocket, releaseMatchSocket } from '@/lib/socket';

export interface MatchScore {
  battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; overs: number; totalOvers: number;
  matchType: string; inning: number; target: number | null;
  batter1Name: string; batter1Runs: number; batter1Balls: number; batter1Fours: number; batter1Sixes: number;
  batter2Name: string; batter2Runs: number; batter2Balls: number; batter2Fours: number; batter2Sixes: number;
  bowlerName: string; bowlerOvers: number; bowlerRuns: number; bowlerWickets: number;
  lastBalls: string[]; crr: number; rrr: number;
  partnership: number; partnershipBalls: number;
  last5OversRuns: number; lastWicket: string; tossInfo: string;
}

export function useLiveScore(matchId: string) {
  const [score, setScore] = useState<MatchScore | null>(null);
  const [viewers, setViewers] = useState(0);

  useEffect(() => {
    if (!matchId) return;

    // Per-matchId isolated socket — no bleed from other matches
    const socket = getMatchSocket(matchId);

    socket.on('score', setScore);
    socket.on('viewers', setViewers);

    // Viewer tracking
    if (socket.connected) {
      socket.emit('viewer:join', matchId);
    } else {
      socket.once('connect', () => socket.emit('viewer:join', matchId));
    }

    return () => {
      socket.off('score', setScore);
      socket.off('viewers', setViewers);
      socket.emit('viewer:leave', matchId);
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  return { score, viewers };
}
