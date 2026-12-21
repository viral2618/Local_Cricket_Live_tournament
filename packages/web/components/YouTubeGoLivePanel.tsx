'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import { Icon } from './Icon';

interface MatchOption {
  id: string;
  title: string;
}

interface YouTubeBroadcastSummary {
  id: string;
  title: string;
  lifeCycleStatus: string;
  privacyStatus: string;
  watchUrl: string;
  boundStreamId: string | null;
}

interface YouTubeStatus {
  connected: boolean;
  configured: boolean;
  redirectUri: string;
  channelId?: string;
  channelTitle?: string;
  channelThumbnail?: string;
  hasChannel?: boolean;
  liveEnabled?: boolean;
  setupError?: string;
  broadcasts?: YouTubeBroadcastSummary[];
}

interface LiveSession {
  broadcastId: string;
  streamId: string;
  watchUrl: string;
  embedUrl: string;
  rtmpServerUrl: string;
  streamKey: string;
  rtmpFullUrl: string;
  privacyStatus: 'unlisted' | 'public';
  latencyPreference: 'ultraLow' | 'low' | 'normal';
  syncDelaySec: number;
  savedToMatch: boolean;
  matchStreamId: string | null;
}

interface Props {
  matches: MatchOption[];
  selectedMatchId: string;
  token?: string | null;
  onStreamCreated: () => void;
}

