'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import { PitchLoader } from './Ui';
import YouTubeGoLivePanel from './YouTubeGoLivePanel';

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
  sHlsUrl: string; setSHlsUrl: (v: string) => void;
  sLoading: boolean;
  onCreateStream: (e: React.FormEvent) => void;
  onToggle: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onUpdateUrl: (id: string, url: string) => void;
  onForceReload: (matchId: string) => void;
  token?: string | null;
  onStreamCreated?: () => void;
}

function StreamCard({ stream: s, matchTitle, index, onToggle, onDelete, onUpdateUrl, onForceReload }: {
  stream: Stream; matchTitle: string; index: number;
  onToggle: () => void; onDelete: () => Promise<void> | void;
  onUpdateUrl: (url: string) => void; onForceReload: () => void;
}) {
  const [editUrl, setEditUrl] = useState(s.hls_url);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { setEditUrl(s.hls_url); }, [s.hls_url]);
  const dirty = editUrl.trim() !== s.hls_url;
  const isYT = editUrl.includes('youtube.com') || editUrl.includes('youtu.be');

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete();
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <div className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-4" style={{ animationDelay: `${index * 45}ms`, animationFillMode: 'forwards' }}>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold uppercase tracking-[0.05em]">
            <span className={s.is_active ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-text-3)]'}>
              {s.is_active ? 'Active' : 'Paused'}
            </span>
            {isYT && (
              <>
                <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
                <span className="text-[var(--gc-live-ink)]">YouTube</span>
              </>
            )}
            {!isYT && editUrl && (
              <>
                <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
                <span className="text-[var(--gc-slate-ink)]">HLS</span>
              </>
            )}
            {s.health_state && s.health_state !== 'ok' && (
              <>
                <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
                <span className={s.health_state === 'offline' ? 'text-[var(--gc-live-ink)]' : 'text-[var(--gc-ochre-ink)]'}>
                  {s.health_state}
                </span>
              </>
            )}
          </div>
          <h3 className="text-[var(--gc-text)] font-semibold text-[15px] leading-snug truncate">{s.camera_name}</h3>
          <p className="text-[var(--gc-text-3)] text-xs truncate">{matchTitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button type="button" onClick={onToggle} className={`min-h-[38px] text-xs font-medium px-3 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${s.is_active ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)] hover:bg-[var(--gc-live-tint)] hover:border-[var(--gc-live)]/25 hover:text-[var(--gc-maroon-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:bg-[var(--gc-green-tint)] hover:border-[var(--gc-green)]/30 hover:text-[var(--gc-green-ink)]'}`}>
            {s.is_active ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" onClick={onForceReload} className="min-h-[38px] text-xs font-medium px-3 rounded-lg border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] hover:bg-[var(--gc-ochre-tint)] whitespace-nowrap transition-colors cursor-pointer">
            Reload
          </button>
          {confirmingDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[38px] text-xs font-semibold px-3 rounded-lg bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/45 text-[var(--gc-live-ink)] hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {deleting ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className="min-h-[38px] text-xs font-medium px-2.5 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="min-h-[38px] text-xs font-medium px-3 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] transition-colors cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1.5 pt-3 border-t border-[var(--gc-border)]">
        <label className="text-[var(--gc-text-3)] text-[11px] font-medium uppercase tracking-[0.05em]">Stream URL</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={editUrl} onChange={e => setEditUrl(e.target.value)} placeholder="https://youtube.com/watch?v=... or HLS URL" className="flex-1 min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] font-mono outline-none focus:border-[var(--gc-ochre)] placeholder-[var(--gc-text-3)] min-w-0 transition-colors" />
          <button type="button" onClick={() => onUpdateUrl(editUrl)} disabled={!dirty || !editUrl.trim()} className="w-full sm:w-auto min-h-[40px] text-xs bg-[var(--gc-ochre)] hover:opacity-85 disabled:opacity-30 disabled:cursor-not-allowed text-[var(--gc-bg)] font-semibold px-4 rounded-xl whitespace-nowrap transition-opacity cursor-pointer">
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
  token, onStreamCreated,
}: Props) {
  return (
    <div className="flex flex-col gap-6">
      {/* Direct jump to dedicated Live Studio (PRISM/OBS 2-step + phone backup) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 py-3">
        <p className="text-xs text-[var(--gc-text-2)] leading-relaxed">
          Going live from phone or PRISM/OBS? Use the dedicated 2-step Live Studio.
        </p>
        <Link
          href={sMatchId ? `/admin/live?matchId=${encodeURIComponent(sMatchId)}` : '/admin/live'}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-xs font-semibold hover:brightness-110 transition-all whitespace-nowrap shrink-0"
        >
          Open Live Studio →
        </Link>
      </div>

      {/* One-click YouTube OAuth + Go Live */}
      <YouTubeGoLivePanel
        matches={matches}
        selectedMatchId={sMatchId}
        token={token}
        onStreamCreated={() => onStreamCreated?.()}
      />

      {/* Add stream form */}
      <AdminCard title="Add Stream to Match">
        <form onSubmit={onCreateStream} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <p className="md:col-span-2 text-[var(--gc-text-3)] text-xs leading-relaxed">Paste a YouTube Live or HLS stream URL — viewers will watch this feed.</p>
          <select className={selectCls} value={sMatchId} onChange={e => setSMatchId(e.target.value)} required>
            <option value="">-- Select Match --</option>
            {matches.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          <input className={inputCls} placeholder="Camera Name (e.g. Main Camera)" value={sCamName} onChange={e => setSCamName(e.target.value)} required />
          <div className="md:col-span-2 flex flex-col sm:flex-row gap-3">
            <input className={`${inputCls} flex-1`} placeholder="Stream URL — YouTube Live URL or HLS URL" value={sHlsUrl} onChange={e => setSHlsUrl(e.target.value)} required />
            <button type="submit" disabled={sLoading} className="min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm whitespace-nowrap shrink-0 transition-opacity disabled:opacity-50">
              {sLoading ? 'Adding…' : '+ Add Stream'}
            </button>
          </div>
        </form>
      </AdminCard>

      {/* Streams list */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">All Streams</h2>
          <span className="text-[12.5px] text-[var(--gc-text-3)] tabular-nums">{streams.length} total</span>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <PitchLoader sm text="Loading streams…" />
          </div>
        ) : streams.length === 0 ? (
          <div className="text-center py-12 rounded-2xl border border-dashed border-[var(--gc-border)] text-[var(--gc-text-3)] text-sm">No streams yet. Add one above.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {streams.map((s, i) => {
              const matchTitle = matches.find(m => m.id === s.match_id)?.title || s.match_id;
              return (
                <StreamCard key={s.id} stream={s} matchTitle={matchTitle} index={i}
                  onToggle={() => onToggle(s.id, s.is_active)}
                  onDelete={() => onDelete(s.id)}
                  onUpdateUrl={url => onUpdateUrl(s.id, url)}
                  onForceReload={() => onForceReload(s.match_id)}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
