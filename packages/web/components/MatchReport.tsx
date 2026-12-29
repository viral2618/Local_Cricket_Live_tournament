'use client';
import { useState } from 'react';
import { MatchScore } from '@/hooks/useLiveScore';
import { buildWhatsAppMatchText, renderMatchPosterBlob } from '@/lib/matchPoster';
import { savePngImage } from '@/lib/saveImage';
import { quickNote } from '@/components/Feedback';

interface Props {
  score: MatchScore;
  matchTitle: string;
  matchVenue?: string;
}

function sr(runs: number, balls: number) {
  return balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
}

function economy(runs: number, overs: number) {
  return overs > 0 ? (runs / overs).toFixed(2) : '0.00';
}

export default function MatchReport({ score, matchTitle, matchVenue }: Props) {
  const [posterBusy, setPosterBusy] = useState(false);

  // Determine result
  const chaseWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  const defenceWon = score.inning === 2 && score.target !== null &&
    (score.wickets >= 10 || score.overs >= score.totalOvers) && score.runs < score.target;

  const winner = chaseWon ? score.battingTeam : defenceWon ? score.bowlingTeam : null;
  const resultText = chaseWon
    ? `${score.battingTeam} won by ${10 - score.wickets} wicket${10 - score.wickets !== 1 ? 's' : ''}`
    : defenceWon
    ? `${score.bowlingTeam} won by ${(score.target ?? 0) - score.runs - 1} run${(score.target ?? 0) - score.runs - 1 !== 1 ? 's' : ''}`
    : 'Match in progress';

  // 1st inning team = bowlingTeam (they batted first), 2nd inning = battingTeam
  const team1 = score.bowlingTeam;
  const team2 = score.battingTeam;
  const team1Score = score.target ? `${score.target - 1}` : '—';
  const team2Score = `${score.runs}/${score.wickets}`;
  const team2Overs = `${score.overs}`;

  async function downloadReport() {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const filename = `match-report-${matchTitle.replace(/\s+/g, '-').toLowerCase()}.xlsx`;

    // ── Sheet 1: Match Overview ──
    const overviewData = [
      ['MATCH REPORT', ''],
      ['Generated', new Date().toLocaleString()],
      [''],
      ['Match', matchTitle],
      ['Venue', matchVenue || '—'],
      ['Format', score.matchType],
      ['Toss', score.tossInfo || '—'],
      [''],
      ['RESULT', ''],
      ['Winner', winner || 'Match in progress'],
      ['Result', resultText],
      [''],
      ['SCORECARD', ''],
      ['', 'Team', 'Score', 'Overs'],
      ['1st Innings', team1, team1Score, `${score.totalOvers}`],
      ['2nd Innings', team2, team2Score, `${team2Overs}/${score.totalOvers}`],
      [''],
      ['KEY STATS', ''],
      ['Current Run Rate (CRR)', score.crr],
      ['Required Run Rate (RRR)', score.rrr > 0 ? score.rrr : '—'],
      ['Target', score.target ?? '—'],
      ['Last Partnership', `${score.partnership} runs (${score.partnershipBalls} balls)`],
      ['Last Wicket', score.lastWicket || '—'],
      ['Last Balls', score.lastBalls.slice(-6).join(', ') || '—'],
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(overviewData);
    ws1['!cols'] = [{ wch: 28 }, { wch: 30 }, { wch: 16 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Overview');

    // ── Sheet 2: Batting ──
    const batters = [
      { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, onStrike: true },
      { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, onStrike: false },
    ].filter(b => b.name);

    const battingData = [
      ['BATTING SCORECARD', '', '', '', '', ''],
      ['Batter', 'Runs', 'Balls', '4s', '6s', 'Strike Rate'],
      ...batters.map(b => [
        b.name + (b.onStrike ? ' *' : ''),
        b.runs,
        b.balls,
        b.fours,
        b.sixes,
        parseFloat(sr(b.runs, b.balls)),
      ]),
    ];
    const ws2 = XLSX.utils.aoa_to_sheet(battingData);
    ws2['!cols'] = [{ wch: 24 }, { wch: 8 }, { wch: 8 }, { wch: 6 }, { wch: 6 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws2, 'Batting');

    // ── Sheet 3: Bowling ──
    const bowlingData = [
      ['BOWLING SCORECARD', '', '', '', ''],
      ['Bowler', 'Overs', 'Runs', 'Wickets', 'Economy'],
      score.bowlerName
        ? [score.bowlerName, score.bowlerOvers, score.bowlerRuns, score.bowlerWickets, parseFloat(economy(score.bowlerRuns, score.bowlerOvers))]
        : ['No bowler data', '', '', '', ''],
    ];
    const ws3 = XLSX.utils.aoa_to_sheet(bowlingData);
    ws3['!cols'] = [{ wch: 24 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Bowling');

    // ── Sheet 4: Ball by Ball ──
    const ballData = [
      ['BALL BY BALL (Last Over)', ''],
      ['Ball #', 'Result'],
      ...score.lastBalls.slice(-6).map((b, i) => [i + 1, b]),
    ];
    const ws4 = XLSX.utils.aoa_to_sheet(ballData);
    ws4['!cols'] = [{ wch: 10 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Last Over');

    XLSX.writeFile(wb, filename);
  }

  async function shareWhatsAppPoster() {
    if (posterBusy) return;
    setPosterBusy(true);
    try {
      const parts = matchTitle.split(/\s+vs\.?\s+/i);
      const teamA = parts[0] || score.bowlingTeam || 'Team A';
      const teamB = parts[1] || score.battingTeam || 'Team B';
      const blob = await renderMatchPosterBlob({
        matchTitle,
        matchVenue,
        score,
        teamA,
        teamB,
        matchEnded: Boolean(winner || score.matchOver),
      });
      try {
        const text = buildWhatsAppMatchText({
          matchTitle,
          matchVenue,
          score,
          teamA,
          teamB,
          watchUrl: typeof window !== 'undefined' ? window.location.href : '',
          matchEnded: Boolean(winner || score.matchOver),
        });
        await navigator.clipboard.writeText(text);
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
  }

  return (
    <div className="w-full bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-[var(--gc-border)]">
        <div className="flex items-center gap-2">

          <span
            className="text-[var(--gc-text)] text-[16px] leading-none"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
          >
            Match Report
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={posterBusy}
            onClick={shareWhatsAppPoster}
            className="flex items-center gap-1.5 border border-[var(--gc-green)]/45 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] hover:brightness-110 font-bold text-xs px-3.5 py-2 rounded-xl transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {posterBusy ? 'Creating…' : 'WhatsApp Poster'}
          </button>
          <button
            onClick={downloadReport}
            className="flex items-center gap-1.5 bg-[var(--gc-ochre)] hover:brightness-110 text-[#2e2410] font-bold text-xs px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            Download Excel
          </button>
        </div>
      </div>

      {/* Report content */}
      <div className="p-5 flex flex-col gap-5">

        {/* Match title */}
        <div>
          <h1
            className="text-[var(--gc-ochre-ink)] leading-none"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 26, letterSpacing: '.01em' }}
          >
            {matchTitle}
          </h1>
          <p className="text-[var(--gc-text-3)] text-xs mt-1">
            {matchVenue && `${matchVenue} · `}{score.matchType} · {score.tossInfo || 'Toss info not available'}
          </p>
        </div>

        {/* Result banner */}
        {winner && (
          <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)] rounded-xl px-4 py-3 flex flex-col gap-0.5">
            <span
              className="text-[var(--gc-ochre-ink)] leading-none"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 26 }}
            >
              🏆 {winner}
            </span>
            <span className="text-[var(--gc-text-2)] text-sm">{resultText}</span>
          </div>
        )}

        {/* Scorecard summary */}
        <div className="grid grid-cols-2 gap-3">
          {/* Team 1 — batted first */}
          <div className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl p-4">
            <p className="text-[var(--gc-text-3)] text-xs mb-1">1st Innings</p>
            <p className="text-[var(--gc-text-2)] font-bold text-sm">{team1}</p>
            <p
              className="text-[var(--gc-text)] tabular-nums"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30 }}
            >
              {team1Score}
            </p>
            <p className="text-[var(--gc-text-3)] text-xs mt-1">{score.totalOvers} overs</p>
          </div>
          {/* Team 2 — chasing */}
          <div className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl p-4">
            <p className="text-[var(--gc-text-3)] text-xs mb-1">2nd Innings</p>
            <p className="text-[var(--gc-text-2)] font-bold text-sm">{team2}</p>
            <p
              className="text-[var(--gc-text)] tabular-nums"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30 }}
            >
              {team2Score}
            </p>
            <p className="text-[var(--gc-text-3)] text-xs mt-1">{team2Overs}/{score.totalOvers} overs</p>
          </div>
        </div>

        {/* Key stats */}
        <div>
          <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest mb-2">Key Stats</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { val: score.crr.toFixed(2), lbl: 'CRR' },
              { val: score.target ? `${score.target}` : '—', lbl: 'Target' },
              { val: `${score.partnership}(${score.partnershipBalls})`, lbl: 'Last Partnership' },
              { val: score.lastWicket || '—', lbl: 'Last Wicket', small: true },
            ].map((s) => (
              <div key={s.lbl} className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl p-3 text-center">
                <p
                  className={`font-black text-[var(--gc-text)] leading-tight ${s.small ? 'text-xs pt-1' : 'text-xl'}`}
                  style={s.small ? undefined : { fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                >
                  {s.val}
                </p>
                <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider mt-1">{s.lbl}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Batters */}
        <div>
          <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest mb-2">Batters (2nd Innings)</p>
          <div className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[var(--gc-border)]">
                  {['Batter', 'R', 'B', '4s', '6s', 'SR'].map((h) => (
                    <th key={h} className="text-left text-[10px] text-[var(--gc-text-3)] uppercase tracking-wider px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, onStrike: true },
                  { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, onStrike: false },
                ].filter(b => b.name).map((b) => (
                  <tr key={b.name} className="border-b border-[var(--gc-border)]/40 last:border-0">
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text)] font-semibold">
                      {b.name}{b.onStrike && <span className="text-[var(--gc-green-ink)] ml-1 text-xs">*</span>}
                    </td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text)] font-bold">{b.runs}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text-2)]">{b.balls}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-green-ink)]">{b.fours}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-plum-ink)]">{b.sixes}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-ochre-ink)] font-bold">{sr(b.runs, b.balls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bowler */}
        <div>
          <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest mb-2">Current Bowler</p>
          <div className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[var(--gc-border)]">
                  {['Bowler', 'O', 'R', 'W', 'Econ'].map((h) => (
                    <th key={h} className="text-left text-[10px] text-[var(--gc-text-3)] uppercase tracking-wider px-3 py-2">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {score.bowlerName ? (
                  <tr>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text)] font-semibold">{score.bowlerName}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text-2)]">{score.bowlerOvers}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-text-2)]">{score.bowlerRuns}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-maroon-ink)] font-bold">{score.bowlerWickets}</td>
                    <td className="px-3 py-2.5 text-sm text-[var(--gc-ochre-ink)] font-bold">{economy(score.bowlerRuns, score.bowlerOvers)}</td>
                  </tr>
                ) : (
                  <tr><td colSpan={5} className="px-3 py-3 text-[var(--gc-text-3)] text-xs text-center">No bowler data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Last 6 balls */}
        {score.lastBalls.length > 0 && (
          <div>
            <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest mb-2">Last Balls</p>
            <div className="flex gap-2 flex-wrap">
              {score.lastBalls.slice(-6).map((b, i) => {
                const color =
                  b === '6' ? 'gc-ball--6' :
                  b === '4' ? 'gc-ball--4' :
                  b === 'W' ? 'gc-ball--W' :
                  b === 'WD' ? 'gc-ball--WD' :
                  b === 'NB' ? 'bg-[var(--gc-rust)] text-[var(--gc-text)]' :
                  'gc-ball--0';
                return (
                  <span key={i} className={`w-9 h-9 rounded-full text-xs font-black flex items-center justify-center ${color}`}>{b}</span>
                );
              })}
            </div>
          </div>
        )}

        {/* Match summary text */}
        <div className="bg-[var(--gc-sunken)] border border-[var(--gc-border)] rounded-xl px-4 py-3">
          <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest mb-1">Match Summary</p>
          <p className="text-[var(--gc-text-2)] text-sm leading-relaxed">
            {team1} scored <span className="text-[var(--gc-text)] font-bold">{team1Score}</span> in {score.totalOvers} overs.{' '}
            {team2} {chaseWon
              ? <>chased down the target of <span className="text-[var(--gc-text)] font-bold">{score.target}</span> with <span className="text-[var(--gc-green-ink)] font-bold">{10 - score.wickets} wickets</span> and <span className="text-[var(--gc-green-ink)] font-bold">{Math.round((score.totalOvers - score.overs) * 6)} balls</span> to spare.</>
              : defenceWon
              ? <>were bowled out for <span className="text-[var(--gc-text)] font-bold">{score.runs}</span>, falling <span className="text-[var(--gc-live-ink)] font-bold">{(score.target ?? 0) - score.runs - 1} runs</span> short of the target.</>
              : <>are currently batting.</>
            }
            {score.lastWicket && <> Last wicket: <span className="text-[var(--gc-live-ink)] font-semibold">{score.lastWicket}</span>.</>}
          </p>
        </div>

      </div>
    </div>
  );
}
