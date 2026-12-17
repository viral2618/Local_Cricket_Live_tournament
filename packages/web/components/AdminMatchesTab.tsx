'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import { teamColor, teamInitials } from './Photo';
import { PitchLoader } from './Ui';
import SquadEditor from './SquadEditor';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  streaming_enabled: boolean;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
  squad_home?: string[];
  squad_away?: string[];
  total_overs?: number;
  match_type?: string;
  max_wickets?: number;
  last_man_bats?: boolean;
  tournament_id?: string | null;
}

interface SavedTeam {
  id: string;
  name: string;
  captain?: string;
  logo_url?: string;
  squad?: string[];
}

interface SavedTurf {
  id: string;
  name: string;
  address?: string;
}

interface SavedTournament {
  id: string;
  name: string;
  status?: string;
}

interface Props {
  matches: Match[];
  activeMatchId?: string;
  loading: boolean;
  token: string | null;
  onSelectActive?: (id: string) => void;
  onMatchCreated?: (match: Match) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
  onUpdateStatus: (id: string, status: string) => void;
  onToggleStreaming: (id: string, current: boolean) => void;
  onDeleteMatch: (id: string) => void;
  onGoToStreams: (matchId: string) => void;
  onGoToScore?: (matchId: string) => void;
  onCopyObs?: (matchId: string) => void;
}

const MATCH_TEMPLATES = [
  { id: 'box6', label: '6v6 Box · 8 Overs', total_overs: 8, match_type: 'box', max_wickets: 5, last_man_bats: true },
  { id: 'turf8', label: '8v8 Turf · 10 Overs', total_overs: 10, match_type: 'turf', max_wickets: 7, last_man_bats: true },
  { id: 't20', label: 'Full XI · 20 Overs', total_overs: 20, match_type: 'ground', max_wickets: 10, last_man_bats: false },
];

const STATUS_STYLE: Record<string, string> = {
  live: 'border-[var(--gc-live)]/30 text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)]',
  upcoming: 'border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] bg-[var(--gc-ochre-tint)]',
  completed: 'border-[var(--gc-border)] text-[var(--gc-text-2)] bg-[var(--gc-glass-field)]',
};

function MiniCover({ homeName, awayName, homeSrc, awaySrc }: { homeName: string; awayName: string; homeSrc?: string; awaySrc?: string }) {
  const hc = teamColor(homeName || 'Home');
  const ac = teamColor(awayName || 'Away');
  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)]" style={{ aspectRatio: '16 / 9', maxHeight: '160px' }}>
      <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(135deg, ${hc}2b, transparent 76%)`, clipPath: 'polygon(0 0, 56% 0, 44% 100%, 0 100%)' }}>
        <span className="absolute inset-y-0 left-0 w-[58%] flex items-center justify-center">
          {homeSrc ? <img src={homeSrc} alt="" className="h-full w-full object-contain p-2" /> : <span className="font-anton" style={{ fontSize: 44, lineHeight: 1, color: hc, opacity: 0.92 }}>{teamInitials(homeName || 'Home')}</span>}
        </span>
      </div>
      <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(225deg, ${ac}2b, transparent 76%)`, clipPath: 'polygon(56% 0, 100% 0, 100% 100%, 44% 100%)' }}>
        <span className="absolute inset-y-0 right-0 w-[58%] flex items-center justify-center">
          {awaySrc ? <img src={awaySrc} alt="" className="h-full w-full object-contain p-2" /> : <span className="font-anton" style={{ fontSize: 44, lineHeight: 1, color: ac, opacity: 0.92 }}>{teamInitials(awayName || 'Away')}</span>}
        </span>
      </div>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-anton" style={{ fontSize: 16, lineHeight: 1, color: '#f3ece0', textShadow: '0 2px 8px rgba(0,0,0,0.45)' }}>
        V<span style={{ color: '#c2462f' }}>S</span>
      </span>
    </div>
  );
}