export default function YouTubeGoLivePanel({
  matches,
  selectedMatchId,
  token,
  onStreamCreated,
}: Props) {
  const [status, setStatus] = useState<YouTubeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [matchId, setMatchId] = useState(selectedMatchId || '');
  const [cameraName, setCameraName] = useState('Main Camera');
  const [title, setTitle] = useState('');
  const [privacy, setPrivacy] = useState<'unlisted' | 'public'>('unlisted');
  const [latency, setLatency] = useState<'ultraLow' | 'low' | 'normal'>('ultraLow');

  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [ingestState, setIngestState] = useState<{
    streamStatus: string;
    healthStatus: string;
    lifeCycleStatus: string;
  } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (selectedMatchId) {
      setMatchId(selectedMatchId);
      const found = matches.find((m) => m.id === selectedMatchId);
      if (found && !title) setTitle(found.title);
    }
  }, [selectedMatchId, matches]);

  const fetchStatus = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/youtube/status', {
        credentials: 'include',
        cache: 'no-store',
      });
      const raw = await res.text();
      let data: any = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = null;
      }
      if (res.ok && data) {
        setStatus(data);
        setError('');
      } else if (data?.error) {
        setError(data.error);
      } else if (res.status === 404) {
        setError('YouTube API proxy (/api/youtube/status) is not deployed yet on this web build. Push latest code & redeploy Vercel.');
      } else {
        setError(`YouTube setup API returned HTTP ${res.status}.`);
      }
    } catch {
      setError('Could not reach YouTube setup API.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Listen for OAuth popup completion with strict same-origin & source validation
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const type = event.data?.type;
      if (type === 'OAUTH_AUTH_SUCCESS') {
        setConnecting(false);
        setError('');
        setNotice('YouTube account connected.');
        popupRef.current = null;
        fetchStatus();
      } else if (type === 'OAUTH_AUTH_ERROR') {
        setConnecting(false);
        setError(event.data?.error || 'YouTube connection failed.');
        popupRef.current = null;
      }
    }
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchStatus]);

  // Poll camera ingest health while a live session is active
  useEffect(() => {
    if (!liveSession) return;
    let active = true;
    const check = async () => {
      try {
        const res = await fetch(
          `/api/youtube/stream-status/${encodeURIComponent(liveSession.streamId)}?broadcastId=${encodeURIComponent(liveSession.broadcastId)}`,
          { credentials: 'include', cache: 'no-store' }
        );
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active) setIngestState(data);
      } catch {}
    };
    check();
    const id = setInterval(check, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [liveSession]);

  async function handleConnect() {
    setError('');
    setNotice('');
    setConnecting(true);
    try {
      const res = await fetch('/api/youtube/auth/url', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        setError(data?.error || 'Unable to start Google sign-in.');
        setConnecting(false);
        return;
      }
      const popup = window.open(data.url, 'yt_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setError('Popup was blocked. Please allow popups for this site and try again.');
        setConnecting(false);
        return;
      }
      popupRef.current = popup;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(() => {
        if (popup.closed) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          popupRef.current = null;
          setConnecting(false);
          fetchStatus();
        }
      }, 600);
    } catch {
      setError('Failed to open Google sign-in.');
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    setError('');
    setNotice('');
    try {
      await fetch('/api/youtube/disconnect', {
        method: 'POST',
        credentials: 'include',
      });
      setLiveSession(null);
      setIngestState(null);
      setNotice('YouTube account disconnected.');
      fetchStatus();
    } catch {
      setError('Failed to disconnect YouTube.');
    }
  }

  async function handleGoLive(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    const effectiveTitle =
      title.trim() || matches.find((m) => m.id === matchId)?.title || '';
    if (!effectiveTitle) {
      setError('Select a match or enter a broadcast title.');
      return;
    }

    setCreating(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/youtube/go-live', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          matchId: matchId || undefined,
          title: effectiveTitle,
          privacyStatus: privacy,
          latencyPreference: latency,
          cameraName: cameraName.trim() || 'Main Camera',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Failed to create YouTube broadcast.');
        return;
      }
      setLiveSession(data);
      setIngestState({ streamStatus: 'ready', healthStatus: 'noData', lifeCycleStatus: 'created' });
      setNotice(
        data.savedToMatch
          ? `YouTube broadcast created and attached to the match! Sync delay set to ${data.syncDelaySec}s.`
          : 'YouTube broadcast created! Copy the RTMP details below into your camera app.'
      );
      if (data.savedToMatch) onStreamCreated();
    } catch {
      setError('Network error while creating YouTube broadcast.');
    } finally {
      setCreating(false);
    }
  }

  async function handleTransition(broadcastStatus: 'live' | 'complete') {
    if (!liveSession) return;
    setError('');
    setNotice('');
    setTransitioning(true);
    try {
      const res = await fetch('/api/youtube/transition', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broadcastId: liveSession.broadcastId,
          broadcastStatus,
          latencyPreference: liveSession.latencyPreference,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || `Could not switch broadcast to ${broadcastStatus}.`);
        return;
      }
      setIngestState((prev) => ({
        streamStatus: prev?.streamStatus || 'active',
        healthStatus: prev?.healthStatus || 'good',
        lifeCycleStatus: data.lifeCycleStatus,
      }));
      setNotice(
        broadcastStatus === 'live'
          ? 'Broadcast is LIVE and scoreboard epoch is synced!'
          : 'Broadcast ended. Replay is saved automatically on YouTube.'
      );
    } catch {
      setError('Network error while updating broadcast status.');
    } finally {
      setTransitioning(false);
    }
  }

  function copyValue(label: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1600);
  }

  const callbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/youtube/callback`
      : status?.redirectUri || '/api/youtube/callback';

  return (
    <AdminCard title="YouTube Direct Go Live">
      <div className="flex flex-col gap-3">
        <p className="text-[var(--gc-text-3)] text-[11px] leading-relaxed">
          Connect your YouTube account once — GullyCast creates the broadcast, grabs the stream URL
          automatically, attaches it to your match, and locks the live score sync delay for viewers.
        </p>

        {error && (
          <div className="rounded-xl border border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] px-3 py-2 text-xs text-[var(--gc-live-ink)]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] px-3 py-2 text-xs text-[var(--gc-green-ink)]">
            {notice}
          </div>
        )}

        {checking ? (
          <div className="text-xs text-[var(--gc-text-3)] py-2">Checking YouTube connection…</div>
        ) : !status?.configured ? (
          <div className="rounded-xl border border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] px-3.5 py-3 flex flex-col gap-2 text-xs text-[var(--gc-text-2)]">
            <div className="font-semibold text-[var(--gc-ochre-ink)]">
              Google OAuth setup needed for auto Go Live
            </div>
            <p className="leading-relaxed">
              Add <code className="font-mono text-[var(--gc-text)]">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono text-[var(--gc-text)]">GOOGLE_CLIENT_SECRET</code> in your
              environment secrets, and add this authorized redirect URI in Google Cloud Console:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--gc-text)]">
                {callbackUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue('cb', callbackUrl)}
                className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px] font-semibold text-[var(--gc-text)]"
              >
                {copiedField === 'cb' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        ) : !status.connected ? (
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--gc-live)] hover:opacity-90 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <Icon name="video" size={16} />
            <span>{connecting ? 'Waiting for Google sign-in…' : 'Connect YouTube Account'}</span>
          </button>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Connected channel + setup check */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {status.channelThumbnail ? (
                  <img
                    src={status.channelThumbnail}
                    alt={status.channelTitle || 'YouTube channel'}
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-[var(--gc-border)]"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] grid place-items-center shrink-0">
                    <Icon name="video" size={15} />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--gc-text)] truncate">
                    {status.channelTitle || 'YouTube connected'}
                  </div>
                  <div className="text-[11px] text-[var(--gc-text-3)]">
                    {status.liveEnabled
                      ? 'Ready for live streaming'
                      : 'Live streaming not enabled on channel yet'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={fetchStatus}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                >
                  Recheck
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)]"
                >
                  Disconnect
                </button>
              </div>
            </div>

            {status.setupError && (
              <div className="rounded-xl border border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] px-3 py-2 text-xs text-[var(--gc-ochre-ink)]">
                {status.setupError}
              </div>
            )}

            {/* One-click broadcast creation form */}
            {!liveSession ? (
              <form onSubmit={handleGoLive} className="flex flex-col gap-2.5">
                <select
                  className={`${selectCls} w-full`}
                  value={matchId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setMatchId(id);
                    const found = matches.find((m) => m.id === id);
                    if (found) setTitle(found.title);
                  }}
                >
                  <option value="">-- Attach to Match (recommended) --</option>
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
                <input
                  className={inputCls}
                  placeholder="Broadcast Title (e.g. Mumbai XI vs Pune Royals)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    className={inputCls}
                    placeholder="Camera Name"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                  />
                  <select
                    className={selectCls}
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as 'unlisted' | 'public')}
                  >
                    <option value="unlisted">Unlisted (app only)</option>
                    <option value="public">Public on YouTube</option>
                  </select>
                  <select
                    className={selectCls}
                    value={latency}
                    onChange={(e) =>
                      setLatency(e.target.value as 'ultraLow' | 'low' | 'normal')
                    }
                  >
                    <option value="ultraLow">Ultra-low sync (~3–6s)</option>
                    <option value="low">Low latency (~12s)</option>
                    <option value="normal">Normal (~20s)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={creating || !status.liveEnabled}
                  className="w-full py-2.5 rounded-xl bg-[var(--gc-brand-press)] hover:opacity-90 text-white font-bold text-sm transition-all disabled:opacity-45"
                >
                  {creating ? 'Creating YouTube Broadcast…' : 'Go Live on YouTube'}
                </button>
              </form>
            ) : (
              /* Active broadcast details & live controls */
              <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-surface)] p-3.5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[var(--gc-text)]">
                    Broadcast ready ({ingestState?.lifeCycleStatus || 'created'})
                  </div>
                  <span className="text-[11.5px] font-medium tabular-nums text-[var(--gc-text-2)]">
                    Camera: {ingestState?.streamStatus || 'waiting'} · Sync delay:{' '}
                    {liveSession.syncDelaySec}s
                  </span>
                </div>

                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[var(--gc-text-3)]">YouTube URL</span>
                    <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                      {liveSession.watchUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyValue('url', liveSession.watchUrl)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] text-[11px] font-semibold"
                    >
                      {copiedField === 'url' ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[var(--gc-text-3)]">RTMP Server</span>
                    <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                      {liveSession.rtmpServerUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyValue('rtmp', liveSession.rtmpServerUrl)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] text-[11px] font-semibold"
                    >
                      {copiedField === 'rtmp' ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[var(--gc-text-3)]">Stream Key</span>
                    <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                      {showKey ? liveSession.streamKey : '••••••••••••••••••••'}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="shrink-0 px-2 py-1.5 rounded-lg border border-[var(--gc-border)] text-[11px]"
                    >
                      {showKey ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyValue('key', liveSession.streamKey)}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] text-[11px] font-semibold"
                    >
                      {copiedField === 'key' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-[var(--gc-text-3)] leading-relaxed">
                  Paste the RTMP Server and Stream Key into your camera encoder (Larix, PRISM Live,
                  or OBS). Auto-start flips the broadcast live automatically once video arrives,
                  and GullyCast syncs the scoreboard epoch across viewers (~3–6s on Ultra-low).
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={transitioning || ingestState?.lifeCycleStatus === 'live'}
                    onClick={() => handleTransition('live')}
                    className="flex-1 py-2 px-3 rounded-xl bg-[var(--gc-green)] text-white font-bold text-xs disabled:opacity-40"
                  >
                    {ingestState?.lifeCycleStatus === 'live' ? 'Live Now' : 'Force Go Live & Sync'}
                  </button>
                  <button
                    type="button"
                    disabled={transitioning || ingestState?.lifeCycleStatus === 'complete'}
                    onClick={() => handleTransition('complete')}
                    className="flex-1 py-2 px-3 rounded-xl border border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] font-bold text-xs disabled:opacity-40"
                  >
                    End Broadcast
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLiveSession(null);
                      setIngestState(null);
                    }}
                    className="py-2 px-3 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text-2)] text-xs"
                  >
                    New
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AdminCard>
  );
}
