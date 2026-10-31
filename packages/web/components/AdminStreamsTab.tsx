'use client';
import { useState, useEffect } from 'react';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import InviteLinkBox, { type InviteInfo } from './InviteLinkBox';

export type StreamSource = 'youtube' | 'webrtc';

interface Match { id: string; title: string; }
interface Stream {
  id: string; match_id: string; camera_name: string;
  rtmp_key: string; hls_url: string; stream_key: string; is_active: boolean;
  health_state?: string;
}

interface Props {
  matches: Match[];
  streams: Stream[];
  loading: boolean;
  sMatchId: string; setSMatchId: (v: string) => void;
  sCamName: string; setSCamName: (v: string) => void;
  sRtmpKey: string; setSRtmpKey: (v: string) => void;
  sHlsUrl: string;  setSHlsUrl:  (v: string) => void;
  sLoading: boolean;
  onCreateStream: (e: React.FormEvent, source: StreamSource) => void;
  onToggle: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onUpdateUrl: (id: string, url: string) => void;
  onForceReload: (matchId: string) => void;
  onInvite?: (s: Stream) => Promise<InviteInfo | null>;
  invites?: Record<string, InviteInfo>;
}

function StreamCard({ stream: s, matchTitle, index, isWebrtc, invite, onToggle, onDelete, onUpdateUrl, onForceReload, onInvite }: {
  stream: Stream; matchTitle: string; index: number; isWebrtc: boolean; invite?: InviteInfo;
  onToggle: () => void; onDelete: () => void;
  onUpdateUrl: (url: string) => void; onForceReload: () => void;
  onInvite?: () => Promise<InviteInfo | null>;
}) {
  const [editUrl, setEditUrl] = useState(s.hls_url);
  const [inviteBusy, setInviteBusy] = useState(false);
  useEffect(() => { setEditUrl(s.hls_url); }, [s.hls_url]);
  const dirty = editUrl.trim() !== s.hls_url;
  const isYT = editUrl.includes('youtube.com') || editUrl.includes('youtu.be');

  async function generateInvite() {
    if (!onInvite || inviteBusy) return;
    setInviteBusy(true);
    try { await onInvite(); } finally { setInviteBusy(false); }
  }

  return (
  <div
  className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl px-4 py-4 flex flex-col gap-3"
  style={{ animationDelay: `${index * 45}ms`, animationFillMode: 'forwards' }}
  >
  {/* Header */}
  <div className="flex items-start sm:items-center justify-between gap-2">
  <div className="flex items-center gap-2.5 min-w-0">
  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${s.is_active ? 'bg-[var(--gc-green)] animate-pulse' : 'bg-[var(--gc-border)]'}`} />
  <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0">
  <span className="text-[var(--gc-text)] font-semibold text-sm truncate">{s.camera_name}</span>
  <span className="text-[var(--gc-text-3)] text-xs truncate">— {matchTitle}</span>
  {(() => {
  const hs = s.health_state;
  if (!hs || hs === 'ok') return null;
  return hs === 'offline'
  ? <span className="text-[10px] bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/25 text-[var(--gc-live-ink)] px-2 py-0.5 rounded-full flex-shrink-0">⏸ offline</span>
  : <span className="text-[10px] bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 text-[var(--gc-ochre-ink)] px-2 py-0.5 rounded-full flex-shrink-0">⚡ unstable</span>;
  })()}
  </div>
  </div>
  <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
  {isWebrtc && (
  <span className="text-[var(--gc-ochre-ink)] text-[10px] bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 px-2 py-0.5 rounded-full flex-shrink-0">📱 WebRTC cam</span>
  )}
  <button onClick={onToggle}
  className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
  s.is_active
  ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)] hover:bg-[var(--gc-live-tint)] hover:border-[var(--gc-live)]/25 hover:text-[var(--gc-maroon-ink)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:bg-[var(--gc-green-tint)] hover:border-[var(--gc-green)]/30 hover:text-[var(--gc-green-ink)]'
  }`}>
  {s.is_active ? 'Deactivate' : 'Activate'}
  </button>
  <button onClick={onForceReload}
  className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] hover:bg-[var(--gc-ochre-tint)] transition-all">
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
  Reload
  </button>
  <button onClick={onDelete}
   className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] flex items-center justify-center transition-all">
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
  <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
  <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
  </svg>
  </button>
  </div>
  </div>

  {isWebrtc ? (
  <div className="flex flex-col gap-2.5 border-t border-[var(--gc-border)] pt-3">
  <p className="text-[var(--gc-text-3)] text-[11px]">
  WebRTC camera — koi stream URL nahi chahiye. Neeche invite link copy karke apne co-streamer ko bhejo; wo link kholke apne phone se live ho jayega.
  </p>
  {invite ? (
  <InviteLinkBox invite={invite} compact onRegenerate={generateInvite} regenerating={inviteBusy} />
  ) : (
  <button type="button" onClick={generateInvite} disabled={inviteBusy || !onInvite}
  className="self-start text-xs font-bold px-3 py-2 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] hover:opacity-85 disabled:opacity-50 transition-all">
  {inviteBusy ? 'Invite bana raha…' : '+ Generate invite link'}
  </button>
  )}
  </div>
  ) : (
  <div className="flex flex-col gap-1.5">
  <div className="flex items-center gap-2">
  <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Stream URL</span>
  {isYT && <span className="text-[10px] bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/25 text-[var(--gc-live-ink)] px-2 py-0.5 rounded-full">▶ YouTube</span>}
  {!isYT && editUrl && <span className="text-[10px] bg-[var(--gc-slate-tint)] border border-[var(--gc-slate)]/25 text-[var(--gc-slate-ink)] px-2 py-0.5 rounded-full">HLS</span>}
  </div>
  <div className="flex flex-col sm:flex-row gap-2">
  <input value={editUrl} onChange={e => setEditUrl(e.target.value)}
  placeholder="https://youtube.com/watch?v=... ya HLS URL"
  className="flex-1 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] font-mono outline-none focus:border-[var(--gc-ochre)] placeholder-[var(--gc-text-3)] min-w-0 transition-all" />
  <button onClick={() => onUpdateUrl(editUrl)} disabled={!dirty || !editUrl.trim()}
  className="w-full sm:w-auto text-xs bg-[var(--gc-ochre)] hover:opacity-85 disabled:opacity-30 disabled:cursor-not-allowed text-[var(--gc-bg)] font-bold px-4 py-2 rounded-xl transition-all">
  Save
  </button>
  </div>
  </div>
  )}
  </div>
  );
}

