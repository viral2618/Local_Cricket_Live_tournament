'use client';
import { useState } from 'react';
import { AdminCard, inputCls, selectCls } from './AdminShared';

interface Match {
  id: string; title: string; venue: string; status: string;
  match_date: string; streaming_enabled: boolean;
  team_home?: string; team_away?: string;
  team_logo_home?: string; team_logo_away?: string;
}

interface Props {
  matches: Match[];
  loading: boolean;
  mTitle: string; setMTitle: (v: string) => void;
  mVenue: string; setMVenue: (v: string) => void;
  mDate: string;  setMDate:  (v: string) => void;
  mStatus: string; setMStatus: (v: string) => void;
  mLoading: boolean;
  logoUploads: Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>;
  onCreateMatch: (e: React.FormEvent) => void;
  onUpdateStatus: (id: string, status: string) => void;
  onToggleStreaming: (id: string, current: boolean) => void;
  onDeleteMatch: (id: string) => void;
  onUploadLogo: (matchId: string, side: 'home' | 'away', file: File) => void;
  onSaveLogos: (matchId: string) => void;
  onGoToStreams: (matchId: string) => void;
  // new
  mTeamHome: string; setMTeamHome: (v: string) => void;
  mTeamAway: string; setMTeamAway: (v: string) => void;
  mLogoHomeFile: File | null; setMLogoHomeFile: (f: File | null) => void;
  mLogoAwayFile: File | null; setMLogoAwayFile: (f: File | null) => void;
  mLogoHomePreview: string; setMLogoHomePreview: (v: string) => void;
  mLogoAwayPreview: string; setMLogoAwayPreview: (v: string) => void;
}

const STATUS_STYLE: Record<string, string> = {
  live:      'border-red-500/30 text-red-400 bg-red-500/5',
  upcoming:  'border-yellow-500/30 text-yellow-400 bg-yellow-500/5',
  completed: 'border-zinc-600/50 text-zinc-400 bg-zinc-800/30',
};

