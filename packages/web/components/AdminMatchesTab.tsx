'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls, statusBadge } from './AdminShared';
import { teamColor, teamInitials } from './Photo';

interface Match {
  id: string; title: string; venue: string; status: string;
  match_date: string; streaming_enabled: boolean;
  team_home?: string; team_away?: string;
  team_logo_home?: string; team_logo_away?: string;
}

interface Props {
  matches: Match[];
  loading: boolean;
  token: string | null;
  onUpdateStatus: (id: string, status: string) => void;
  onToggleStreaming: (id: string, current: boolean) => void;
  onDeleteMatch: (id: string) => void;
  onGoToStreams: (matchId: string) => void;
}

const STATUS_STYLE: Record<string, string> = {
  live: 'border-[var(--gc-live)]/30 text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)]',
  upcoming: 'border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] bg-[var(--gc-ochre-tint)]',
  completed: 'border-[var(--gc-border)] text-[var(--gc-text-2)] bg-[var(--gc-glass-field)]',
};

function MiniCover({ homeName, awayName, homeSrc, awaySrc }: { homeName: string; awayName: string; homeSrc?: string; awaySrc?: string }) {
  const hc = teamColor(homeName || 'Home');
  const ac = teamColor(awayName || 'Away');
  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)]" style={{ aspectRatio: '16 / 9' }}>
      <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(135deg, ${hc}2b, transparent 76%)`, clipPath: 'polygon(0 0, 56% 0, 44% 100%, 0 100%)' }}>
        <span className="absolute inset-y-0 left-0 w-[58%] flex items-center justify-center">
          {homeSrc ? <img src={homeSrc} alt="" className="h-full w-full object-contain" /> : <span className="font-anton" style={{ fontSize: 56, lineHeight: 1, color: hc, opacity: 0.92 }}>{teamInitials(homeName || 'Home')}</span>}
        </span>
      </div>
      <div className="absolute inset-0 overflow-hidden" style={{ background: `linear-gradient(225deg, ${ac}2b, transparent 76%)`, clipPath: 'polygon(56% 0, 100% 0, 100% 100%, 44% 100%)' }}>
        <span className="absolute inset-y-0 right-0 w-[58%] flex items-center justify-center">
          {awaySrc ? <img src={awaySrc} alt="" className="h-full w-full object-contain" /> : <span className="font-anton" style={{ fontSize: 56, lineHeight: 1, color: ac, opacity: 0.92 }}>{teamInitials(awayName || 'Away')}</span>}
        </span>
      </div>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-anton" style={{ fontSize: 17, lineHeight: 1, color: '#f3ece0', textShadow: '0 2px 8px rgba(0,0,0,0.45)' }}>V<span style={{ color: '#c2462f' }}>S</span></span>
    </div>
  );
}

export default function AdminMatchesTab({
  matches, loading, token,
  onUpdateStatus, onToggleStreaming, onDeleteMatch,
  onGoToStreams,
}: Props) {
  // Create match form state (inline, no side panel)
  const [mTitle, setMTitle] = useState('');
  const [mVenue, setMVenue] = useState('');
  const [mDate, setMDate] = useState('');
  const [mStatus, setMStatus] = useState('upcoming');
  const [mLoading, setMLoading] = useState(false);
  const [mTeamHome, setMTeamHome] = useState('');
  const [mTeamAway, setMTeamAway] = useState('');
  const [mLogoHomeFile, setMLogoHomeFile] = useState<File | null>(null);
  const [mLogoAwayFile, setMLogoAwayFile] = useState<File | null>(null);
  const [mLogoHomePreview, setMLogoHomePreview] = useState('');
  const [mLogoAwayPreview, setMLogoAwayPreview] = useState('');

  const [logoUploads, setLogoUploads] = useState<Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>>({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function uploadTeamLogo(matchId: string, side: 'home' | 'away', file: File) {
    setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: true } }));
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    try {
      const form = new FormData(); form.append('logo', file);
      const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      const preview = URL.createObjectURL(file);
      setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false, ...(side === 'home' ? { homeTemp: json.temp_public_id, homePreview: preview } : { awayTemp: json.temp_public_id, awayPreview: preview }) } }));
    } catch (e: any) { setErr(e.message); setLogoUploads(prev => ({ ...prev, [matchId]: { ...prev[matchId], uploading: false } })); }
  }

  async function saveTeamLogos(matchId: string) {
    const lu = logoUploads[matchId]; if (!lu || (!lu.homeTemp && !lu.awayTemp)) return;
    try {
      await apiFetch(`/api/matches/${matchId}`, { method: 'PATCH', body: JSON.stringify({ ...(lu.homeTemp ? { team_logo_home_temp: lu.homeTemp } : {}), ...(lu.awayTemp ? { team_logo_away_temp: lu.awayTemp } : {}) }) }, token || undefined);
      setMsg('Team logos saved!'); setLogoUploads(prev => ({ ...prev, [matchId]: { uploading: false } }));
    } catch (e: any) { setErr(e.message); }
  }

  async function createMatch(e: React.FormEvent) {
    e.preventDefault(); setMLoading(true); setErr(''); setMsg('');
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      let homeTemp = ''; let awayTemp = '';
      if (mLogoHomeFile) {
        const form = new FormData(); form.append('logo', mLogoHomeFile);
        const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json(); if (res.ok) homeTemp = json.temp_public_id;
      }
      if (mLogoAwayFile) {
        const form = new FormData(); form.append('logo', mLogoAwayFile);
        const res = await fetch(`${API}/api/matches/upload-team-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json(); if (res.ok) awayTemp = json.temp_public_id;
      }
      const autoTitle = mTeamHome && mTeamAway && !mTitle.toLowerCase().includes('vs') ? `${mTeamHome} vs ${mTeamAway}` : mTitle;
      const created = await apiFetch('/api/matches', { method: 'POST', body: JSON.stringify({ title: autoTitle, venue: mVenue, match_date: mDate || null, status: mStatus, team_home: mTeamHome, team_away: mTeamAway }) }, token || undefined);
      if (homeTemp || awayTemp) {
        await apiFetch(`/api/matches/${created.id}`, { method: 'PATCH', body: JSON.stringify({ ...(homeTemp ? { team_logo_home_temp: homeTemp } : {}), ...(awayTemp ? { team_logo_away_temp: awayTemp } : {}) }) }, token || undefined);
      }
      setMsg('Match created!');
      setMTitle(''); setMVenue(''); setMDate(''); setMStatus('upcoming');
      setMTeamHome(''); setMTeamAway('');
      setMLogoHomeFile(null); setMLogoAwayFile(null);
      setMLogoHomePreview(''); setMLogoAwayPreview('');
    } catch (e: any) { setErr(e.message); } finally { setMLoading(false); }
  }

  return (
    <div className="flex flex-col gap-5">
      {msg && <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">{msg}</div>}
      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      {/* Create form */}
      <AdminCard title="Create New Match">
        <form onSubmit={createMatch} className="flex flex-col gap-3">
          <input className={inputCls} placeholder="Match Title (auto-filled from team names, or type custom)" value={mTitle} onChange={e => setMTitle(e.target.value)} />
          <input className={inputCls} placeholder="Venue (e.g. Wankhede Stadium)" value={mVenue} onChange={e => setMVenue(e.target.value)} />

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <label className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Home Team</label>
              <input className={inputCls} placeholder="e.g. India" value={mTeamHome} onChange={e => setMTeamHome(e.target.value)} />
              <label className="flex items-center gap-2 cursor-pointer group">
                <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                  {mLogoHomePreview ? <img src={mLogoHomePreview} alt="home" className="w-full h-full object-contain p-1" /> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>}
                </div>
                <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)] transition-colors">Upload Logo</span>
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setMLogoHomeFile(f);
                  setMLogoHomePreview(URL.createObjectURL(f));
                }} />
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <label className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Away Team</label>
              <input className={inputCls} placeholder="e.g. Australia" value={mTeamAway} onChange={e => setMTeamAway(e.target.value)} />
              <label className="flex items-center gap-2 cursor-pointer group">
                <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                  {mLogoAwayPreview ? <img src={mLogoAwayPreview} alt="away" className="w-full h-full object-contain p-1" /> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>}
                </div>
                <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)] transition-colors">Upload Logo</span>
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setMLogoAwayFile(f);
                  setMLogoAwayPreview(URL.createObjectURL(f));
                }} />
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Card preview</span>
            <MiniCover homeName={mTeamHome} awayName={mTeamAway} homeSrc={mLogoHomePreview || undefined} awaySrc={mLogoAwayPreview || undefined} />
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input type="datetime-local" className={`${inputCls} flex-1`} value={mDate} onChange={e => setMDate(e.target.value)} />
            <select className={`${selectCls} w-full sm:w-auto`} value={mStatus} onChange={e => setMStatus(e.target.value)}>
              <option value="live">Live</option>
              <option value="upcoming">Upcoming</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <button type="submit" disabled={mLoading} className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-50">
            {mLoading ? 'Creating...' : '+ Create Match'}
          </button>
        </form>
      </AdminCard>

      {/* Matches list */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest">All Matches</span>
          <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{matches.length} total</span>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
          </div>
        ) : matches.length === 0 ? (
          <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No matches yet. Create one above.</div>
        ) : (
          matches.map((m, i) => {
            const lu = logoUploads[m.id] || {};
            const teams = m.title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
            const t1 = teams?.[1]?.trim() || 'Home';
            const t2 = teams?.[2]?.trim() || 'Away';

            return (
              <div key={m.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl overflow-hidden opacity-0 animate-float-up" style={{ animationDelay: `${i * 40}ms`, animationFillMode: 'forwards' }}>
                <div className={`h-[2px] ${m.status === 'live' ? 'bg-[var(--gc-live)]' : m.status === 'upcoming' ? 'bg-[var(--gc-ochre)]' : 'bg-[var(--gc-border-strong)]'}`} />

                <div className="px-4 py-4 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[var(--gc-text)] font-semibold text-sm truncate">{m.title}</p>
                      <p className="text-[var(--gc-text-3)] text-xs mt-0.5 truncate">{m.venue}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <select value={m.status} onChange={e => onUpdateStatus(m.id, e.target.value)} className={`text-xs px-2.5 py-1.5 rounded-lg border outline-none transition-all ${STATUS_STYLE[m.status] || selectCls}`}>
                        <option value="live">Live</option>
                        <option value="upcoming">Upcoming</option>
                        <option value="completed">Completed</option>
                      </select>

                      <button onClick={() => onToggleStreaming(m.id, m.streaming_enabled ?? true)} className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all ${(m.streaming_enabled ?? true) ? 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)]/25 text-[var(--gc-slate-ink)] hover:bg-[var(--gc-live-tint)] hover:border-[var(--gc-live)]/25 hover:text-[var(--gc-maroon-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:bg-[var(--gc-slate-tint)] hover:border-[var(--gc-slate)]/25 hover:text-[var(--gc-slate-ink)]'}`}>
                        {(m.streaming_enabled ?? true) ? 'Stream ON' : 'Stream OFF'}
                      </button>

                      <button onClick={() => onGoToStreams(m.id)} className="text-xs px-2.5 py-1.5 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-all">+ Stream</button>

                      <button onClick={() => onDeleteMatch(m.id)} className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] flex items-center justify-center transition-all">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[var(--gc-border)] pt-3 flex flex-col gap-2">
                    <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Team Logos</p>
                    <div className="flex items-center gap-3 flex-wrap">
                      {(['home', 'away'] as const).map(side => {
                        const label = side === 'home' ? t1 : t2;
                        const existing = side === 'home' ? m.team_logo_home : m.team_logo_away;
                        const preview = side === 'home' ? lu.homePreview : lu.awayPreview;
                        return (
                          <label key={side} className="flex items-center gap-2 cursor-pointer group">
                            <div className="w-10 h-10 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                              {(preview || existing) ? <img src={preview || existing} alt={label} className="w-full h-full object-contain p-0.5" /> : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>}
                            </div>
                            <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)] transition-colors">{label}</span>
                            <input type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && uploadTeamLogo(m.id, side, e.target.files[0])} />
                          </label>
                        );
                      })}
                      {(lu.homeTemp || lu.awayTemp) && (
                        <button onClick={() => saveTeamLogos(m.id)} disabled={lu.uploading} className="text-xs bg-[var(--gc-ochre)] hover:opacity-85 disabled:opacity-40 text-[var(--gc-bg)] font-bold px-3 py-1.5 rounded-lg transition-all">
                          {lu.uploading ? 'Uploading...' : 'Save Logos'}
                        </button>
                      )}
                    </div>
                    <MiniCover homeName={t1} awayName={t2} homeSrc={lu.homePreview || m.team_logo_home || undefined} awaySrc={lu.awayPreview || m.team_logo_away || undefined} />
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
