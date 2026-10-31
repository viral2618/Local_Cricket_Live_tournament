'use client';
import { useState, useRef, useEffect } from 'react';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import ScoreControl from '@/components/ScoreControl';
import AdSliderPreview from '@/components/AdSliderPreview';
import WebRTCPublisher from '@/components/WebRTCPublisher';
import InviteLinkBox, { type InviteInfo } from '@/components/InviteLinkBox';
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
  <div className="flex items-center gap-3 bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 rounded-2xl px-4 py-3">
  <div className="flex items-center gap-1.5 flex-shrink-0">
  <div className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
  {selectedMatch.team_logo_home
  ? <img src={selectedMatch.team_logo_home} alt="" className="w-full h-full object-contain p-0.5" />
  : <span className="text-[9px] font-bold text-[var(--gc-text-3)]">{(selectedMatch.team_home || 'H').slice(0,2).toUpperCase()}</span>}
  </div>
  <span className="text-[var(--gc-text-3)] text-[10px]">vs</span>
  <div className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
  {selectedMatch.team_logo_away
  ? <img src={selectedMatch.team_logo_away} alt="" className="w-full h-full object-contain p-0.5" />
  : <span className="text-[9px] font-bold text-[var(--gc-text-3)]">{(selectedMatch.team_away || 'A').slice(0,2).toUpperCase()}</span>}
  </div>
  </div>
  <span className="text-[var(--gc-text)] font-semibold text-sm truncate flex-1">{selectedMatch.title}</span>
  <button
  onClick={() => setShowMatchList(true)}
  className="text-[11px] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/30 px-2.5 py-1 rounded-lg hover:bg-[var(--gc-ochre-tint)] transition-colors flex-shrink-0"
  >
  Change
  </button>
  </div>
  )}

  {/* ── Match list (shown when no match selected OR user clicks Change) ── */}
  {showMatchList && (
  <AdminCard title="Choose a match">
   <div className="flex flex-col gap-2">
   {matches.map((m, i) => (
   <button
   key={m.id}
   onClick={() => handleSelect(m.id)}
   className={`opacity-0 animate-float-up flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left ${
   selected === m.id
   ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-text)]'
   : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:bg-[var(--gc-glass-lens)] hover:text-[var(--gc-text)]'
   }`}
   style={{ animationDelay: `${i * 45}ms`, animationFillMode: 'forwards' }}
   >
  <div className="flex items-center gap-1.5 flex-shrink-0">
  <div className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
  {m.team_logo_home
  ? <img src={m.team_logo_home} alt={m.team_home || 'Home'} className="w-full h-full object-contain p-0.5" />
  : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">{(m.team_home || 'H').slice(0, 2).toUpperCase()}</span>}
  </div>
  <span className="text-[var(--gc-text-3)] text-xs">vs</span>
  <div className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
  {m.team_logo_away
  ? <img src={m.team_logo_away} alt={m.team_away || 'Away'} className="w-full h-full object-contain p-0.5" />
  : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">{(m.team_away || 'A').slice(0, 2).toUpperCase()}</span>}
  </div>
  </div>
  <span className="text-sm font-medium truncate">{m.title}</span>
  {selected === m.id && (
  <svg className="ml-auto flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  )}
  </button>
  ))}
  {matches.length === 0 && (
  <p className="text-[var(--gc-text-3)] text-sm text-center py-4">No matches yet. Create one first.</p>
  )}
  </div>
  </AdminCard>
  )}
  {selected && (
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex items-center justify-between gap-4">
  <div>
  <p className="text-[var(--gc-text)] font-bold text-sm flex items-center gap-2">
  AI commentator
  {commentaryOn && (
  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 text-[var(--gc-green-ink)] animate-pulse">LIVE</span>
  )}
  </p>
  <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Har ball pe AI commentary + voice generate hogi</p>
  </div>
  <button
  onClick={() => toggleCommentary(!commentaryOn)}
  className={`relative w-14 h-7 rounded-full transition-all flex-shrink-0 ${commentaryOn ? 'bg-[var(--gc-green)] ' : 'bg-[var(--gc-border)]'}`}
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
  : <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">Choose a match above to control the score</div>
  }
  </div>
  );
}

// ── Setup Tab ────────────────────────────────────────────────
interface AddedWebrtcCam { matchId: string; cameraKey: string; name: string; invite: InviteInfo | null; }
interface SetupProps {
  onGoToStreams: () => void;
  matches?: { id: string; title: string }[];
  webrtcCams?: { matchId: string; cameraKey: string; name: string }[];
  onAddWebrtcCam?: (matchId: string, camName: string) => Promise<AddedWebrtcCam | null>;
  invites?: Record<string, InviteInfo>;
  onGenerateInvite?: (matchId: string, cameraKey: string, cameraName?: string) => Promise<InviteInfo | null>;
}
export function AdminSetupTab({
  onGoToStreams, matches = [], webrtcCams = [], onAddWebrtcCam, invites = {}, onGenerateInvite,
}: SetupProps) {
  const [webrtcMatchId, setWebrtcMatchId] = useState('');
  const [webrtcCamKey, setWebrtcCamKey] = useState('');
  const [camName, setCamName] = useState('');
  const [addingCam, setAddingCam] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const requestedRef = useRef<Set<string>>(new Set());
  const webrtcMatch = matches.find((m) => m.id === webrtcMatchId);
  const camOptions = webrtcCams.filter((c) => c.matchId === webrtcMatchId);
  const selectedCam = camOptions.find((c) => c.cameraKey === webrtcCamKey);
  const camKey = `${webrtcMatchId}:${webrtcCamKey}`;
  const invite = invites[camKey];

  // camera slot reset when match changes
  useEffect(() => { setWebrtcCamKey(''); }, [webrtcMatchId]);

  // Selecting a camera auto-generates its invite link (once per camera).
  useEffect(() => {
    if (!webrtcMatchId || !webrtcCamKey || invite || !onGenerateInvite) return;
    if (requestedRef.current.has(camKey)) return;
    requestedRef.current.add(camKey);
    setInviteBusy(true);
    onGenerateInvite(webrtcMatchId, webrtcCamKey, selectedCam?.name).finally(() => setInviteBusy(false));
  }, [camKey, webrtcMatchId, webrtcCamKey, invite, onGenerateInvite, selectedCam?.name]);

  async function addCam() {
    if (!onAddWebrtcCam || !camName.trim()) return;
    setAddingCam(true);
    const added = await onAddWebrtcCam(webrtcMatchId, camName);
    setAddingCam(false);
    if (!added) return;
    setCamName('');
    setWebrtcCamKey(added.cameraKey);
    if (added.invite) requestedRef.current.add(`${added.matchId}:${added.cameraKey}`);
  }

  async function regenerateInvite() {
    if (!onGenerateInvite || !webrtcMatchId || !webrtcCamKey) return;
    setInviteBusy(true);
    await onGenerateInvite(webrtcMatchId, webrtcCamKey, selectedCam?.name);
    setInviteBusy(false);
  }

  return (
  <div className="flex flex-col gap-4">

  {/* Go Live Camera (WebRTC) — gully mode */}
  <div className="flex flex-col gap-3">
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
  <div className="flex items-center gap-2.5">
  <span className="w-6 h-6 rounded-full bg-[var(--gc-ochre)] text-black text-xs font-black flex items-center justify-center flex-shrink-0">1</span>
  <p className="text-[var(--gc-text)] font-semibold text-sm">Apna ya dost ka Mobile Camera (WebRTC)</p>
  </div>

  <div className="pl-8 flex flex-col gap-2">
  <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Step 1 — Match chuno</p>
  <select className={selectCls} value={webrtcMatchId} onChange={(e) => setWebrtcMatchId(e.target.value)}>
  <option value="">-- Choose a match --</option>
  {matches.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
  </select>
  </div>

  {webrtcMatchId && camOptions.length > 0 && (
  <div className="pl-8 flex flex-col gap-2">
  <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Step 2 — Camera slot chuno</p>
  <select className={selectCls} value={webrtcCamKey} onChange={(e) => setWebrtcCamKey(e.target.value)}>
  <option value="">-- Choose camera slot --</option>
  {camOptions.map((c) => <option key={c.cameraKey} value={c.cameraKey}>{c.name} ({c.cameraKey})</option>)}
  </select>
  <p className="text-[var(--gc-text-3)] text-[10px]">Zyada angles chahiye? Streams tab se WebRTC camera add karo — har camera ka apna invite link banega.</p>
  </div>
  )}

  {webrtcMatchId && camOptions.length === 0 && (
  <div className="pl-8 flex flex-col gap-2">
  <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Step 2 — Naya camera banao</p>
  <p className="text-[var(--gc-text-3)] text-[11px]">Camera add hote hi uski row + invite link automatic ban jayegi.</p>
  <div className="flex gap-2">
  <input className={inputCls} placeholder="Camera name — e.g. Main Camera"
  value={camName} onChange={(e) => setCamName(e.target.value)}
  onKeyDown={(e) => { if (e.key === 'Enter' && camName.trim() && !addingCam) { e.preventDefault(); addCam(); } }} />
  <button
  className="px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-50 flex-shrink-0"
  disabled={addingCam || !camName.trim() || !onAddWebrtcCam}
  onClick={addCam}>
  {addingCam ? 'Adding…' : '+ Add Camera & Invite'}
  </button>
  </div>
  </div>
  )}

  {webrtcMatchId && webrtcCamKey && (
  <div className="pl-8 flex flex-col gap-2">
  <p className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Step 3 — Invite link bhejo</p>
  {invite ? (
  <InviteLinkBox invite={invite} onRegenerate={regenerateInvite} regenerating={inviteBusy} />
  ) : (
  <div className="flex flex-wrap items-center gap-2 text-[var(--gc-text-3)] text-xs">
  {inviteBusy && <span className="w-3.5 h-3.5 rounded-full border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] animate-spin" />}
  <span>{inviteBusy ? 'Invite link generate ho raha hai…' : 'Invite link abhi nahi bana.'}</span>
  {!inviteBusy && onGenerateInvite && (
  <button type="button" onClick={regenerateInvite}
  className="text-[10px] font-bold px-2 py-1 rounded-lg border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] hover:bg-[var(--gc-glass-field)] transition-colors">
  Retry — naya invite banao
  </button>
  )}
  </div>
  )}
  <p className="text-[var(--gc-text-3)] text-[10px]">
  Dost link kholega → camera allow karega → "Start Broadcasting" dabayega. Uske baad wo camera is match ke viewers ko live dikhega.
  </p>
  </div>
  )}
  </div>
  {webrtcMatchId && webrtcCamKey && (
  <WebRTCPublisher matchId={webrtcMatchId} cameraKey={webrtcCamKey} matchTitle={webrtcMatch?.title} cameraName={selectedCam?.name} />
  )}
  </div>
  {/* Option 2 — YouTube URL */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
  <div className="flex items-center gap-2.5">
  <span className="w-6 h-6 rounded-full bg-[var(--gc-ochre)] text-black text-xs font-black flex items-center justify-center flex-shrink-0">2</span>
  <p className="text-[var(--gc-text)] font-semibold text-sm">YouTube URL se dikhao</p>
  </div>
  <div className="pl-8 flex flex-col gap-2">
  <p className="text-[var(--gc-text-3)] text-xs">Kaun bhi YouTube live stream dikhana hai — uska page URL copy karo. URL aisa dikhta hai:</p>
  {['https://www.youtube.com/watch?v=XXXXXXXXXXX', 'https://www.youtube.com/live/XXXXXXXXXXX'].map(url => (
  <span key={url} className="font-mono text-xs text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/20 px-3 py-1.5 rounded-lg select-all">{url}</span>
  ))}
  <p className="text-[var(--gc-text-2)] text-xs">Phir Streams tab mein "Add Stream" karke yeh URL paste kar do — sab viewers is app mein live dekhenge.</p>
  <button onClick={onGoToStreams}
  className="bg-[var(--gc-ochre)] hover:opacity-85 text-black text-xs font-bold px-4 py-2 rounded-xl w-fit transition-all">
  → Streams Tab pe Jao
  </button>
  </div>
  </div>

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
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-2">
  <p className="text-[var(--gc-text-2)] text-xs uppercase tracking-widest">Choose a match for the ad break</p>
  <select className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
  value={adMatchId} onChange={e => setAdMatchId(e.target.value)}>
  <option value="">-- Choose a match --</option>
  {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
  </select>
  </div>

  {/* Ad break toggle */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex items-center justify-between gap-4">
  <div>
  <p className="text-[var(--gc-text)] font-bold text-sm">Ad Break Slider</p>
  <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Turn this on to show the ad slider to viewers</p>
  </div>
  <button onClick={() => onToggleAdBreak(!sliderActive)}
  className={`relative w-14 h-7 rounded-full transition-all flex-shrink-0 ${sliderActive ? 'bg-[var(--gc-green)] ' : 'bg-[var(--gc-border)]'}`}>
  <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${sliderActive ? 'left-8' : 'left-1'}`} />
  </button>
  </div>

  {/* Preview */}
  {activeAds.length > 0 && (
  <AdminCard title="Preview — what viewers will see">
  <AdSliderPreview ads={activeAds} />
  </AdminCard>
  )}

  {/* Upload */}
  <AdminCard title={`Upload new ads (${ads.length}/10)`}>
  {adSlots.length === 0 ? (
  <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl h-28 transition-all cursor-pointer ${
  ads.length >= 10 ? 'border-[var(--gc-border)] opacity-40 cursor-not-allowed' : 'border-[var(--gc-border)] hover:border-[var(--gc-ochre)]'
  }`}>
  <div className="flex flex-col items-center gap-2 text-[var(--gc-text-3)]">
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
  <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
  </svg>
  <span className="text-xs">{ads.length >= 10 ? 'Maximum 10 ads reached' : `Select images (up to ${10 - ads.length})`}</span>
  </div>
  <input type="file" accept="image/*" multiple className="hidden" disabled={ads.length >= 10}
  onChange={e => e.target.files && onAdFilesSelected(e.target.files)} />
  </label>
  ) : (
  <div className="flex flex-col gap-3">
  {adSlots.some(s => !s.tempId && !s.saved) && (
  <button onClick={onUploadAllSlots} disabled={adSlots.some(s => s.uploading)}
  className="w-full py-2 rounded-xl bg-[var(--gc-glass-lens)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold transition-all disabled:opacity-40">
  {adSlots.some(s => s.uploading) ? 'Uploading...' : `Upload ${adSlots.filter(s => !s.tempId).length} Image(s)`}
  </button>
  )}
  {adSlots.map((slot, i) => (
  <div key={i} className="flex gap-3 bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3">
  <div className="relative w-20 h-14 rounded-lg overflow-hidden flex-shrink-0">
  <img src={slot.preview} alt="" className="w-full h-full object-cover" />
  {slot.uploading && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></div>}
  {slot.saved && <div className="absolute inset-0 bg-[var(--gc-green)]/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg></div>}
  </div>
  <div className="flex flex-col gap-2 flex-1 min-w-0">
  <input placeholder="Ad Title *" value={slot.title} disabled={!slot.tempId || slot.saved}
  onChange={e => setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, title: e.target.value } : s))}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 transition-all" />
  <input placeholder="Click URL (optional)" value={slot.link} disabled={!slot.tempId || slot.saved}
  onChange={e => setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, link: e.target.value } : s))}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 transition-all" />
  </div>
  <button onClick={() => setAdSlots(prev => prev.filter((_, j) => j !== i))}
  className="text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] transition-colors flex-shrink-0 self-start mt-1">
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  </button>
  </div>
  ))}
  {adSlots.some(s => s.tempId && !s.saved) && (
  <button onClick={onSaveAllAds}
  disabled={adSaving || adSlots.filter(s => s.tempId && !s.saved).every(s => !s.title.trim())}
  className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-black font-bold text-sm transition-all disabled:opacity-40 ">
  {adSaving ? 'Saving...' : `Save ${adSlots.filter(s => s.tempId && s.title.trim() && !s.saved).length} Ad(s)`}
  </button>
  )}
  </div>
  )}
  </AdminCard>

  {/* Ads list */}
  <div className="flex flex-col gap-3">
  <div className="flex items-center justify-between px-1">
  <span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest">All Ads</span>
  <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{ads.length}/10</span>
  </div>
  {ads.length === 0 ? (
  <div className="text-center py-10 text-[var(--gc-text-3)] text-sm">No ads yet. Add one above.</div>
  ) : (
   ads.map((ad, i) => (
   <div key={ad.id}
   className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3 flex items-center gap-3"
   style={{ animationDelay: `${i * 45}ms`, animationFillMode: 'forwards' }}>
  <img src={ad.image_url} alt={ad.title} className="w-16 h-10 object-cover rounded-lg flex-shrink-0 border border-[var(--gc-border)]" />
  <div className="flex-1 min-w-0">
  <p className="text-[var(--gc-text)] text-sm font-medium truncate">{ad.title}</p>
  {ad.link_url && <p className="text-[var(--gc-text-3)] text-xs truncate">{ad.link_url}</p>}
  </div>
  <div className="flex items-center gap-2 flex-shrink-0">
  <button onClick={() => onToggleAd(ad.id, ad.is_active)}
  className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
  ad.is_active ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
  }`}>
  {ad.is_active ? 'ON' : 'OFF'}
  </button>
  <button onClick={() => onDeleteAd(ad.id)}
  className="w-7 h-7 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] flex items-center justify-center transition-all">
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
