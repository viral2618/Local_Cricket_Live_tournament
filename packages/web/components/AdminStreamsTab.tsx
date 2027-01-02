'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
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

interface SavedBroadcastEntry {
  broadcastId: string;
  streamId: string;
  purpose: 'match' | 'auction' | 'opening' | 'champion';
  matchId: string | null;
  title: string;
  cameraName: string;
  watchUrl: string;
  rtmpServerUrl: string;
  streamKey: string;
  rtmpFullUrl: string;
  privacyStatus: 'unlisted' | 'public';
  createdAt: string;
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

function extractYtId(url: string): string {
  const s = String(url || '').trim();
  const m = s.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
  return m ? m[1] : '';
}

function maskKey(key: string): string {
  const clean = String(key || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

function purposeBadge(purpose: SavedBroadcastEntry['purpose']): { label: string; cls: string; href?: string; hrefLabel?: string } {
  if (purpose === 'auction') {
    return {
      label: 'Auction',
      cls: 'text-[var(--gc-ochre-ink)]',
      href: '/admin/auction',
      hrefLabel: 'Open Auction →',
    };
  }
  if (purpose === 'opening') {
    return {
      label: 'Opening Ceremony',
      cls: 'text-amber-300',
      href: '/admin/events',
      hrefLabel: 'Open Opening / Final →',
    };
  }
  if (purpose === 'champion') {
    return {
      label: 'Final Champion',
      cls: 'text-amber-300',
      href: '/admin/events',
      hrefLabel: 'Open Opening / Final →',
    };
  }
  return { label: 'YouTube', cls: 'text-[var(--gc-live-ink)]' };
}

function SavedKeyBackupRow({ entry }: { entry: SavedBroadcastEntry }) {
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (label: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopied(label);
    window.setTimeout(() => setCopied((cur) => (cur === label ? null : cur)), 1600);
  };

  if (!entry.rtmpServerUrl && !entry.streamKey) return null;

  return (
    <div className="rounded-xl border border-amber-400/30 bg-[var(--gc-sunken)] p-3 flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-amber-300">
          Saved RTMP &amp; Stream Key (Admin Only)
        </span>
        {entry.rtmpFullUrl && (
          <button
            type="button"
            onClick={() => copy('full', entry.rtmpFullUrl)}
            className="min-h-[28px] px-2.5 rounded-lg border border-amber-400/35 bg-black/40 text-[10.5px] font-semibold text-amber-200 hover:bg-black/70 cursor-pointer"
          >
            {copied === 'full' ? 'Copied Full!' : 'Copy Full RTMP'}
          </button>
        )}
      </div>
      {entry.rtmpServerUrl && (
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[10.5px] text-[var(--gc-text-3)]">RTMP URL</span>
          <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2 py-1 font-mono text-[11px] text-[var(--gc-text)]">
            {entry.rtmpServerUrl}
          </code>
          <button
            type="button"
            onClick={() => copy('rtmp', entry.rtmpServerUrl)}
            className="min-h-[28px] shrink-0 px-2.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[10.5px] font-semibold text-[var(--gc-text)] cursor-pointer"
          >
            {copied === 'rtmp' ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      {entry.streamKey && (
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-[10.5px] text-[var(--gc-text-3)]">Key</span>
          <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2 py-1 font-mono text-[11px] text-[var(--gc-text)]">
            {showKey ? entry.streamKey : maskKey(entry.streamKey)}
          </code>
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            className="min-h-[28px] shrink-0 px-2 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[10.5px] font-semibold text-[var(--gc-text-2)] cursor-pointer"
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
          <button
            type="button"
            onClick={() => copy('key', entry.streamKey)}
            className="min-h-[28px] shrink-0 px-2.5 rounded-lg bg-[var(--gc-ochre)] text-[#0d111f] text-[10.5px] font-bold cursor-pointer"
          >
            {copied === 'key' ? 'Copied!' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}

function StandaloneSavedCard({
  entry,
  index,
  onDelete,
  onSendToCeremony,
}: {
  entry: SavedBroadcastEntry;
  index: number;
  onDelete: (broadcastId: string) => Promise<void>;
  onSendToCeremony?: (entry: SavedBroadcastEntry, kind: 'opening' | 'champion') => Promise<string | null>;
}) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const badge = purposeBadge(entry.purpose);
  const isCeremony = entry.purpose === 'opening' || entry.purpose === 'champion';

  const handleSend = async () => {
    if (!onSendToCeremony || !isCeremony) return;
    setSending(true);
    setSentNote(null);
    try {
      const msg = await onSendToCeremony(entry, entry.purpose as 'opening' | 'champion');
      setSentNote(msg);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(entry.broadcastId);
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <div
      className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-amber-400/30 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
      style={{ animationDelay: `${index * 45}ms`, animationFillMode: 'forwards' }}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold uppercase tracking-[0.05em]">
            <span className={badge.cls}>{badge.label}</span>
            <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
            <span className="text-[var(--gc-live-ink)]">YouTube</span>
            <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
            <span className="text-[var(--gc-text-3)]">{entry.privacyStatus}</span>
          </div>
          <h3 className="text-[var(--gc-text)] font-semibold text-[15px] leading-snug truncate">
            {entry.title || entry.cameraName}
          </h3>
          <p className="text-[var(--gc-text-3)] text-xs truncate">
            Angle: {entry.cameraName}
            {entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleString()}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {badge.href && (
            <Link
              href={badge.href}
              className="inline-flex items-center min-h-[36px] text-xs font-semibold px-3 rounded-lg border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] whitespace-nowrap"
            >
              {badge.hrefLabel}
            </Link>
          )}
          {confirmingDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="min-h-[36px] text-xs font-semibold px-3 rounded-lg bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/45 text-[var(--gc-live-ink)] cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className="min-h-[36px] text-xs font-medium px-2.5 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text-2)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="min-h-[36px] text-xs font-medium px-3 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 pt-3 border-t border-[var(--gc-border)]">
        <label className="text-[var(--gc-text-3)] text-[11px] font-medium uppercase tracking-[0.05em]">
          YouTube Watch URL
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            readOnly
            value={entry.watchUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-1.5 text-xs text-[var(--gc-text)] font-mono outline-none min-w-0"
          />
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(entry.watchUrl).catch(() => {});
                setCopiedUrl(true);
                window.setTimeout(() => setCopiedUrl(false), 1600);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold cursor-pointer"
            >
              {copiedUrl ? 'Copied!' : 'Copy URL'}
            </button>
            <a
              href={entry.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center min-h-[38px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs font-semibold text-[var(--gc-text)]"
            >
              Open
            </a>
          </div>
        </div>
        {isCeremony && onSendToCeremony && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSend()}
              className="min-h-[34px] px-3 rounded-lg bg-gradient-to-r from-amber-300 to-yellow-500 text-black text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {sending
                ? 'Linking…'
                : entry.purpose === 'opening'
                ? 'Send to Opening Ceremony'
                : 'Send to Final Champion'}
            </button>
            {sentNote && (
              <span className="text-[11px] font-semibold text-[var(--gc-green-ink)]">
                {sentNote}
              </span>
            )}
          </div>
        )}
      </div>

      <SavedKeyBackupRow entry={entry} />
    </div>
  );
}

function StreamCard({ stream: s, matchTitle, savedBackup, index, onToggle, onDelete, onUpdateUrl, onForceReload }: {
  stream: Stream; matchTitle: string; savedBackup?: SavedBroadcastEntry; index: number;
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
      {savedBackup && <SavedKeyBackupRow entry={savedBackup} />}
    </div>
  );
}

export default function AdminStreamsTab({
  matches, streams, loading, sMatchId, setSMatchId, sCamName, setSCamName,
  sRtmpKey, setSRtmpKey, sHlsUrl, setSHlsUrl, sLoading,
  onCreateStream, onToggle, onDelete, onUpdateUrl, onForceReload,
  token, onStreamCreated,
}: Props) {
  const [savedBroadcasts, setSavedBroadcasts] = useState<SavedBroadcastEntry[]>([]);
  const [vaultTick, setVaultTick] = useState(0);

  const loadSavedBroadcasts = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/youtube/saved-streams', {
        credentials: 'include',
        cache: 'no-store',
        headers,
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.streams)) {
        setSavedBroadcasts(data.streams as SavedBroadcastEntry[]);
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    void loadSavedBroadcasts();
  }, [loadSavedBroadcasts, vaultTick, streams.length]);

  const handleDeleteSaved = async (broadcastId: string) => {
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`/api/youtube/saved-streams/${encodeURIComponent(broadcastId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        setSavedBroadcasts((prev) => prev.filter((item) => item.broadcastId !== broadcastId));
      }
    } catch {}
  };

  const handleSendToCeremony = async (
    entry: SavedBroadcastEntry,
    targetKind: 'opening' | 'champion'
  ): Promise<string> => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const listRes = await fetch('/api/admin/events', { headers, credentials: 'include', cache: 'no-store' });
      const listData = await listRes.json().catch(() => ({}));
      if (!listRes.ok) return listData?.error || 'Could not load events.';
      const list = Array.isArray(listData?.streams) ? listData.streams : [];
      const existing = list.find((s: any) => s.kind === targetKind);

      if (existing) {
        const res = await fetch(`/api/admin/events/${encodeURIComponent(existing.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers,
          body: JSON.stringify({ youtubeUrl: entry.watchUrl }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          return errData?.error || 'Failed to update slot.';
        }
        return `Updated ${targetKind === 'opening' ? 'Opening Ceremony' : 'Final Champion'}!`;
      }

      const res = await fetch('/api/admin/events', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          id: targetKind === 'opening' ? 'opening-ceremony' : 'final-champion',
          title: entry.title || (targetKind === 'opening' ? 'Opening Ceremony — Match Kickoff' : 'Grand Finale — Champion Ceremony'),
          kind: targetKind,
          status: 'upcoming',
          headline: targetKind === 'opening' ? 'OPENING NIGHT' : 'ONE LAST BATTLE',
          youtubeUrl: entry.watchUrl,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return errData?.error || 'Failed to create slot.';
      }
      return `Added to ${targetKind === 'opening' ? 'Opening Ceremony' : 'Final Champion'}!`;
    } catch {
      return 'Network error — try again.';
    }
  };

  // Match vault entries to existing DB match streams so keys recover inside their Match card too.
  // Any non-match entry (Auction, Opening Ceremony, Final Champion) or unattached stream displays directly in All Streams.
  const { backupByStreamId, standaloneSaved } = useMemo(() => {
    const byBroadcastId = new Map<string, SavedBroadcastEntry>();
    for (const entry of savedBroadcasts) {
      byBroadcastId.set(entry.broadcastId, entry);
    }
    const matchedBroadcastIds = new Set<string>();
    const map = new Map<string, SavedBroadcastEntry>();

    for (const s of streams) {
      const sk = String(s.stream_key || '');
      let found: SavedBroadcastEntry | undefined;
      if (sk.startsWith('yt_')) {
        found = byBroadcastId.get(sk.slice(3));
      }
      if (!found) {
        const vid = extractYtId(s.hls_url);
        if (vid) found = byBroadcastId.get(vid);
      }
      if (found) {
        map.set(s.id, found);
        matchedBroadcastIds.add(found.broadcastId);
      }
    }

    const standalone = savedBroadcasts.filter((e) => !matchedBroadcastIds.has(e.broadcastId));
    return { backupByStreamId: map, standaloneSaved: standalone };
  }, [savedBroadcasts, streams]);

  const totalCount = streams.length + standaloneSaved.length;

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
        onStreamCreated={() => {
          setVaultTick((t) => t + 1);
          onStreamCreated?.();
        }}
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

      {/* Streams list — shows ALL Match streams AND standalone Auction / Opening / Final streams with saved keys */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">All Streams</h2>
          <span className="text-[12.5px] text-[var(--gc-text-3)] tabular-nums">{totalCount} total</span>
        </div>

        {loading && standaloneSaved.length === 0 ? (
          <div className="flex justify-center py-12">
            <PitchLoader sm text="Loading streams…" />
          </div>
        ) : totalCount === 0 ? (
          <div className="text-center py-12 rounded-2xl border border-dashed border-[var(--gc-border)] text-[var(--gc-text-3)] text-sm">No streams yet. Add one above.</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {standaloneSaved.map((entry, i) => (
              <StandaloneSavedCard
                key={`saved-${entry.broadcastId}`}
                entry={entry}
                index={i}
                onDelete={handleDeleteSaved}
                onSendToCeremony={handleSendToCeremony}
              />
            ))}
            {streams.map((s, i) => {
              const matchTitle = matches.find(m => m.id === s.match_id)?.title || s.match_id;
              return (
                <StreamCard key={s.id} stream={s} matchTitle={matchTitle}
                  savedBackup={backupByStreamId.get(s.id)}
                  index={standaloneSaved.length + i}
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
