'use client';
import { useState, useEffect } from 'react';
import { AdminCard, inputCls, selectCls } from './AdminShared';

interface Match { id: string; title: string; }
interface Stream {
  id: string; match_id: string; camera_name: string;
  rtmp_key: string; hls_url: string; stream_key: string; is_active: boolean;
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
  onCreateStream: (e: React.FormEvent) => void;
  onToggle: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onUpdateUrl: (id: string, url: string) => void;
  onForceReload: (matchId: string) => void;
}

function StreamCard({ stream: s, matchTitle, onToggle, onDelete, onUpdateUrl, onForceReload }: {
  stream: Stream; matchTitle: string;
  onToggle: () => void; onDelete: () => void;
  onUpdateUrl: (url: string) => void; onForceReload: () => void;
}) {
  const [editUrl, setEditUrl] = useState(s.hls_url);
  useEffect(() => { setEditUrl(s.hls_url); }, [s.hls_url]);
  const dirty = editUrl.trim() !== s.hls_url;
  const isYT = editUrl.includes('youtube.com') || editUrl.includes('youtu.be');

  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl px-4 py-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-start sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${s.is_active ? 'bg-green-500 animate-pulse' : 'bg-zinc-700'}`} />
          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0">
            <span className="text-white font-semibold text-sm truncate">{s.camera_name}</span>
            <span className="text-zinc-600 text-xs truncate">— {matchTitle}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          <button onClick={onToggle}
            className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all ${
              s.is_active
                ? 'bg-green-500/10 border-green-500/25 text-green-400 hover:bg-red-500/10 hover:border-red-500/25 hover:text-red-400'
                : 'bg-white/[0.04] border-white/[0.07] text-zinc-500 hover:bg-green-500/10 hover:border-green-500/25 hover:text-green-400'
            }`}>
            {s.is_active ? 'Deactivate' : 'Activate'}
          </button>
          <button onClick={onForceReload}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-orange-500/25 text-orange-400 hover:bg-orange-500/10 transition-all">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            Reload
          </button>
          <button onClick={onDelete}
            className="w-7 h-7 rounded-lg bg-white/[0.03] hover:bg-red-500/10 border border-white/[0.06] hover:border-red-500/20 text-zinc-600 hover:text-red-400 flex items-center justify-center transition-all">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
              <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
            </svg>
          </button>
        </div>
      </div>

      {/* URL editor */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-zinc-600 text-[10px] uppercase tracking-wider">Stream URL</span>
          {isYT && <span className="text-[10px] bg-red-500/10 border border-red-500/20 text-red-400 px-2 py-0.5 rounded-full">▶ YouTube</span>}
          {!isYT && editUrl && <span className="text-[10px] bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded-full">HLS</span>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={editUrl} onChange={e => setEditUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=... ya HLS URL"
            className="flex-1 bg-white/[0.04] border border-white/[0.07] rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-yellow-500/40 placeholder-zinc-700 min-w-0 transition-all" />
          <button onClick={() => onUpdateUrl(editUrl)} disabled={!dirty || !editUrl.trim()}
            className="w-full sm:w-auto text-xs bg-yellow-500 hover:bg-yellow-400 disabled:opacity-30 disabled:cursor-not-allowed text-black font-bold px-4 py-2 rounded-xl transition-all">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminStreamsTab({
  matches, streams, loading, sMatchId, setSMatchId, sCamName, setSCamName,
  sRtmpKey, setSRtmpKey, sHlsUrl, setSHlsUrl, sLoading,
  onCreateStream, onToggle, onDelete, onUpdateUrl, onForceReload,
}: Props) {
  return (
    <div className="flex flex-col gap-5">

      {/* Add stream form */}
      <AdminCard title="Add Stream to Match">
        <form onSubmit={onCreateStream} className="flex flex-col gap-3">
          <select className={`${selectCls} w-full`} value={sMatchId} onChange={e => setSMatchId(e.target.value)} required>
            <option value="">-- Select Match --</option>
            {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          <input className={inputCls} placeholder="Camera Name (e.g. Main Camera)"
            value={sCamName} onChange={e => setSCamName(e.target.value)} required />
          <input className={inputCls} placeholder="Stream URL — YouTube Live URL ya HLS URL"
            value={sHlsUrl} onChange={e => setSHlsUrl(e.target.value)} required />
          <button type="submit" disabled={sLoading}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-black font-bold text-sm transition-all disabled:opacity-50 shadow-lg shadow-yellow-500/20">
            {sLoading ? 'Adding...' : '+ Add Stream'}
          </button>
        </form>
      </AdminCard>

      {/* Streams list */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-zinc-500 text-xs uppercase tracking-widest">All Streams</span>
          <span className="text-zinc-600 text-xs tabular-nums">{streams.length} total</span>
        </div>
        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-2 border-white/[0.06] border-t-yellow-500 rounded-full animate-spin" />
          </div>
        ) : streams.length === 0 ? (
          <div className="text-center py-12 text-zinc-700 text-sm">No streams yet. Add one above.</div>
        ) : (
          streams.map(s => {
            const matchTitle = matches.find(m => m.id === s.match_id)?.title || s.match_id;
            return (
              <StreamCard key={s.id} stream={s} matchTitle={matchTitle}
                onToggle={() => onToggle(s.id, s.is_active)}
                onDelete={() => onDelete(s.id)}
                onUpdateUrl={url => onUpdateUrl(s.id, url)}
                onForceReload={() => onForceReload(s.match_id)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}