export default function AdminStreamsTab({
  matches, streams, loading, sMatchId, setSMatchId, sCamName, setSCamName,
  sRtmpKey, setSRtmpKey, sHlsUrl, setSHlsUrl, sLoading,
  onCreateStream, onToggle, onDelete, onUpdateUrl, onForceReload, onInvite, invites = {},
}: Props) {
  const [source, setSource] = useState<StreamSource>('youtube');

  return (
  <div className="flex flex-col gap-5">

  {/* Add stream form */}
  <AdminCard title="Add Stream to Match">
  <form
  onSubmit={(e) => {
    e.preventDefault();
    if (source === 'webrtc' && (!sMatchId || !sCamName.trim())) return;
    onCreateStream(e, source);
  }}
  className="flex flex-col gap-3">
  <div className="grid grid-cols-2 gap-2">
  <button type="button" onClick={() => setSource('youtube')}
  className={`py-2.5 rounded-xl text-xs font-bold border transition-all ${
    source === 'youtube'
      ? 'bg-[var(--gc-ochre)] border-transparent text-[var(--gc-bg)]'
      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
  }`}>
  ▶ YouTube / HLS
  </button>
  <button type="button" onClick={() => setSource('webrtc')}
  className={`py-2.5 rounded-xl text-xs font-bold border transition-all ${
    source === 'webrtc'
      ? 'bg-[var(--gc-ochre)] border-transparent text-[var(--gc-bg)]'
      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
  }`}>
  📱 WebRTC Camera
  </button>
  </div>

  <p className="text-[var(--gc-text-3)] text-[11px] leading-relaxed">
  {source === 'youtube'
    ? 'YouTube live ya HLS URL paste karo — viewers isi feed ko dekhenge.'
    : 'Camera add karte hi invite link auto-generate ho jayega. Wo link dost ko bhejo — uske phone pe publish page khulega aur wo seedha live ho jayega.'}
  </p>

  <select className={`${selectCls} w-full`} value={sMatchId} onChange={e => setSMatchId(e.target.value)} required>
  <option value="">-- Select Match --</option>
  {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
  </select>
  <input className={inputCls} placeholder="Camera Name (e.g. Main Camera)"
  value={sCamName} onChange={e => setSCamName(e.target.value)} required />
  {source === 'youtube' && (
  <input className={inputCls} placeholder="Stream URL — YouTube Live URL ya HLS URL"
  value={sHlsUrl} onChange={e => setSHlsUrl(e.target.value)} required />
  )}
  <button type="submit" disabled={sLoading || (source === 'webrtc' && (!sMatchId || !sCamName.trim()))}
  className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-50 ">
  {sLoading
    ? 'Adding...'
    : source === 'webrtc'
      ? '+ Add Camera & Generate Invite'
      : '+ Add Stream'}
  </button>
  </form>
  </AdminCard>

  {/* Streams list */}
  <div className="flex flex-col gap-3">
  <div className="flex items-center justify-between px-1">
  <span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest">All Streams</span>
  <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{streams.length} total</span>
  </div>
  {loading ? (
  <div className="flex justify-center py-12">
  <div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
  </div>
  ) : streams.length === 0 ? (
  <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No streams yet. Add one above.</div>
  ) : (
   streams.map((s, i) => {
   const matchTitle = matches.find(m => m.id === s.match_id)?.title || s.match_id;
   const isWebrtc = (s.hls_url || '').trim().toLowerCase() === 'webrtc';
   return (
   <StreamCard key={s.id} stream={s} matchTitle={matchTitle} index={i} isWebrtc={isWebrtc}
   invite={isWebrtc ? invites[`${s.match_id}:${s.rtmp_key}`] : undefined}
   onToggle={() => onToggle(s.id, s.is_active)}
  onDelete={() => onDelete(s.id)}
  onUpdateUrl={url => onUpdateUrl(s.id, url)}
  onForceReload={() => onForceReload(s.match_id)}
  onInvite={isWebrtc && onInvite ? () => onInvite(s) : undefined}
  />
  );
  })
  )}
  </div>
  </div>
  );
}