function Playing11Section({ t1, t2 }: { t1: string; t2: string }) {
  const empty11 = () => Array(11).fill('');
  const [home, setHome] = useState<string[]>(empty11());
  const [away, setAway] = useState<string[]>(empty11());

  return (
    <div className="border-t border-white/[0.05] pt-3 flex flex-col gap-2">
      <p className="text-zinc-600 text-[10px] uppercase tracking-wider">Playing 11</p>
      <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/[0.06] bg-white/[0.02]">
              <th className="text-zinc-600 font-semibold text-left px-3 py-2 w-8">#</th>
              <th className="text-yellow-400 font-semibold text-left px-3 py-2">{t1}</th>
              <th className="text-blue-400 font-semibold text-left px-3 py-2">{t2}</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 11 }).map((_, i) => (
              <tr key={i} className={`border-b border-white/[0.03] ${i % 2 !== 0 ? 'bg-white/[0.01]' : ''}`}>
                <td className="text-zinc-700 px-3 py-1.5 tabular-nums">{i + 1}</td>
                <td className="px-2 py-1">
                  <input
                    className="w-full bg-transparent border border-white/[0.06] focus:border-yellow-500/40 rounded-lg px-2 py-1 text-white placeholder-zinc-700 outline-none transition-all text-xs"
                    placeholder="Player name"
                    value={home[i]}
                    onChange={e => setHome(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                  />
                </td>
                <td className="px-2 py-1">
                  <input
                    className="w-full bg-transparent border border-white/[0.06] focus:border-blue-500/40 rounded-lg px-2 py-1 text-white placeholder-zinc-700 outline-none transition-all text-xs"
                    placeholder="Player name"
                    value={away[i]}
                    onChange={e => setAway(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AdminMatchesTab({
  matches, loading, mTitle, setMTitle, mVenue, setMVenue, mDate, setMDate,
  mStatus, setMStatus, mLoading, logoUploads,
  onCreateMatch, onUpdateStatus, onToggleStreaming, onDeleteMatch,
  onUploadLogo, onSaveLogos, onGoToStreams,
  mTeamHome, setMTeamHome, mTeamAway, setMTeamAway,
  mLogoHomeFile, setMLogoHomeFile, mLogoAwayFile, setMLogoAwayFile,
  mLogoHomePreview, setMLogoHomePreview, mLogoAwayPreview, setMLogoAwayPreview,
}: Props) {
  return (
    <div className="flex flex-col gap-5">

      {/* Create form */}
      <AdminCard title="Create New Match">
        <form onSubmit={onCreateMatch} className="flex flex-col gap-3">
          <input className={inputCls} placeholder="Match Title (e.g. India vs Australia)"
            value={mTitle} onChange={e => setMTitle(e.target.value)} required />
          <input className={inputCls} placeholder="Venue (e.g. Wankhede Stadium)"
            value={mVenue} onChange={e => setMVenue(e.target.value)} />

          {/* Team names + logos */}
          <div className="grid grid-cols-2 gap-3">
            {/* Team Home */}
            <div className="flex flex-col gap-2">
              <label className="text-zinc-500 text-[10px] uppercase tracking-wider">Home Team</label>
              <input className={inputCls} placeholder="e.g. India"
                value={mTeamHome} onChange={e => setMTeamHome(e.target.value)} />
              <label className="flex items-center gap-2 cursor-pointer group">
                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] group-hover:border-yellow-500/30 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                  {mLogoHomePreview
                    ? <img src={mLogoHomePreview} alt="home" className="w-full h-full object-contain p-1" />
                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  }
                </div>
                <span className="text-zinc-600 text-xs group-hover:text-zinc-300 transition-colors">Upload Logo</span>
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setMLogoHomeFile(f);
                  setMLogoHomePreview(URL.createObjectURL(f));
                }} />
              </label>
            </div>
            {/* Team Away */}
            <div className="flex flex-col gap-2">
              <label className="text-zinc-500 text-[10px] uppercase tracking-wider">Away Team</label>
              <input className={inputCls} placeholder="e.g. Australia"
                value={mTeamAway} onChange={e => setMTeamAway(e.target.value)} />
              <label className="flex items-center gap-2 cursor-pointer group">
                <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] group-hover:border-yellow-500/30 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                  {mLogoAwayPreview
                    ? <img src={mLogoAwayPreview} alt="away" className="w-full h-full object-contain p-1" />
                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  }
                </div>
                <span className="text-zinc-600 text-xs group-hover:text-zinc-300 transition-colors">Upload Logo</span>
                <input type="file" accept="image/*" className="hidden" onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setMLogoAwayFile(f);
                  setMLogoAwayPreview(URL.createObjectURL(f));
                }} />
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input type="datetime-local" className={`${inputCls} flex-1`}
              value={mDate} onChange={e => setMDate(e.target.value)} />
            <select className={`${selectCls} w-full sm:w-auto`}
              value={mStatus} onChange={e => setMStatus(e.target.value)}>
              <option value="live">🔴 Live</option>
              <option value="upcoming">🟡 Upcoming</option>
              <option value="completed">✅ Completed</option>
            </select>
          </div>
          <button type="submit" disabled={mLoading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-black font-bold text-sm transition-all disabled:opacity-50 shadow-lg shadow-yellow-500/20">
            {mLoading ? 'Creating...' : '+ Create Match'}
          </button>
        </form>
      </AdminCard>

      {/* Matches list */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-zinc-500 text-xs uppercase tracking-widest">All Matches</span>
          <span className="text-zinc-600 text-xs tabular-nums">{matches.length} total</span>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-2 border-white/[0.06] border-t-yellow-500 rounded-full animate-spin" />
          </div>
        ) : matches.length === 0 ? (
          <div className="text-center py-12 text-zinc-700 text-sm">No matches yet. Create one above.</div>
        ) : (
          matches.map((m, i) => {
            const lu = logoUploads[m.id] || {};
            const teams = m.title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
            const t1 = teams?.[1]?.trim() || 'Home';
            const t2 = teams?.[2]?.trim() || 'Away';

            return (
              <div key={m.id}
                className="bg-white/[0.02] border border-white/[0.06] rounded-2xl overflow-hidden opacity-0 animate-float-up"
                style={{ animationDelay: `${i * 40}ms`, animationFillMode: 'forwards' }}>

                {/* Status accent top */}
                <div className={`h-[2px] ${m.status === 'live' ? 'bg-gradient-to-r from-red-500 to-transparent' : m.status === 'upcoming' ? 'bg-gradient-to-r from-yellow-500 to-transparent' : 'bg-gradient-to-r from-zinc-600 to-transparent'}`} />

                <div className="px-4 py-4 flex flex-col gap-3">
                  {/* Title + actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-semibold text-sm truncate">{m.title}</p>
                      <p className="text-zinc-600 text-xs mt-0.5 truncate">{m.venue} · <span className="font-mono text-zinc-700">{m.id.slice(0, 8)}...</span></p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Status select */}
                      <select value={m.status} onChange={e => onUpdateStatus(m.id, e.target.value)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg border outline-none transition-all ${STATUS_STYLE[m.status] || selectCls}`}>
                        <option value="live">🔴 Live</option>
                        <option value="upcoming">🟡 Upcoming</option>
                        <option value="completed">✅ Completed</option>
                      </select>

                      {/* Stream toggle */}
                      <button onClick={() => onToggleStreaming(m.id, m.streaming_enabled ?? true)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
                          (m.streaming_enabled ?? true)
                            ? 'bg-blue-500/10 border-blue-500/25 text-blue-400 hover:bg-red-500/10 hover:border-red-500/25 hover:text-red-400'
                            : 'bg-white/[0.04] border-white/[0.08] text-zinc-500 hover:bg-blue-500/10 hover:border-blue-500/25 hover:text-blue-400'
                        }`}>
                        {(m.streaming_enabled ?? true) ? 'Stream ON' : 'Stream OFF'}
                      </button>

                      {/* Add stream */}
                      <button onClick={() => onGoToStreams(m.id)}
                        className="text-xs px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-400 hover:text-white transition-all">
                        + Stream
                      </button>

                      {/* Delete */}
                      <button onClick={() => onDeleteMatch(m.id)}
                        className="w-7 h-7 rounded-lg bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.06] hover:border-red-500/20 text-zinc-600 hover:text-red-400 flex items-center justify-center transition-all">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                          <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Team logos */}
                  <div className="border-t border-white/[0.05] pt-3 flex flex-col gap-2">
                    <p className="text-zinc-600 text-[10px] uppercase tracking-wider">Team Logos</p>
                    <div className="flex items-center gap-3 flex-wrap">
                      {(['home', 'away'] as const).map(side => {
                        const label = side === 'home' ? t1 : t2;
                        const existing = side === 'home' ? m.team_logo_home : m.team_logo_away;
                        const preview = side === 'home' ? lu.homePreview : lu.awayPreview;
                        return (
                          <label key={side} className="flex items-center gap-2 cursor-pointer group">
                            <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.07] group-hover:border-yellow-500/30 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                              {(preview || existing)
                                ? <img src={preview || existing} alt={label} className="w-full h-full object-contain p-0.5" />
                                : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                              }
                            </div>
                            <span className="text-zinc-500 text-xs group-hover:text-zinc-300 transition-colors">{label}</span>
                            <input type="file" accept="image/*" className="hidden"
                              onChange={e => e.target.files?.[0] && onUploadLogo(m.id, side, e.target.files[0])} />
                          </label>
                        );
                      })}
                      {(lu.homeTemp || lu.awayTemp) && (
                        <button onClick={() => onSaveLogos(m.id)} disabled={lu.uploading}
                          className="text-xs bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-black font-bold px-3 py-1.5 rounded-lg transition-all">
                          {lu.uploading ? 'Uploading...' : 'Save Logos'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Playing 11 */}
                  <Playing11Section t1={t1} t2={t2} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
