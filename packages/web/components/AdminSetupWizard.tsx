'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import PlayerSheet, { MAX_TEAM_PLAYERS } from './PlayerSheet';

interface Tournament {
  id: string;
  name: string;
  sponsor?: string | null;
  status: string;
}

interface Team {
  id: string;
  name: string;
  captain: string;
  logo_url?: string | null;
  squad: string[];
}

interface CreatedMatch {
  id: string;
  title: string;
  team_home?: string;
  team_away?: string;
}

interface Props {
  token: string | null;
  onMatchCreated: (match: CreatedMatch) => void;
  onOpenAds: (matchId: string) => void;
  onScoreMyself: (matchId: string) => void;
}

type Step = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: { num: Step; label: string }[] = [
  { num: 1, label: 'Type' },
  { num: 2, label: 'Teams' },
  { num: 3, label: 'Match' },
  { num: 4, label: 'Ads' },
  { num: 5, label: 'Scorer' },
];

export default function AdminSetupWizard({
  token,
  onMatchCreated,
  onOpenAds,
  onScoreMyself,
}: Props) {
  const [step, setStep] = useState<Step>(1);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Data from backend
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Step 1: Match type
  const [matchMode, setMatchMode] = useState<'normal' | 'tournament'>('normal');
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [tName, setTName] = useState('');
  const [tSponsor, setTSponsor] = useState('');
  const [tStatus, setTStatus] = useState<'upcoming' | 'live' | 'completed'>('upcoming');
  const [savingTournament, setSavingTournament] = useState(false);

  // Step 2: Add or edit team with sheet (max 11)
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamCaptain, setTeamCaptain] = useState('');
  const [teamPlayers, setTeamPlayers] = useState<string[]>(['', '', '']);
  const [savingTeam, setSavingTeam] = useState(false);

  // Step 3: Create match by picking Captain
  const [homeTeamId, setHomeTeamId] = useState('');
  const [awayTeamId, setAwayTeamId] = useState('');
  const [matchVenue, setMatchVenue] = useState('');
  const [matchDate, setMatchDate] = useState('');
  const [matchStatus, setMatchStatus] = useState<'upcoming' | 'live' | 'completed'>('upcoming');
  const [customTitle, setCustomTitle] = useState('');
  const [creatingMatch, setCreatingMatch] = useState(false);
  const [createdMatch, setCreatedMatch] = useState<CreatedMatch | null>(null);

  // Step 5: Scorer choice
  const [scorerChoice, setScorerChoice] = useState<'self' | 'assign' | null>(null);
  const [scorerName, setScorerName] = useState('');
  const [scorerEmail, setScorerEmail] = useState('');
  const [invitingScorer, setInvitingScorer] = useState(false);
  const [inviteCopy, setInviteCopy] = useState('');

  async function refreshLookups() {
    setLoadingData(true);
    try {
      const [tList, teamList] = await Promise.all([
        apiFetch('/api/admin/tournaments', { cache: 'no-store' }, token || undefined).catch(() => []),
        apiFetch('/api/admin/teams', { cache: 'no-store' }, token || undefined).catch(() => []),
      ]);
      if (Array.isArray(tList)) setTournaments(tList);
      if (Array.isArray(teamList)) setTeams(teamList);
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    refreshLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const homeTeam = teams.find((t) => t.id === homeTeamId) || null;
  const awayTeam = teams.find((t) => t.id === awayTeamId) || null;
  const selectedTournament = tournaments.find((t) => t.id === selectedTournamentId) || null;

  async function handleSaveTournament() {
    setError('');
    setNotice('');
    if (!tName.trim()) {
      setError('Enter a tournament name first.');
      return;
    }
    setSavingTournament(true);
    try {
      const created = await apiFetch(
        '/api/admin/tournaments',
        {
          method: 'POST',
          body: JSON.stringify({
            name: tName.trim(),
            sponsor: tSponsor.trim() || undefined,
            status: tStatus,
          }),
        },
        token || undefined
      );
      setTournaments((prev) => [created, ...prev]);
      setSelectedTournamentId(created.id);
      setTName('');
      setTSponsor('');
      setNotice(`Tournament "${created.name}" ready.`);
      setStep(2);
    } catch (e: any) {
      setError(e?.message || 'Could not save tournament.');
    } finally {
      setSavingTournament(false);
    }
  }

  function startEditTeam(t: Team) {
    setError('');
    setNotice('');
    setEditingTeamId(t.id);
    setTeamName(t.name || '');
    setTeamCaptain(t.captain || '');
    const existing = Array.isArray(t.squad) ? t.squad.slice(0, MAX_TEAM_PLAYERS) : [];
    setTeamPlayers(existing.length > 0 ? existing : ['', '', '']);
  }

  function cancelEditTeam() {
    setEditingTeamId(null);
    setTeamName('');
    setTeamCaptain('');
    setTeamPlayers(['', '', '']);
    setError('');
  }

  async function handleSaveTeam() {
    setError('');
    setNotice('');
    const cleanedName = teamName.trim();
    const cleanedSquad = teamPlayers
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, MAX_TEAM_PLAYERS);
    const cleanedCaptain = teamCaptain.trim() || cleanedSquad[0] || '';

    if (!cleanedName) {
      setError('Enter a team name.');
      return;
    }
    if (!cleanedCaptain) {
      setError('Mark a captain (tap C next to a player) or type the captain name.');
      return;
    }
    const finalSquad =
      !cleanedSquad.includes(cleanedCaptain) && cleanedSquad.length < MAX_TEAM_PLAYERS
        ? [cleanedCaptain, ...cleanedSquad]
        : cleanedSquad;

    setSavingTeam(true);
    try {
      if (editingTeamId) {
        const updated = await apiFetch(
          `/api/admin/teams/${editingTeamId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: cleanedName,
              captain: cleanedCaptain,
              squad: finalSquad,
            }),
          },
          token || undefined
        );
        setTeams((prev) => prev.map((t) => (t.id === editingTeamId ? updated : t)));
        cancelEditTeam();
        setNotice(`Updated "${updated.name}" (Captain: ${updated.captain}, ${finalSquad.length} players).`);
      } else {
        const saved = await apiFetch(
          '/api/admin/teams',
          {
            method: 'POST',
            body: JSON.stringify({
              name: cleanedName,
              captain: cleanedCaptain,
              squad: finalSquad,
            }),
          },
          token || undefined
        );
        setTeams((prev) => [saved, ...prev]);
        setTeamName('');
        setTeamCaptain('');
        setTeamPlayers(['', '', '']);
        if (!homeTeamId) setHomeTeamId(saved.id);
        else if (!awayTeamId && saved.id !== homeTeamId) setAwayTeamId(saved.id);
        setNotice(`Saved "${saved.name}" (Captain: ${saved.captain}, ${finalSquad.length} players).`);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not save team.');
    } finally {
      setSavingTeam(false);
    }
  }

  async function handleCreateMatch() {
    setError('');
    setNotice('');
    if (!homeTeam || !awayTeam) {
      setError('Pick both team captains so both teams and their players are assigned.');
      return;
    }
    if (homeTeam.id === awayTeam.id) {
      setError('Select two different captains / teams.');
      return;
    }
    const baseTitle = customTitle.trim() || `${homeTeam.name} vs ${awayTeam.name}`;
    const fullTitle =
      matchMode === 'tournament' && selectedTournament
        ? `${baseTitle} - ${selectedTournament.name}`
        : baseTitle;

    setCreatingMatch(true);
    try {
      const created = await apiFetch(
        '/api/matches',
        {
          method: 'POST',
          body: JSON.stringify({
            title: fullTitle,
            venue: matchVenue.trim(),
            match_date: matchDate || null,
            status: matchStatus,
          }),
        },
        token || undefined
      );
      // Auto-assign both captains' full squads (up to 11 players each) to the match.
      await apiFetch(
        `/api/matches/${created.id}/squad`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            home_squad: (homeTeam.squad || []).slice(0, MAX_TEAM_PLAYERS),
            away_squad: (awayTeam.squad || []).slice(0, MAX_TEAM_PLAYERS),
          }),
        },
        token || undefined
      ).catch(() => {});

      const matchObj: CreatedMatch = {
        id: created.id,
        title: created.title || fullTitle,
        team_home: homeTeam.name,
        team_away: awayTeam.name,
      };
      setCreatedMatch(matchObj);
      onMatchCreated(matchObj);
      setNotice(`Match created with ${homeTeam.captain}'s and ${awayTeam.captain}'s squads auto-assigned.`);
      setStep(4);
    } catch (e: any) {
      setError(e?.message || 'Could not create match.');
    } finally {
      setCreatingMatch(false);
    }
  }

  async function handleAssignScorer() {
    if (!createdMatch) return;
    setError('');
    setNotice('');
    setInviteCopy('');
    if (!scorerName.trim() || !scorerEmail.trim()) {
      setError('Enter the scorer name and email.');
      return;
    }
    setInvitingScorer(true);
    try {
      const res = await apiFetch(
        '/api/admin/scorers',
        {
          method: 'POST',
          body: JSON.stringify({
            name: scorerName.trim(),
            email: scorerEmail.trim(),
            role: 'scorer',
            match_id: createdMatch.id,
          }),
        },
        token || undefined
      );
      const emailSent = res?.email_status?.sent;
      if (emailSent) {
        setNotice(`Scorer invite sent to ${scorerEmail.trim()}.`);
      } else {
        setNotice('Scorer assigned. Email sending is not configured, so share this invite directly:');
        setInviteCopy(
          `You are assigned as scorer for ${createdMatch.title} on Gullycast.\nLog in with ${scorerEmail.trim()} to start scoring.`
        );
      }
      setScorerName('');
      setScorerEmail('');
    } catch (e: any) {
      setError(e?.message || 'Could not assign scorer.');
    } finally {
      setInvitingScorer(false);
    }
  }

  function resetWizard() {
    setStep(1);
    setMatchMode('normal');
    setSelectedTournamentId('');
    setCustomTitle('');
    setMatchVenue('');
    setMatchDate('');
    setCreatedMatch(null);
    setScorerChoice(null);
    setInviteCopy('');
    setError('');
    setNotice('');
  }

  return (
    <AdminCard
      title="Match Setup Flow"
      action={
        <button
          type="button"
          onClick={resetWizard}
          className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
        >
          Start over
        </button>
      }
    >
      {/* Clean hairline underline stepper bar */}
      <div className="grid grid-cols-5 border-b border-[var(--gc-border)] -mx-4 px-4 sm:-mx-6 sm:px-6">
        {STEP_LABELS.map((s) => {
          const active = step === s.num;
          const done = step > s.num;
          const clickable = s.num <= step || (s.num <= 3 && !createdMatch);
          return (
            <button
              key={s.num}
              type="button"
              disabled={!clickable}
              onClick={() => {
                if (clickable) setStep(s.num);
              }}
              className={`relative flex items-center justify-center gap-1.5 min-h-[44px] px-1 text-[12px] sm:text-[13px] transition-colors disabled:cursor-default ${
                active
                  ? 'text-[var(--gc-text)] font-semibold'
                  : done
                  ? 'text-[var(--gc-green-ink)] font-medium hover:text-[var(--gc-text)]'
                  : 'text-[var(--gc-text-3)] font-medium'
              }`}
            >
              <span className="tabular-nums text-[11px] sm:text-[12px]">
                {done ? '✓' : `${s.num}.`}
              </span>
              <span className="truncate">{s.label}</span>
              {active && (
                <span
                  className="absolute bottom-0 inset-x-1 sm:inset-x-3 h-[2px] bg-[var(--gc-ochre)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="px-3.5 py-2.5 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-xs">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-3.5 py-2.5 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-xs">
          {error}
        </div>
      )}

      {/* STEP 1: Tournament or Normal Match */}
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMatchMode('normal')}
              className={`p-4 rounded-xl border text-left transition-all ${
                matchMode === 'normal'
                  ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-text)]'
                  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              <p className="text-sm font-bold">Normal Match</p>
              <p className="text-xs text-[var(--gc-text-3)] mt-1">
                Quick single match — skip tournament details.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setMatchMode('tournament')}
              className={`p-4 rounded-xl border text-left transition-all ${
                matchMode === 'tournament'
                  ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-text)]'
                  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              <p className="text-sm font-bold">Tournament</p>
              <p className="text-xs text-[var(--gc-text-3)] mt-1">
                Pick or create a tournament with sponsor and status.
              </p>
            </button>
          </div>

          {matchMode === 'tournament' && (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-4">
              {tournaments.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">
                    Use existing tournament
                  </label>
                  <select
                    className={selectCls}
                    value={selectedTournamentId}
                    onChange={(e) => setSelectedTournamentId(e.target.value)}
                  >
                    <option value="">-- Or create a new one below --</option>
                    {tournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}{t.sponsor ? ` · ${t.sponsor}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!selectedTournamentId && (
                <div className="flex flex-col gap-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">
                    New tournament details
                  </p>
                  <input
                    className={inputCls}
                    placeholder="Tournament name (e.g. Andheri Premier League)"
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                  />
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <input
                      className={inputCls}
                      placeholder="Sponsor (optional)"
                      value={tSponsor}
                      onChange={(e) => setTSponsor(e.target.value)}
                    />
                    <select
                      className={selectCls}
                      value={tStatus}
                      onChange={(e) => setTStatus(e.target.value as any)}
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            {matchMode === 'tournament' && !selectedTournamentId ? (
              <button
                type="button"
                disabled={savingTournament || !tName.trim()}
                onClick={handleSaveTournament}
                className="px-5 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90 disabled:opacity-40"
              >
                {savingTournament ? 'Saving…' : 'Save Tournament & Next →'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setStep(2);
                }}
                className="px-5 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90"
              >
                Next: Teams & Players →
              </button>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Teams & Players Sheet (max 11, NO commas) */}
      {step === 2 && (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--gc-text)]">
                {editingTeamId
                  ? `Edit team (${teamName.trim() || 'Selected'})`
                  : `Add a team (row-by-row sheet, max ${MAX_TEAM_PLAYERS} players)`}
              </p>
              {editingTeamId && (
                <button
                  type="button"
                  onClick={cancelEditTeam}
                  className="text-[11px] font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-text)]"
                >
                  Cancel
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                className={inputCls}
                placeholder="Team name (e.g. Royal Challengers)"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
              />
              <input
                className={inputCls}
                placeholder="Captain name (or tap C in sheet)"
                value={teamCaptain}
                onChange={(e) => setTeamCaptain(e.target.value)}
              />
            </div>

            <PlayerSheet
              label="Players Sheet"
              accent="ochre"
              players={teamPlayers}
              onChange={setTeamPlayers}
              captain={teamCaptain}
              onCaptainChange={setTeamCaptain}
              maxPlayers={MAX_TEAM_PLAYERS}
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingTeam || !teamName.trim()}
                onClick={handleSaveTeam}
                className="flex-1 py-2.5 rounded-xl bg-[var(--gc-green)] text-[var(--gc-text)] font-bold text-sm hover:brightness-110 disabled:opacity-40"
              >
                {savingTeam
                  ? editingTeamId
                    ? 'Updating team…'
                    : 'Saving team…'
                  : editingTeamId
                    ? 'Save Team Changes'
                    : '+ Save Team to Roster'}
              </button>
              {editingTeamId && (
                <button
                  type="button"
                  onClick={cancelEditTeam}
                  className="px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)]/60 text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)]">
                Saved teams ({teams.length}) · tap to edit
              </span>
              {loadingData && (
                <span className="text-[11px] text-[var(--gc-text-3)]">Loading…</span>
              )}
            </div>
            {teams.length === 0 ? (
              <p className="text-xs text-[var(--gc-text-3)] py-2">
                Add at least 2 teams above so you can pick their captains in the next step.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {teams.map((t) => {
                  const isEditing = editingTeamId === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => startEditTeam(t)}
                      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isEditing
                          ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)]/60'
                          : 'border-[var(--gc-border)] bg-[var(--gc-bg)]/60 hover:border-[var(--gc-ochre)]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--gc-text)] truncate">{t.name}</p>
                        <p className="text-[11px] text-[var(--gc-ochre-ink)] truncate">
                          Capt: {t.captain || '—'} · {(t.squad || []).length} players
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditTeam(t);
                        }}
                        className={`shrink-0 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                          isEditing
                            ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre)] text-[var(--gc-bg)]'
                            : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)]'
                        }`}
                      >
                        {isEditing ? 'Editing' : 'Edit'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] text-xs font-semibold hover:text-[var(--gc-text)]"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={teams.length < 2}
              onClick={() => {
                setError('');
                if (!homeTeamId && teams[0]) setHomeTeamId(teams[0].id);
                if (!awayTeamId && teams[1]) setAwayTeamId(teams[1].id);
                setStep(3);
              }}
              className="px-5 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90 disabled:opacity-40"
            >
              Next: Create Match →
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Create Match by Captain */}
      {step === 3 && (
        <div className="flex flex-col gap-4">
          <p className="text-xs text-[var(--gc-text-2)]">
            Select each team&apos;s <strong>captain</strong> — their full squad is automatically assigned to this match.
          </p>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-green-ink)]">
                Home Team Captain
              </label>
              <select
                className={selectCls}
                value={homeTeamId}
                onChange={(e) => setHomeTeamId(e.target.value)}
              >
                <option value="">-- Pick Captain --</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={t.id === awayTeamId}>
                    {t.captain || 'No captain'} ({t.name})
                  </option>
                ))}
              </select>
              {homeTeam && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {(homeTeam.squad || []).slice(0, MAX_TEAM_PLAYERS).map((p, i) => (
                    <span
                      key={i}
                      className={`text-[10px] px-2 py-0.5 rounded-md border ${
                        p === homeTeam.captain
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)] font-bold'
                          : 'bg-[var(--gc-bg)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      {p}{p === homeTeam.captain ? ' (C)' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gc-slate-ink)]">
                Away Team Captain
              </label>
              <select
                className={selectCls}
                value={awayTeamId}
                onChange={(e) => setAwayTeamId(e.target.value)}
              >
                <option value="">-- Pick Captain --</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id} disabled={t.id === homeTeamId}>
                    {t.captain || 'No captain'} ({t.name})
                  </option>
                ))}
              </select>
              {awayTeam && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {(awayTeam.squad || []).slice(0, MAX_TEAM_PLAYERS).map((p, i) => (
                    <span
                      key={i}
                      className={`text-[10px] px-2 py-0.5 rounded-md border ${
                        p === awayTeam.captain
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)] font-bold'
                          : 'bg-[var(--gc-bg)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      {p}{p === awayTeam.captain ? ' (C)' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              className={inputCls}
              placeholder={
                homeTeam && awayTeam
                  ? `Title (default: ${homeTeam.name} vs ${awayTeam.name})`
                  : 'Custom match title (optional)'
              }
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
            />
            <input
              className={inputCls}
              placeholder="Venue / ground"
              value={matchVenue}
              onChange={(e) => setMatchVenue(e.target.value)}
            />
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Date &amp; Time</span>
              <input
                type="datetime-local"
                className={`${inputCls} gc-datetime-input`}
                value={matchDate}
                onChange={(e) => setMatchDate(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Status</span>
              <select
                className={selectCls}
                value={matchStatus}
                onChange={(e) => setMatchStatus(e.target.value as any)}
              >
                <option value="upcoming">Upcoming</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] text-xs font-semibold hover:text-[var(--gc-text)]"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={creatingMatch || !homeTeam || !awayTeam}
              onClick={handleCreateMatch}
              className="px-5 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90 disabled:opacity-40"
            >
              {creatingMatch ? 'Creating Match…' : 'Create Match & Next →'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Ads (Optional / Skippable) */}
      {step === 4 && createdMatch && (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-4 flex flex-col gap-2">
            <p className="text-sm font-bold text-[var(--gc-text)]">Run sponsor ads for this match?</p>
            <p className="text-xs text-[var(--gc-text-2)]">
              Match <strong>{createdMatch.title}</strong> is ready. You can set up ads now or skip straight to choosing a scorer.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onOpenAds(createdMatch.id)}
              className="py-3 px-4 rounded-xl border border-[var(--gc-ochre)]/50 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] font-bold text-sm hover:opacity-90"
            >
              Set up Ads
            </button>
            <button
              type="button"
              onClick={() => setStep(5)}
              className="py-3 px-4 rounded-xl bg-[var(--gc-green)] text-[var(--gc-text)] font-bold text-sm hover:brightness-110"
            >
              Skip Ads → Choose Scorer
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Scorer choice (Assign a scorer OR Score myself) */}
      {step === 5 && createdMatch && (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-semibold text-[var(--gc-text)]">
            Who will score <span className="text-[var(--gc-ochre-ink)]">{createdMatch.title}</span>?
          </p>

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setScorerChoice('self');
                onScoreMyself(createdMatch.id);
              }}
              className="p-4 rounded-xl border border-[var(--gc-green)] bg-[var(--gc-green-tint)] text-left hover:brightness-110 transition-all"
            >
              <p className="text-sm font-bold text-[var(--gc-green-ink)]">I&apos;ll Score Myself</p>
              <p className="text-xs text-[var(--gc-text-2)] mt-1">
                Open live ball-by-ball scoring right away with both squads ready.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setScorerChoice('assign')}
              className={`p-4 rounded-xl border text-left transition-all ${
                scorerChoice === 'assign'
                  ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] hover:border-[var(--gc-ochre)]/60'
              }`}
            >
              <p className="text-sm font-bold text-[var(--gc-text)]">Assign a Scorer</p>
              <p className="text-xs text-[var(--gc-text-2)] mt-1">
                Invite someone by email to score only this match.
              </p>
            </button>
          </div>

          {scorerChoice === 'assign' && (
            <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-4 flex flex-col gap-3">
              <div className="grid sm:grid-cols-2 gap-2.5">
                <input
                  className={inputCls}
                  placeholder="Scorer name"
                  value={scorerName}
                  onChange={(e) => setScorerName(e.target.value)}
                />
                <input
                  className={inputCls}
                  type="email"
                  placeholder="Scorer email"
                  value={scorerEmail}
                  onChange={(e) => setScorerEmail(e.target.value)}
                />
              </div>
              <button
                type="button"
                disabled={invitingScorer || !scorerName.trim() || !scorerEmail.trim()}
                onClick={handleAssignScorer}
                className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90 disabled:opacity-40"
              >
                {invitingScorer ? 'Assigning…' : 'Assign Scorer'}
              </button>
              {inviteCopy && (
                <pre className="whitespace-pre-wrap break-words rounded-lg border border-[var(--gc-border)] bg-[var(--gc-bg)] p-3 text-xs text-[var(--gc-text-2)] font-sans">
                  {inviteCopy}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </AdminCard>
  );
}