export default function AdminMatchesTab({
  matches,
  activeMatchId,
  loading,
  token,
  onSelectActive,
  onMatchCreated,
  onRefresh,
  onUpdateStatus,
  onToggleStreaming,
  onDeleteMatch,
  onGoToStreams,
  onGoToScore,
  onCopyObs,
}: Props) {
  // Saved registry data
  const [savedTeams, setSavedTeams] = useState<SavedTeam[]>([]);
  const [savedTurfs, setSavedTurfs] = useState<SavedTurf[]>([]);
  const [savedTournaments, setSavedTournaments] = useState<SavedTournament[]>([]);

  // Create form state
  const [mTitle, setMTitle] = useState('');
  const [mVenue, setMVenue] = useState('');
  const [mDate, setMDate] = useState('');
  const [mStatus, setMStatus] = useState('upcoming');
  const [mLoading, setMLoading] = useState(false);

  const [mTeamHome, setMTeamHome] = useState('');
  const [mTeamAway, setMTeamAway] = useState('');
  const [mHomeTeamId, setMHomeTeamId] = useState('');
  const [mAwayTeamId, setMAwayTeamId] = useState('');
  const [mLogoHomeUrl, setMLogoHomeUrl] = useState('');
  const [mLogoAwayUrl, setMLogoAwayUrl] = useState('');
  const [mLogoHomeFile, setMLogoHomeFile] = useState<File | null>(null);
  const [mLogoAwayFile, setMLogoAwayFile] = useState<File | null>(null);
  const [mLogoHomePreview, setMLogoHomePreview] = useState('');
  const [mLogoAwayPreview, setMLogoAwayPreview] = useState('');

  // Squads & rules
  const [showSquadStep, setShowSquadStep] = useState(false);
  const [mSquadHome, setMSquadHome] = useState<string[]>([]);
  const [mSquadAway, setMSquadAway] = useState<string[]>([]);
  const [mTournamentId, setMTournamentId] = useState('');
  const [mTotalOvers, setMTotalOvers] = useState(10);
  const [mMatchType, setMMatchType] = useState('turf');
  const [mMaxWickets, setMMaxWickets] = useState(7);
  const [mLastManBats, setMLastManBats] = useState(true);
  const [activeTemplate, setActiveTemplate] = useState('turf8');

  const [logoUploads, setLogoUploads] = useState<Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token) return;
    Promise.all([
      apiFetch('/api/admin/teams', {}, token).catch(() => []),
      apiFetch('/api/turfs', {}, token).catch(() => []),
      apiFetch('/api/admin/tournaments', {}, token).catch(() => []),
    ]).then(([t, tf, tn]) => {
      if (Array.isArray(t)) setSavedTeams(t);
      if (Array.isArray(tf)) setSavedTurfs(tf);
      if (Array.isArray(tn)) setSavedTournaments(tn);
    });
  }, [token]);

  function applyTemplate(tpl: (typeof MATCH_TEMPLATES)[number]) {
    setActiveTemplate(tpl.id);
    setMTotalOvers(tpl.total_overs);
    setMMatchType(tpl.match_type);
    setMMaxWickets(tpl.max_wickets);
    setMLastManBats(tpl.last_man_bats);
  }

  function pickSavedTeam(side: 'home' | 'away', teamId: string) {
    const team = savedTeams.find((t) => t.id === teamId);
    if (side === 'home') {
      setMHomeTeamId(teamId);
      if (team) {
        setMTeamHome(team.name);
        setMLogoHomeUrl(team.logo_url || '');
        setMLogoHomePreview(team.logo_url || '');
        setMLogoHomeFile(null);
        setMSquadHome(Array.isArray(team.squad) ? [...team.squad] : []);
      }
    } else {
      setMAwayTeamId(teamId);
      if (team) {
        setMTeamAway(team.name);
        setMLogoAwayUrl(team.logo_url || '');
        setMLogoAwayPreview(team.logo_url || '');
        setMLogoAwayFile(null);
        setMSquadAway(Array.isArray(team.squad) ? [...team.squad] : []);
      }
    }
  }

  function duplicateMatch(m: Match) {
    setMTitle('');
    setMTeamHome(m.team_home || '');
    setMTeamAway(m.team_away || '');
    setMVenue(m.venue || '');
    setMStatus('upcoming');
    setMLogoHomeUrl(m.team_logo_home || '');
    setMLogoAwayUrl(m.team_logo_away || '');
    setMLogoHomePreview(m.team_logo_home || '');
    setMLogoAwayPreview(m.team_logo_away || '');
    setMSquadHome(Array.isArray(m.squad_home) ? [...m.squad_home] : []);
    setMSquadAway(Array.isArray(m.squad_away) ? [...m.squad_away] : []);
    setMTournamentId(m.tournament_id || '');
    if (m.total_overs) setMTotalOvers(m.total_overs);
    if (m.match_type) setMMatchType(m.match_type);
    if (m.max_wickets) setMMaxWickets(m.max_wickets);
    if (typeof m.last_man_bats === 'boolean') setMLastManBats(m.last_man_bats);
    setMsg(`Pre-filled details from "${m.title}". Adjust anything and click Create Match.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function uploadTeamLogo(matchId: string, side: 'home' | 'away', file: File) {
    setLogoUploads((prev) => ({ ...prev, [matchId]: { ...prev[matchId], uploading: true } }));
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    try {
      const form = new FormData();
      form.append('logo', file);
      const res = await fetch(`${API}/api/matches/upload-team-logo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const preview = URL.createObjectURL(file);
      setLogoUploads((prev) => ({
        ...prev,
        [matchId]: {
          ...prev[matchId],
          uploading: false,
          ...(side === 'home'
            ? { homeTemp: json.temp_public_id, homePreview: preview }
            : { awayTemp: json.temp_public_id, awayPreview: preview }),
        },
      }));
    } catch (e: any) {
      setErr(e.message);
      setLogoUploads((prev) => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false } }));
    }
  }

  async function saveTeamLogos(matchId: string) {
    const lu = logoUploads[matchId];
    if (!lu || (!lu.homeTemp && !lu.awayTemp)) return;
    try {
      await apiFetch(`/api/matches/${matchId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(lu.homeTemp ? { team_logo_home_temp: lu.homeTemp } : {}),
          ...(lu.awayTemp ? { team_logo_away_temp: lu.awayTemp } : {}),
        }),
      }, token || undefined);
      setMsg('Team logos saved!');
      setLogoUploads((prev) => ({ ...prev, [matchId]: { uploading: false } }));
      await onRefresh?.();
    } catch (e: any) { setErr(e.message); }
  }

  async function createMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!mTitle.trim() && (!mTeamHome.trim() || !mTeamAway.trim())) {
      setErr('Enter Home & Away team names (or a custom Match Title).');
      return;
    }
    setMLoading(true); setErr(''); setMsg('');
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      let homeTemp = '';
      let awayTemp = '';
      if (mLogoHomeFile) {
        const form = new FormData();
        form.append('logo', mLogoHomeFile);
        const res = await fetch(`${API}/api/matches/upload-team-logo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const json = await res.json();
        if (res.ok) homeTemp = json.temp_public_id;
      }
      if (mLogoAwayFile) {
        const form = new FormData();
        form.append('logo', mLogoAwayFile);
        const res = await fetch(`${API}/api/matches/upload-team-logo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const json = await res.json();
        if (res.ok) awayTemp = json.temp_public_id;
      }

      const autoTitle = mTeamHome.trim() && mTeamAway.trim() && !mTitle.toLowerCase().includes('vs')
        ? `${mTeamHome.trim()} vs ${mTeamAway.trim()}${mTitle.trim() ? ` — ${mTitle.trim()}` : ''}`
        : mTitle.trim();

      const created = await apiFetch('/api/matches', {
        method: 'POST',
        body: JSON.stringify({
          title: autoTitle,
          venue: mVenue.trim() || 'Local Turf',
          match_date: mDate || null,
          status: mStatus,
          team_home: mTeamHome.trim(),
          team_away: mTeamAway.trim(),
          team_logo_home: !homeTemp && mLogoHomeUrl ? mLogoHomeUrl : undefined,
          team_logo_away: !awayTemp && mLogoAwayUrl ? mLogoAwayUrl : undefined,
          squad_home: mSquadHome,
          squad_away: mSquadAway,
          tournament_id: mTournamentId || null,
          total_overs: mTotalOvers,
          match_type: mMatchType,
          max_wickets: mMaxWickets,
          last_man_bats: mLastManBats,
        }),
      }, token || undefined);

      if (homeTemp || awayTemp) {
        await apiFetch(`/api/matches/${created.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...(homeTemp ? { team_logo_home_temp: homeTemp } : {}),
            ...(awayTemp ? { team_logo_away_temp: awayTemp } : {}),
          }),
        }, token || undefined);
      }

      setMTitle(''); setMVenue(''); setMDate(''); setMStatus('upcoming');
      setMTeamHome(''); setMTeamAway('');
      setMHomeTeamId(''); setMAwayTeamId('');
      setMLogoHomeUrl(''); setMLogoAwayUrl('');
      setMLogoHomeFile(null); setMLogoAwayFile(null);
      setMLogoHomePreview(''); setMLogoAwayPreview('');
      setMSquadHome([]); setMSquadAway([]);
      setShowSquadStep(false);

      await onMatchCreated?.(created);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setMLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {msg && <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">{msg}</div>}
      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      {/* Create New Match Studio Card */}
      <AdminCard
        title="Create New Match"
        action={
          <div className="flex items-center gap-1.5 flex-wrap">
            {MATCH_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  activeTemplate === tpl.id
                    ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/45 text-[var(--gc-ochre-ink)]'
                    : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        }
      >
        <form onSubmit={createMatch} className="flex flex-col gap-4">
          {/* Team Pickers + Custom Names */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2 p-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)]/50">
              <div className="flex items-center justify-between">
                <label className="text-[var(--gc-text-3)] text-[10px] font-semibold uppercase tracking-wider">Home Team</label>
                {savedTeams.length > 0 && (
                  <Link href="/admin/teams" className="text-[11px] text-[var(--gc-ochre-ink)] hover:underline">Manage teams</Link>
                )}
              </div>
              {savedTeams.length > 0 && (
                <select
                  className={selectCls}
                  value={mHomeTeamId}
                  onChange={(e) => pickSavedTeam('home', e.target.value)}
                >
                  <option value="">Pick saved team (snapshots logo & XI)…</option>
                  {savedTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.squad?.length ? `(${t.squad.length} players)` : ''}
                    </option>
                  ))}
                </select>
              )}
              <input className={inputCls} placeholder="Home team name (e.g. Andheri Strikers)" value={mTeamHome} onChange={(e) => setMTeamHome(e.target.value)} />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <div className="w-10 h-10 rounded-xl bg-[var(--gc-surface)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center shrink-0">
                    {mLogoHomePreview ? <img src={mLogoHomePreview} alt="home" className="w-full h-full object-contain p-1" /> : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">Logo</span>}
                  </div>
                  <span className="text-[var(--gc-text-2)] text-xs group-hover:text-[var(--gc-text)]">Upload custom logo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setMLogoHomeFile(f);
                      setMLogoHomePreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                {mSquadHome.length > 0 && (
                  <span className="text-[11px] font-semibold text-[var(--gc-green-ink)] tabular-nums">{mSquadHome.length} players ready</span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 p-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)]/50">
              <div className="flex items-center justify-between">
                <label className="text-[var(--gc-text-3)] text-[10px] font-semibold uppercase tracking-wider">Away Team</label>
                {savedTeams.length === 0 && (
                  <Link href="/admin/teams" className="text-[11px] text-[var(--gc-ochre-ink)] hover:underline">+ Save reusable teams</Link>
                )}
              </div>
              {savedTeams.length > 0 && (
                <select
                  className={selectCls}
                  value={mAwayTeamId}
                  onChange={(e) => pickSavedTeam('away', e.target.value)}
                >
                  <option value="">Pick saved team (snapshots logo & XI)…</option>
                  {savedTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.squad?.length ? `(${t.squad.length} players)` : ''}
                    </option>
                  ))}
                </select>
              )}
              <input className={inputCls} placeholder="Away team name (e.g. Bandra Royals)" value={mTeamAway} onChange={(e) => setMTeamAway(e.target.value)} />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer group">
                  <div className="w-10 h-10 rounded-xl bg-[var(--gc-surface)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center shrink-0">
                    {mLogoAwayPreview ? <img src={mLogoAwayPreview} alt="away" className="w-full h-full object-contain p-1" /> : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">Logo</span>}
                  </div>
                  <span className="text-[var(--gc-text-2)] text-xs group-hover:text-[var(--gc-text)]">Upload custom logo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setMLogoAwayFile(f);
                      setMLogoAwayPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                {mSquadAway.length > 0 && (
                  <span className="text-[11px] font-semibold text-[var(--gc-green-ink)] tabular-nums">{mSquadAway.length} players ready</span>
                )}
              </div>
            </div>
          </div>

          {/* Match Title, Turf Venue, Tournament */}
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              className={inputCls}
              placeholder="Title / Stage (optional, e.g. Final)"
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <input
                className={inputCls}
                list="saved-turfs-datalist"
                placeholder="Venue / Turf name"
                value={mVenue}
                onChange={(e) => setMVenue(e.target.value)}
              />
              <datalist id="saved-turfs-datalist">
                {savedTurfs.map((tf) => (
                  <option key={tf.id} value={tf.address ? `${tf.name}, ${tf.address}` : tf.name} />
                ))}
              </datalist>
            </div>
            <select className={selectCls} value={mTournamentId} onChange={(e) => setMTournamentId(e.target.value)}>
              <option value="">Standalone match (no tournament)</option>
              {savedTournaments.map((tn) => (
                <option key={tn.id} value={tn.id}>{tn.name}</option>
              ))}
            </select>
          </div>

          {/* Match Rules Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-1">Overs</label>
              <input
                type="number"
                min={1}
                max={50}
                className={inputCls}
                value={mTotalOvers}
                onChange={(e) => { setActiveTemplate(''); setMTotalOvers(Math.max(1, Number(e.target.value) || 1)); }}
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-1">Max Wickets</label>
              <input
                type="number"
                min={1}
                max={15}
                className={inputCls}
                value={mMaxWickets}
                onChange={(e) => { setActiveTemplate(''); setMMaxWickets(Math.max(1, Number(e.target.value) || 1)); }}
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-1">Format</label>
              <select className={selectCls} value={mMatchType} onChange={(e) => { setActiveTemplate(''); setMMatchType(e.target.value); }}>
                <option value="box">Box Cricket</option>
                <option value="turf">Turf Cricket</option>
                <option value="ground">Full Ground</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-1">Status</label>
              <select className={selectCls} value={mStatus} onChange={(e) => setMStatus(e.target.value)}>
                <option value="upcoming">Upcoming</option>
                <option value="live">Live Now</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-text-3)] mb-1">Date & Time</label>
              <input type="datetime-local" className={inputCls} value={mDate} onChange={(e) => setMDate(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--gc-text-2)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mLastManBats}
                onChange={(e) => setMLastManBats(e.target.checked)}
                className="accent-[var(--gc-ochre)] w-4 h-4 rounded"
              />
              <span>Allow Last Man Standing (box/turf rule)</span>
            </label>

            <button
              type="button"
              onClick={() => setShowSquadStep((v) => !v)}
              className="text-xs font-semibold text-[var(--gc-ochre-ink)] hover:underline"
            >
              {showSquadStep ? 'Hide Playing XI Editor ▲' : `Edit Playing XI now (${mSquadHome.length + mSquadAway.length} players) ▾`}
            </button>
          </div>

          {/* Optional inline comma-friendly Playing XI editor */}
          {showSquadStep && (
            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--gc-border)]">
              <SquadEditor
                label={mTeamHome || 'Home Team'}
                accent="green"
                players={mSquadHome}
                onChange={setMSquadHome}
              />
              <SquadEditor
                label={mTeamAway || 'Away Team'}
                accent="ochre"
                players={mSquadAway}
                onChange={setMSquadAway}
              />
            </div>
          )}

          {/* Compact preview + submit */}
          <div className="grid sm:grid-cols-[220px_1fr] gap-4 items-center pt-1">
            <MiniCover homeName={mTeamHome} awayName={mTeamAway} homeSrc={mLogoHomePreview || undefined} awaySrc={mLogoAwayPreview || undefined} />
            <div className="flex flex-col gap-2">
              <p className="text-xs text-[var(--gc-text-3)]">
                Match card updates immediately in the list below and becomes your Active Studio Match.
              </p>
              <button
                type="submit"
                disabled={mLoading}
                className="w-full py-3 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-50"
              >
                {mLoading ? 'Creating Match…' : '+ Create Match & Select in Studio'}
              </button>
            </div>
          </div>
        </form>
      </AdminCard>

      {/* Matches List */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest font-semibold">All Matches</span>
          <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{matches.length} total</span>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <PitchLoader sm text="Loading matches…" />
          </div>
        ) : matches.length === 0 ? (
          <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No matches yet. Create your first match above.</div>
        ) : (
          matches.map((m) => {
            const lu = logoUploads[m.id] || {};
            const teams = m.title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
            const t1 = m.team_home || teams?.[1]?.trim() || 'Home';
            const t2 = m.team_away || teams?.[2]?.trim() || 'Away';
            const isActive = activeMatchId === m.id;
            const confirming = confirmDeleteId === m.id;

            return (
              <div
                key={m.id}
                className={`bg-[var(--gc-surface)] border rounded-2xl overflow-hidden transition-colors ${
                  isActive ? 'border-[var(--gc-ochre)]/60' : 'border-[var(--gc-border)]'
                }`}
              >
                <div className={`h-[2px] ${m.status === 'live' ? 'bg-[var(--gc-live)]' : m.status === 'upcoming' ? 'bg-[var(--gc-ochre)]' : 'bg-[var(--gc-border-strong)]'}`} />

                <div className="px-4 py-4 flex flex-col gap-3">
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => onSelectActive?.(m.id)}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-[var(--gc-text)] font-semibold text-sm truncate">{m.title}</p>
                        {isActive && (
                          <span className="text-[10px] font-bold text-[var(--gc-ochre-ink)] uppercase tracking-wider">· Active in Studio</span>
                        )}
                      </div>
                      <p className="text-[var(--gc-text-3)] text-xs mt-0.5 truncate">
                        {m.venue || 'Local Ground'}
                        {m.total_overs ? ` · ${m.total_overs} ov` : ''}
                        {((m.squad_home?.length || 0) + (m.squad_away?.length || 0)) > 0
                          ? ` · ${(m.squad_home?.length || 0) + (m.squad_away?.length || 0)} players`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        value={m.status}
                        onChange={(e) => onUpdateStatus(m.id, e.target.value)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg border outline-none transition-all ${STATUS_STYLE[m.status] || selectCls}`}
                      >
                        <option value="live">Live</option>
                        <option value="upcoming">Upcoming</option>
                        <option value="completed">Completed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => onToggleStreaming(m.id, m.streaming_enabled ?? true)}
                        className={`whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
                          (m.streaming_enabled ?? true)
                            ? 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)]/25 text-[var(--gc-slate-ink)]'
                            : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
                        }`}
                      >
                        {(m.streaming_enabled ?? true) ? 'Stream ON' : 'Stream OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onGoToStreams(m.id)}
                        className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-all"
                      >
                        Stream
                      </button>

                      {onGoToScore && (
                        <button
                          type="button"
                          onClick={() => onGoToScore(m.id)}
                          className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg bg-[var(--gc-ochre-tint)] hover:opacity-90 border border-[var(--gc-ochre)]/35 text-[var(--gc-ochre-ink)] font-semibold transition-all"
                        >
                          Score Live
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => duplicateMatch(m)}
                        title="Duplicate teams, squads & rules into new match"
                        className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-all"
                      >
                        Duplicate
                      </button>

                      {onCopyObs && (
                        <button
                          type="button"
                          onClick={() => onCopyObs(m.id)}
                          title="Copy OBS / Prism Live overlay URL"
                          className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-all"
                        >
                          OBS
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!confirming) { setConfirmDeleteId(m.id); return; }
                          setConfirmDeleteId('');
                          onDeleteMatch(m.id);
                        }}
                        onBlur={() => setConfirmDeleteId('')}
                        className={`whitespace-nowrap text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
                          confirming
                            ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/40 text-[var(--gc-live-ink)] font-semibold'
                            : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'
                        }`}
                      >
                        {confirming ? 'Confirm delete?' : 'Delete'}
                      </button>
                    </div>
                  </div>

                  {/* Quick Logo Upload Row */}
                  <div className="border-t border-[var(--gc-border)] pt-2.5 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 flex-wrap">
                      {(['home', 'away'] as const).map((side) => {
                        const label = side === 'home' ? t1 : t2;
                        const existing = side === 'home' ? m.team_logo_home : m.team_logo_away;
                        const preview = side === 'home' ? lu.homePreview : lu.awayPreview;
                        return (
                          <label key={side} className="flex items-center gap-2 cursor-pointer group">
                            <div className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center shrink-0">
                              {(preview || existing)
                                ? <img src={preview || existing} alt={label} className="w-full h-full object-contain p-0.5" />
                                : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">{teamInitials(label)}</span>}
                            </div>
                            <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)] transition-colors">{label}</span>
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadTeamLogo(m.id, side, e.target.files[0])} />
                          </label>
                        );
                      })}
                      {(lu.homeTemp || lu.awayTemp) && (
                        <button
                          type="button"
                          onClick={() => saveTeamLogos(m.id)}
                          disabled={lu.uploading}
                          className="text-xs bg-[var(--gc-ochre)] hover:opacity-85 disabled:opacity-40 text-[var(--gc-bg)] font-bold px-3 py-1 rounded-lg transition-all"
                        >
                          {lu.uploading ? 'Uploading…' : 'Save Logos'}
                        </button>
                      )}
                    </div>
                    <Link
                      href={`/match/${m.id}/watch`}
                      className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] transition-colors"
                    >
                      Open Watch Page →
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
