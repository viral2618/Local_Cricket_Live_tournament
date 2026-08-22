'use client';
import { useState, useRef, useEffect } from 'react';
import { AdminCard, selectCls } from './AdminShared';
import ScoreControl from '@/components/ScoreControl';
import AdSliderPreview from '@/components/AdSliderPreview';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';

interface Match { id: string; title: string; team_home?: string; team_away?: string; team_logo_home?: string; team_logo_away?: string; }
interface Ad { id: string; title: string; image_url: string; link_url: string | null; display_order: number; is_active: boolean; cloudinary_public_id: string; }

// ── Score Tab ────────────────────────────────────────────────
interface ScoreProps {
  matches: Match[];
  selected: string;
  onSelect: (id: string) => void;
}
export function AdminScoreTab({ matches, selected, onSelect }: ScoreProps) {
  const selectedMatch = matches.find(m => m.id === selected);
  const [commentaryOn, setCommentaryOn] = useState(false);
  const [showMatchList, setShowMatchList] = useState(!selected);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    socketRef.current = appSocket(API);
    return () => { socketRef.current?.disconnect(); };
  }, []);

  function toggleCommentary(val: boolean) {
    if (!selected) return;
    setCommentaryOn(val);
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', selected);
    setTimeout(() => {
      socketRef.current?.emit('commentary:toggle', { matchId: selected, enabled: val });
    }, 100);
  }

  function handleSelect(id: string) {
    onSelect(id);
    setShowMatchList(false);
  }

  // Reset commentary toggle when match changes
  useEffect(() => { setCommentaryOn(false); }, [selected]);

  // Show list when no match selected
  useEffect(() => { if (!selected) setShowMatchList(true); }, [selected]);

  return (
    <div className="flex flex-col gap-4">

      {/* ── Compact selected bar (shown when match is selected and list is hidden) ── */}
      {selected && !showMatchList && selectedMatch && (
        <div className="flex items-center gap-3 bg-yellow-500/10 border border-yellow-500/30 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] overflow-hidden flex items-center justify-center">
              {selectedMatch.team_logo_home
                ? <img src={selectedMatch.team_logo_home} alt="" className="w-full h-full object-contain p-0.5" />
                : <span className="text-[9px] font-bold text-zinc-500">{(selectedMatch.team_home || 'H').slice(0,2).toUpperCase()}</span>}
            </div>
            <span className="text-zinc-600 text-[10px]">vs</span>
            <div className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] overflow-hidden flex items-center justify-center">
              {selectedMatch.team_logo_away
                ? <img src={selectedMatch.team_logo_away} alt="" className="w-full h-full object-contain p-0.5" />
                : <span className="text-[9px] font-bold text-zinc-500">{(selectedMatch.team_away || 'A').slice(0,2).toUpperCase()}</span>}
            </div>
          </div>
          <span className="text-white font-semibold text-sm truncate flex-1">{selectedMatch.title}</span>
          <button
            onClick={() => setShowMatchList(true)}
            className="text-[11px] text-yellow-400 border border-yellow-500/30 px-2.5 py-1 rounded-lg hover:bg-yellow-500/10 transition-colors flex-shrink-0"
          >
            Change
          </button>
        </div>
      )}

      {/* ── Match list (shown when no match selected OR user clicks Change) ── */}
      {showMatchList && (
        <AdminCard title="Match Select Karo">
          <div className="flex flex-col gap-2">
            {matches.map(m => (
              <button
                key={m.id}
                onClick={() => handleSelect(m.id)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left ${
                  selected === m.id
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-white'
                    : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.08] overflow-hidden flex items-center justify-center">
                    {m.team_logo_home
                      ? <img src={m.team_logo_home} alt={m.team_home || 'Home'} className="w-full h-full object-contain p-0.5" />
                      : <span className="text-[10px] font-bold text-zinc-500">{(m.team_home || 'H').slice(0, 2).toUpperCase()}</span>}
                  </div>
                  <span className="text-zinc-600 text-xs">vs</span>
                  <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.08] overflow-hidden flex items-center justify-center">
                    {m.team_logo_away
                      ? <img src={m.team_logo_away} alt={m.team_away || 'Away'} className="w-full h-full object-contain p-0.5" />
                      : <span className="text-[10px] font-bold text-zinc-500">{(m.team_away || 'A').slice(0, 2).toUpperCase()}</span>}
                  </div>
                </div>
                <span className="text-sm font-medium truncate">{m.title}</span>
                {selected === m.id && (
                  <svg className="ml-auto flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                )}
              </button>
            ))}
            {matches.length === 0 && (
              <p className="text-zinc-700 text-sm text-center py-4">Koi match nahi. Pehle match create karo.</p>
            )}
          </div>
        </AdminCard>
      )}
      {selected && (
        <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-white font-bold text-sm flex items-center gap-2">
              🎙️ AI Commentator
              {commentaryOn && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/15 border border-green-500/25 text-green-400 animate-pulse">LIVE</span>
              )}
            </p>
            <p className="text-zinc-600 text-xs mt-0.5">Har ball pe AI commentary + voice generate hogi</p>
          </div>
          <button
            onClick={() => toggleCommentary(!commentaryOn)}
            className={`relative w-14 h-7 rounded-full transition-all flex-shrink-0 ${commentaryOn ? 'bg-green-500 shadow-lg shadow-green-500/30' : 'bg-zinc-800'}`}
          >
            <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${commentaryOn ? 'left-8' : 'left-1'}`} />
          </button>
        </div>
      )}
      {selected
        ? <ScoreControl
            matchId={selected}
            matchTitle={selectedMatch?.title || ''}
            teamHome={selectedMatch?.team_home}
            teamAway={selectedMatch?.team_away}
          />
        : <div className="text-center py-12 text-zinc-700 text-sm">Upar se match select karo score control karne ke liye</div>
      }
    </div>
  );
}

// ── Setup Tab ────────────────────────────────────────────────
interface SetupProps { onGoToStreams: () => void; }
export function AdminSetupTab({ onGoToStreams }: SetupProps) {
  return (
    <div className="flex flex-col gap-4">

      {/* Hero banner */}
      <div className="bg-yellow-500/[0.06] border border-yellow-500/15 rounded-2xl p-4 flex gap-3">
        <span className="text-2xl flex-shrink-0">📱</span>
        <div>
          <p className="text-yellow-400 font-semibold text-sm">iPhone → OBS → YouTube → Is App</p>
          <p className="text-zinc-500 text-xs mt-1">iPhone ka camera OBS se connect karo, YouTube pe stream karo, aur yahan link paste karo. Sab viewers is app mein live dekhenge.</p>
        </div>
      </div>

      {/* Step 1 */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-yellow-500 to-amber-500 text-black text-xs font-black flex items-center justify-center flex-shrink-0">1</span>
          <p className="text-white font-semibold text-sm">iPhone ko OBS se Connect Karo</p>
        </div>
        <div className="pl-8 flex flex-col gap-2">
          <p className="text-zinc-500 text-xs">2 methods hain — koi bhi use karo:</p>

          {/* Camo */}
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border text-yellow-400 bg-yellow-500/10 border-yellow-500/20">USB · Best Quality</span>
              <p className="text-white text-xs font-semibold">Camo App (Recommended)</p>
            </div>
            <ol className="flex flex-col gap-1">
              {[
                'iPhone pe "Camo" app install karo (App Store, free)',
                'PC pe Camo desktop app install karo',
                'USB cable se iPhone PC se connect karo',
                'OBS → Sources → + → Video Capture Device → "Camo" select karo',
              ].map((s, i) => (
                <li key={i} className="text-zinc-500 text-xs flex gap-2">
                  <span className="text-zinc-700 flex-shrink-0">{i + 1}.</span>{s}
                </li>
              ))}
            </ol>
            <a href="https://reincubate.com/camo" target="_blank" rel="noreferrer" className="text-blue-400 text-xs hover:text-blue-300 w-fit">reincubate.com/camo</a>
          </div>

          {/* NDI */}
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-xl p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border text-blue-400 bg-blue-500/10 border-blue-500/20">WiFi · No USB</span>
              <p className="text-white text-xs font-semibold">NDI HX Camera</p>
            </div>
            <ol className="flex flex-col gap-1">
              {[
                'iPhone pe "NDI HX Camera" app install karo (App Store, free)',
                'PC pe NDI Tools install karo',
                'OBS mein NDI Source plugin install karo',
                'iPhone aur PC dono ek hi WiFi pe hone chahiye',
                'OBS → Sources → + → NDI Source → iPhone select karo',
              ].map((s, i) => (
                <li key={i} className="text-zinc-500 text-xs flex gap-2">
                  <span className="text-zinc-700 flex-shrink-0">{i + 1}.</span>{s}
                </li>
              ))}
            </ol>
            <a href="https://ndi.tv/tools" target="_blank" rel="noreferrer" className="text-blue-400 text-xs hover:text-blue-300 w-fit">ndi.tv/tools</a>
          </div>
        </div>
      </div>

      {/* Step 2 */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-yellow-500 to-amber-500 text-black text-xs font-black flex items-center justify-center flex-shrink-0">2</span>
          <p className="text-white font-semibold text-sm">OBS mein YouTube Stream Key Set Karo</p>
        </div>
        <div className="pl-8 flex flex-col gap-2">
          {[
            'OBS install karo — obsproject.com (free)',
            'studio.youtube.com → Go Live → Stream tab → Stream Key copy karo',
            'OBS → Settings → Stream → Service: YouTube → Stream Key paste karo',
            'OBS → Start Streaming dabao',
          ].map((s, i) => (
            <div key={i} className="flex gap-2 text-xs">
              <span className="w-5 h-5 rounded-full bg-white/[0.06] text-zinc-400 flex items-center justify-center flex-shrink-0 font-bold text-[10px]">{i + 1}</span>
              <span className="text-zinc-400 pt-0.5">{s}</span>
            </div>
          ))}
          <div className="flex gap-3 mt-1">
            <a href="https://obsproject.com" target="_blank" rel="noreferrer" className="text-blue-400 text-xs hover:text-blue-300">obsproject.com</a>
            <span className="text-zinc-700 text-xs">·</span>
            <a href="https://studio.youtube.com" target="_blank" rel="noreferrer" className="text-blue-400 text-xs hover:text-blue-300">studio.youtube.com</a>
          </div>
        </div>
      </div>

      {/* Step 3 */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-yellow-500 to-amber-500 text-black text-xs font-black flex items-center justify-center flex-shrink-0">3</span>
          <p className="text-white font-semibold text-sm">YouTube Live URL Copy Karo</p>
        </div>
        <div className="pl-8 flex flex-col gap-2">
          <p className="text-zinc-400 text-xs">Stream shuru hone ke baad YouTube pe yeh URL format hoga:</p>
          {['https://www.youtube.com/watch?v=XXXXXXXXXXX', 'https://www.youtube.com/live/XXXXXXXXXXX'].map(url => (
            <span key={url} className="font-mono text-xs text-green-400 bg-green-500/10 border border-green-500/15 px-3 py-1.5 rounded-lg select-all">{url}</span>
          ))}
          <p className="text-zinc-600 text-xs">Yeh URL copy karo — next step mein kaam aayega</p>
        </div>
      </div>

      {/* Step 4 */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-full bg-gradient-to-br from-yellow-500 to-amber-500 text-black text-xs font-black flex items-center justify-center flex-shrink-0">4</span>
          <p className="text-white font-semibold text-sm">Is App mein Stream Add Karo</p>
        </div>
        <div className="pl-8 flex flex-col gap-2">
          <p className="text-zinc-400 text-xs">Streams tab → "Add Stream" → HLS URL field mein YouTube URL paste karo → Done!</p>
          <p className="text-zinc-600 text-xs">Ab tera iPhone ka live video is app mein dikhega 🎉</p>
          <button onClick={onGoToStreams}
            className="bg-yellow-500 hover:bg-yellow-400 text-black text-xs font-bold px-4 py-2 rounded-xl w-fit transition-all">
            → Streams Tab pe Jao
          </button>
        </div>
      </div>

    </div>
  );
}

// ── Playing 11 Tab ─────────────────────────────────────────────────────────
interface Playing11Props {
  matches: Match[];
}

export function AdminPlaying11Tab({ matches }: Playing11Props) {
  const [selectedMatch, setSelectedMatch] = useState('');
  const [homeInput, setHomeInput] = useState('');
  const [awayInput, setAwayInput] = useState('');
  const [homePlayers, setHomePlayers] = useState<string[]>([]);
  const [awayPlayers, setAwayPlayers] = useState<string[]>([]);

  const match = matches.find(m => m.id === selectedMatch);
  const homeTeam = match?.team_home || 'Home Team';
  const awayTeam = match?.team_away || 'Away Team';

  function parseAndSet() {
    const h = homeInput.split(',').map(s => s.trim()).filter(Boolean);
    const a = awayInput.split(',').map(s => s.trim()).filter(Boolean);
    setHomePlayers(h);
    setAwayPlayers(a);
  }

  const maxRows = Math.max(homePlayers.length, awayPlayers.length);

  return (
    <div className="flex flex-col gap-5">
      <AdminCard title="Squad Enter Karo">
        <p className="text-zinc-600 text-xs -mt-2">Kitne bhi players dal sakte ho — 4v4, 5v5, 6v6, 11v11 sab chalega</p>
        <select className={`${selectCls} w-full`} value={selectedMatch} onChange={e => { setSelectedMatch(e.target.value); setHomePlayers([]); setAwayPlayers([]); }}>
          <option value="">-- Match Select Karo --</option>
          {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select>

        {selectedMatch && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-zinc-500 text-[10px] uppercase tracking-wider">{homeTeam} — Players (comma separated)</label>
                <textarea
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-yellow-500/40 transition-all resize-none h-24 text-xs"
                  placeholder="e.g. Rohit, Virat, Dhoni, Hardik, Jadeja, Bumrah"
                  value={homeInput}
                  onChange={e => setHomeInput(e.target.value)}
                />
                <p className="text-zinc-700 text-[10px]">{homeInput.split(',').filter(s => s.trim()).length} players</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-zinc-500 text-[10px] uppercase tracking-wider">{awayTeam} — Players (comma separated)</label>
                <textarea
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-yellow-500/40 transition-all resize-none h-24 text-xs"
                  placeholder="e.g. Warner, Smith, Finch, Maxwell"
                  value={awayInput}
                  onChange={e => setAwayInput(e.target.value)}
                />
                <p className="text-zinc-700 text-[10px]">{awayInput.split(',').filter(s => s.trim()).length} players</p>
              </div>
            </div>
            <button
              onClick={parseAndSet}
              disabled={!homeInput.trim() && !awayInput.trim()}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-black font-bold text-sm transition-all disabled:opacity-40 shadow-lg shadow-yellow-500/20">
              Show Squad
            </button>
          </div>
        )}
      </AdminCard>

      {maxRows > 0 && (
        <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl overflow-hidden">
          <div className="h-[2px] bg-gradient-to-r from-yellow-500 to-amber-500" />
          <div className="px-4 py-3 border-b border-white/[0.05] flex items-center justify-between">
            <span className="text-white font-bold text-sm">Squad</span>
            <div className="flex items-center gap-3">
              <span className="text-green-400 text-xs">{homePlayers.length} players</span>
              <span className="text-zinc-600 text-xs">vs</span>
              <span className="text-blue-400 text-xs">{awayPlayers.length} players</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className="text-zinc-500 text-[10px] uppercase tracking-wider font-semibold text-left px-4 py-2.5 w-8">#</th>
                  <th className="text-yellow-400 text-[10px] uppercase tracking-wider font-semibold text-left px-4 py-2.5">{homeTeam}</th>
                  <th className="text-blue-400 text-[10px] uppercase tracking-wider font-semibold text-left px-4 py-2.5">{awayTeam}</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: maxRows }).map((_, i) => (
                  <tr key={i} className={`border-b border-white/[0.03] ${i % 2 !== 0 ? 'bg-white/[0.01]' : ''}`}>
                    <td className="text-zinc-700 text-xs tabular-nums px-4 py-2.5">{i + 1}</td>
                    <td className="text-white text-xs px-4 py-2.5">{homePlayers[i] || <span className="text-zinc-800">—</span>}</td>
                    <td className="text-white text-xs px-4 py-2.5">{awayPlayers[i] || <span className="text-zinc-800">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Ads Tab ──────────────────────────────────────────────────
interface AdsProps {
  ads: Ad[];
  adSlots: { file: File; preview: string; title: string; link: string; tempId: string; uploading: boolean; saved: boolean }[];
  adSaving: boolean;
  sliderActive: boolean;
  token: string | null;
  matches: { id: string; title: string }[];
  adMatchId: string;
  setAdMatchId: (v: string) => void;
  onToggleAdBreak: (v: boolean) => void;
  onAdFilesSelected: (files: FileList) => void;
  onUploadAllSlots: () => void;
  onSaveAllAds: () => void;
  onToggleAd: (id: string, current: boolean) => void;
  onDeleteAd: (id: string) => void;
  setAdSlots: React.Dispatch<React.SetStateAction<{ file: File; preview: string; title: string; link: string; tempId: string; uploading: boolean; saved: boolean }[]>>;
}

export function AdminAdsTab({
  ads, adSlots, adSaving, sliderActive, token,
  matches, adMatchId, setAdMatchId,
  onToggleAdBreak, onAdFilesSelected, onUploadAllSlots, onSaveAllAds,
  onToggleAd, onDeleteAd, setAdSlots,
}: AdsProps) {
  const activeAds = ads.filter(a => a.is_active);

  return (
    <div className="flex flex-col gap-5">

      {/* Match selector */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-4 flex flex-col gap-2">
        <p className="text-zinc-400 text-xs uppercase tracking-widest">Match Select Karo (Ad Break ke liye)</p>
        <select className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-yellow-500/50"
          value={adMatchId} onChange={e => setAdMatchId(e.target.value)}>
          <option value="">-- Match Select Karo --</option>
          {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select>
      </div>

      {/* Ad break toggle */}
      <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-white font-bold text-sm">Ad Break Slider</p>
          <p className="text-zinc-600 text-xs mt-0.5">ON karo toh users ko ad slider dikhega</p>
        </div>
        <button onClick={() => onToggleAdBreak(!sliderActive)}
          className={`relative w-14 h-7 rounded-full transition-all flex-shrink-0 ${sliderActive ? 'bg-green-500 shadow-lg shadow-green-500/30' : 'bg-zinc-800'}`}>
          <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${sliderActive ? 'left-8' : 'left-1'}`} />
        </button>
      </div>

      {/* Preview */}
      {activeAds.length > 0 && (
        <AdminCard title="Preview — Users ko aisa dikhega">
          <AdSliderPreview ads={activeAds} />
        </AdminCard>
      )}

      {/* Upload */}
      <AdminCard title={`New Ads Upload Karo (${ads.length}/10)`}>
        {adSlots.length === 0 ? (
          <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl h-28 transition-all cursor-pointer ${
            ads.length >= 10 ? 'border-white/[0.05] opacity-40 cursor-not-allowed' : 'border-white/[0.08] hover:border-yellow-500/40'
          }`}>
            <div className="flex flex-col items-center gap-2 text-zinc-600">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
              </svg>
              <span className="text-xs">{ads.length >= 10 ? 'Max 10 ads ho gaye' : `Images select karo (max ${10 - ads.length})`}</span>
            </div>
            <input type="file" accept="image/*" multiple className="hidden" disabled={ads.length >= 10}
              onChange={e => e.target.files && onAdFilesSelected(e.target.files)} />
          </label>
        ) : (
          <div className="flex flex-col gap-3">
            {adSlots.some(s => !s.tempId && !s.saved) && (
              <button onClick={onUploadAllSlots} disabled={adSlots.some(s => s.uploading)}
                className="w-full py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/[0.08] text-white text-xs font-semibold transition-all disabled:opacity-40">
                {adSlots.some(s => s.uploading) ? 'Uploading...' : `Upload ${adSlots.filter(s => !s.tempId).length} Image(s)`}
              </button>
            )}
            {adSlots.map((slot, i) => (
              <div key={i} className="flex gap-3 bg-white/[0.03] border border-white/[0.06] rounded-xl p-3">
                <div className="relative w-20 h-14 rounded-lg overflow-hidden flex-shrink-0">
                  <img src={slot.preview} alt="" className="w-full h-full object-cover" />
                  {slot.uploading && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></div>}
                  {slot.saved && <div className="absolute inset-0 bg-green-500/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg></div>}
                </div>
                <div className="flex flex-col gap-2 flex-1 min-w-0">
                  <input placeholder="Ad Title *" value={slot.title} disabled={!slot.tempId || slot.saved}
                    onChange={e => setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, title: e.target.value } : s))}
                    className="bg-white/[0.04] border border-white/[0.07] rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-600 outline-none focus:border-yellow-500/40 disabled:opacity-40 transition-all" />
                  <input placeholder="Click URL (optional)" value={slot.link} disabled={!slot.tempId || slot.saved}
                    onChange={e => setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, link: e.target.value } : s))}
                    className="bg-white/[0.04] border border-white/[0.07] rounded-lg px-3 py-1.5 text-xs text-white placeholder-zinc-600 outline-none focus:border-yellow-500/40 disabled:opacity-40 transition-all" />
                </div>
                <button onClick={() => setAdSlots(prev => prev.filter((_, j) => j !== i))}
                  className="text-zinc-700 hover:text-red-400 transition-colors flex-shrink-0 self-start mt-1">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            ))}
            {adSlots.some(s => s.tempId && !s.saved) && (
              <button onClick={onSaveAllAds}
                disabled={adSaving || adSlots.filter(s => s.tempId && !s.saved).every(s => !s.title.trim())}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-black font-bold text-sm transition-all disabled:opacity-40 shadow-lg shadow-yellow-500/20">
                {adSaving ? 'Saving...' : `Save ${adSlots.filter(s => s.tempId && s.title.trim() && !s.saved).length} Ad(s)`}
              </button>
            )}
          </div>
        )}
      </AdminCard>

      {/* Ads list */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-zinc-500 text-xs uppercase tracking-widest">All Ads</span>
          <span className="text-zinc-600 text-xs tabular-nums">{ads.length}/10</span>
        </div>
        {ads.length === 0 ? (
          <div className="text-center py-10 text-zinc-700 text-sm">Koi ad nahi. Upar se add karo.</div>
        ) : (
          ads.map(ad => (
            <div key={ad.id} className="bg-white/[0.02] border border-white/[0.06] rounded-xl p-3 flex items-center gap-3">
              <img src={ad.image_url} alt={ad.title} className="w-16 h-10 object-cover rounded-lg flex-shrink-0 border border-white/[0.06]" />
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium truncate">{ad.title}</p>
                {ad.link_url && <p className="text-zinc-600 text-xs truncate">{ad.link_url}</p>}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button onClick={() => onToggleAd(ad.id, ad.is_active)}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                    ad.is_active ? 'bg-green-500/10 border-green-500/25 text-green-400' : 'bg-white/[0.04] border-white/[0.07] text-zinc-600'
                  }`}>
                  {ad.is_active ? 'ON' : 'OFF'}
                </button>
                <button onClick={() => onDeleteAd(ad.id)}
                  className="w-7 h-7 rounded-lg bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.06] hover:border-red-500/20 text-zinc-600 hover:text-red-400 flex items-center justify-center transition-all">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                  </svg>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
