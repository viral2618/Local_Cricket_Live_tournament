'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { useIsDeveloper } from '@/hooks/useIsDeveloper';
import { apiFetch } from '@/lib/api';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { AdminSubNav, AdminAlerts, type AdminTabKey } from '@/components/AdminShared';
import AdminMatchesTab from '@/components/AdminMatchesTab';
import AdminStreamsTab from '@/components/AdminStreamsTab';
import { AdminScoreTab, AdminSetupTab, AdminAdsTab } from '@/components/AdminOtherTabs';

interface Match { id: string; title: string; venue: string; status: string; match_date: string; streaming_enabled: boolean; team_home?: string; team_away?: string; team_logo_home?: string; team_logo_away?: string; }
interface Stream { id: string; match_id: string; camera_name: string; rtmp_key: string; hls_url: string; stream_key: string; is_active: boolean; }
interface Ad { id: string; title: string; image_url: string; link_url: string | null; display_order: number; is_active: boolean; cloudinary_public_id: string; sponsor_name?: string; match_id?: string | null; tournament_id?: string | null; amount_inr?: number; gullycast_share_inr?: number; sponsor_share_inr?: number; gullycast_cut_percent?: number; payment_status?: 'unpaid'|'pending'|'paid'|'rejected'; payment_utr?: string; payment_note?: string; paid_at?: string | null; }
interface AdPaymentConfig { ad_price_inr: number; gullycast_cut_percent: number; gullycast_share_inr: number; sponsor_share_inr: number; upi_id: string; upi_qr_url: string; upi_payee_name: string; }

type Tab = 'matches' | 'streams' | 'score' | 'setup' | 'advertise';

const TAB_META: Record<Tab, { title: string; sub: string }> = {
  matches:   { title: 'Matches',  sub: 'Create matches here. They show up in the user app straight away.' },
  streams:   { title: 'Streams',  sub: 'Give each match one or more cameras. Use a YouTube/HLS stream URL.' },
  score:     { title: 'Score',    sub: 'Ball-by-ball scoring, commentary, and match control.' },
  setup:     { title: 'Setup',    sub: 'Quick guide to get a match live.' },
  advertise: { title: 'Ads',      sub: 'Upload sponsor creatives and run ad breaks.' },
};

export default function AdminPage() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const isDev = useIsDeveloper();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('matches');
  const [matches, setMatches] = useState<Match[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const socketRef = useRef<Socket | null>(null);

  const [logoUploads, setLogoUploads] = useState<Record<string, { homeTemp?: string; awayTemp?: string; homePreview?: string; awayPreview?: string; uploading: boolean }>>({});
  const [ads, setAds] = useState<Ad[]>([]);
  const [adSlots, setAdSlots] = useState<{ file: File; preview: string; title: string; link: string; sponsor: string; matchId: string; tempId: string; uploading: boolean; saved: boolean }[]>([]);
  const [adSaving, setAdSaving] = useState(false);
  const [sliderActive, setSliderActive] = useState(false);
  const [adBreakSaving, setAdBreakSaving] = useState(false);
  const [activeAdMatchIds, setActiveAdMatchIds] = useState<string[]>([]);
  const [adMatchId, setAdMatchIdState] = useState('');
  const [adPayment, setAdPayment] = useState<AdPaymentConfig | null>(null);
  const [adminSocket, setAdminSocket] = useState<Socket | null>(null);

  const [sMatchId, setSMatchId] = useState('');
  const [sCamName, setSCamName] = useState('');
  const [sRtmpKey, setSRtmpKey] = useState('');
  const [sHlsUrl, setSHlsUrl] = useState('');
  const [sLoading, setSLoading] = useState(false);
  const [selectedMatchForScore, setSelectedMatchForScore] = useState('');

  const setAdMatchId = (id: string) => {
    setAdMatchIdState(id);
    if (typeof window !== 'undefined') {
      try {
        if (id) localStorage.setItem('gc_admin_ad_match_id', id);
        else localStorage.removeItem('gc_admin_ad_match_id');
      } catch {}
    }
  };

  // Connect admin socket AFTER auth hydrates so handshake always carries the JWT
  useEffect(() => {
    if (!_hasHydrated || !token) return;
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const s = appSocket(API);
    socketRef.current = s;
    setAdminSocket(s);
    return () => {
      s.disconnect();
      if (socketRef.current === s) socketRef.current = null;
      setAdminSocket(null);
    };
  }, [_hasHydrated, token]);

  async function refreshActiveAdBreaks() {
    if (!token) return [] as string[];
    try {
      const res = await apiFetch('/api/ad-break', { cache: 'no-store' }, token);
      const ids = Array.isArray(res?.activeMatchIds) ? res.activeMatchIds.map(String) : [];
      setActiveAdMatchIds(ids);
      return ids;
    } catch {
      return [] as string[];
    }
  }

  // Keep admin Ad Break toggle synced with real persistent server state (REST + socket)
  useEffect(() => {
    if (!adMatchId) {
      setSliderActive(false);
      return;
    }
    let cancelled = false;

    // 1. Instant authoritative REST read (works even if socket is still connecting)
    apiFetch(`/api/ad-break/${adMatchId}`, { cache: 'no-store' })
      .then((res) => {
        if (cancelled) return;
        const active = Boolean(res?.isActive);
        setSliderActive(active);
        setActiveAdMatchIds((prev) =>
          active
            ? (prev.includes(adMatchId) ? prev : [...prev, adMatchId])
            : prev.filter((id) => id !== adMatchId)
        );
      })
      .catch(() => {});

    // 2. Real-time Socket.IO sync
    if (!adminSocket) return () => { cancelled = true; };
    const onAdBreakState = (payload: { matchId?: string; isActive?: boolean }) => {
      const mId = payload?.matchId || adMatchId;
      const active = Boolean(payload?.isActive);
      setActiveAdMatchIds((prev) =>
        active ? (prev.includes(mId) ? prev : [...prev, mId]) : prev.filter((id) => id !== mId)
      );
      if (mId === adMatchId) setSliderActive(active);
    };
    const syncState = () => {
      adminSocket.emit('join:match', adMatchId);
      adminSocket.emit('ad:break:get', { matchId: adMatchId });
    };
    adminSocket.on('ad:break', onAdBreakState);
    adminSocket.on('connect', syncState);
    if (adminSocket.connected) syncState();
    return () => {
      cancelled = true;
      adminSocket.off('ad:break', onAdBreakState);
      adminSocket.off('connect', syncState);
    };
  }, [adMatchId, adminSocket]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param && ['matches', 'streams', 'score', 'setup', 'advertise'].includes(param)) {
      setTab(param as AdminTabKey);
    }
  }, []);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/home'); return; }
    loadAll(); loadAds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_hasHydrated, user, token]);

  async function loadAll() {
    setLoading(true);
    try {
      const [m, s, activeIds] = await Promise.all([
        apiFetch('/api/matches/mine', { cache: 'no-store' }, token || undefined),
        apiFetch('/api/streams/mine', { cache: 'no-store' }, token || undefined).catch(() => []),
        refreshActiveAdBreaks(),
      ]);
      const matchRows: Match[] = Array.isArray(m) ? m : [];
      setMatches(matchRows);
      setStreams(Array.isArray(s) ? s : []);
      if (matchRows.length > 0) {
        setAdMatchIdState((cur) => {
          if (cur && matchRows.some((r) => r.id === cur)) return cur;
          let saved = '';
          try { saved = localStorage.getItem('gc_admin_ad_match_id') || ''; } catch {}
          if (saved && matchRows.some((r) => r.id === saved)) return saved;
          const activeMatch = matchRows.find((r) => activeIds.includes(r.id));
          if (activeMatch) return activeMatch.id;
          const liveMatch = matchRows.find((r) => r.status === 'live');
          return liveMatch ? liveMatch.id : matchRows[0].id;
        });
      }
    } catch { setErr('Failed to load data'); }
    finally { setLoading(false); }
  }

  async function loadAds() {
    try {
      const [list, cfg] = await Promise.all([
        apiFetch('/api/advertisements/all', { cache: 'no-store' }, token || undefined),
        apiFetch('/api/advertisements/payment-config', { cache: 'no-store' }, token || undefined).catch(() => null),
      ]);
      setAds(Array.isArray(list) ? list : []);
      if (cfg) setAdPayment(cfg);
    } catch {}
  }

  async function createStream(e: React.FormEvent) {
    e.preventDefault(); setSLoading(true); setErr(''); setMsg('');
    try {
      const camKey = sRtmpKey || sCamName.toLowerCase().replace(/\s+/g, '_');
      await apiFetch('/api/streams', { method: 'POST', body: JSON.stringify({ match_id: sMatchId, camera_name: sCamName, rtmp_key: camKey, hls_url: sHlsUrl, stream_key: camKey }) }, token || undefined);
      setMsg('Stream added!');
      setSMatchId(''); setSCamName(''); setSRtmpKey(''); setSHlsUrl(''); loadAll();
    } catch (err: any) { setErr(err.message); } finally { setSLoading(false); }
  }

  async function toggleStream(id: string, current: boolean) {
    try { await apiFetch(`/api/streams/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  async function updateStreamUrl(id: string, hls_url: string) {
    if (!hls_url.trim()) return;
    try { await apiFetch(`/api/streams/${id}`, { method: 'PATCH', body: JSON.stringify({ hls_url: hls_url.trim() }) }, token || undefined); setMsg('Stream URL updated!'); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  async function updateMatchStatus(id: string, status: string) {
    try { await apiFetch(`/api/matches/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, token || undefined); setMsg('Status updated!'); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  async function toggleStreaming(id: string, current: boolean) {
    try { await apiFetch(`/api/matches/${id}`, { method: 'PATCH', body: JSON.stringify({ streaming_enabled: !current }) }, token || undefined); setMsg(`Streaming ${!current ? 'enabled' : 'disabled'}!`); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  async function deleteMatch(id: string) {
    if (!confirm('Delete this match? Its streams will be deleted too.')) return;
    try { await apiFetch(`/api/matches/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Match deleted'); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  async function deleteStream(id: string) {
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/streams/${id}`, { method: 'DELETE' }, token || undefined);
      setStreams(prev => prev.filter(s => s.id !== id));
      setMsg('Stream deleted');
      loadAll();
    } catch (e: any) {
      setErr(e?.message || 'Failed to delete stream');
    }
  }
  function forceReloadStream(matchId: string) {
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', matchId);
    socketRef.current.emit('stream:reload', { matchId });
    setMsg('Stream reload signal sent.');
  }
  async function toggleAdBreak(newVal: boolean, overrideMatchId?: string) {
    const targetId = overrideMatchId || adMatchId;
    if (!targetId) { setErr('Choose a match first'); return; }
    const isCurrent = targetId === adMatchId;
    const prev = sliderActive;
    if (isCurrent) setSliderActive(newVal);
    setAdBreakSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch(
        `/api/ad-break/${targetId}`,
        { method: 'POST', body: JSON.stringify({ isActive: newVal }) },
        token || undefined
      );
      const next = Boolean(res?.isActive);
      if (isCurrent) setSliderActive(next);
      setActiveAdMatchIds((list) =>
        next ? (list.includes(targetId) ? list : [...list, targetId]) : list.filter((id) => id !== targetId)
      );
      setMsg(next ? `Ad break ON (${res?.count ?? 0} ad${res?.count === 1 ? '' : 's'})` : 'Ad break OFF — live video restored');
    } catch (e: any) {
      // Fallback to authenticated Socket.IO if live API hasn't rolled out REST route yet
      const s = socketRef.current;
      if (s && s.connected) {
        s.emit('join:match', targetId);
        s.emit(
          'ad:break',
          { matchId: targetId, isActive: newVal },
          (res?: { ok: boolean; isActive?: boolean; count?: number; error?: string }) => {
            if (!res || !res.ok) {
              if (isCurrent) setSliderActive(prev);
              setErr(res?.error || e?.message || 'Could not update ad break state');
              return;
            }
            const next = Boolean(res.isActive);
            if (isCurrent) setSliderActive(next);
            setActiveAdMatchIds((list) =>
              next ? (list.includes(targetId) ? list : [...list, targetId]) : list.filter((id) => id !== targetId)
            );
            setMsg(next ? `Ad break ON (${res.count ?? 0} ad${res.count === 1 ? '' : 's'})` : 'Ad break OFF — live video restored');
          }
        );
      } else {
        if (isCurrent) setSliderActive(prev);
        setErr(e?.message || 'Could not update ad break state');
      }
    } finally {
      setAdBreakSaving(false);
    }
  }
  function onAdFilesSelected(files: FileList) {
    const remaining = 10 - ads.length;
    const picked = Array.from(files).slice(0, remaining);
    if (!picked.length) { setErr('Max 10 ads allowed.'); return; }
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    setAdSlots(prev => {
      prev.forEach(s => {
        try { URL.revokeObjectURL(s.preview); } catch {}
        if (s.tempId && !s.saved) {
          void fetch(`${API}/api/advertisements/discard-temp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ temp_public_id: s.tempId }),
          }).catch(() => {});
        }
      });
      return picked.map(file => ({ file, preview: URL.createObjectURL(file), title: '', link: '', sponsor: '', matchId: adMatchId || '', tempId: '', uploading: false, saved: false }));
    });
  }
  async function uploadAllSlots() {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    setErr('');
    let uploadedCount = 0;
    await Promise.all(adSlots.map(async (slot, i) => {
      if (slot.tempId || slot.saved) return;
      setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: true } : s));
      try {
        const form = new FormData(); form.append('image', slot.file);
        const res = await fetch(`${API}/api/advertisements/upload-temp`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json(); if (!res.ok) throw new Error(json.error || 'Upload failed');
        uploadedCount++;
        setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, tempId: json.temp_public_id, uploading: false } : s));
      } catch (e: any) { setErr(e?.message || 'Image upload failed'); setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: false } : s)); }
    }));
    if (uploadedCount > 0) {
      setMsg('Images uploaded. Add title/link, then save.');
    }
  }
  async function saveAllAds() {
    setAdSaving(true); setErr(''); setMsg('');
    const savedIndices = new Set<number>();
    await Promise.all(adSlots.map(async (slot, i) => {
      if (!slot.tempId || !slot.title.trim() || slot.saved) return;
      try {
        await apiFetch('/api/advertisements', { method: 'POST', body: JSON.stringify({ temp_public_id: slot.tempId, title: slot.title.trim(), link_url: slot.link, sponsor_name: slot.sponsor, match_id: slot.matchId || null, display_order: ads.length + i }) }, token || undefined);
        savedIndices.add(i);
      } catch (e: any) { setErr(e?.message || 'Failed to save ad'); }
    }));
    if (savedIndices.size > 0) {
      setMsg(`${savedIndices.size} ad${savedIndices.size > 1 ? 's' : ''} saved`);
      setAdSlots(prev => prev.filter((slot, idx) => {
        if (savedIndices.has(idx)) {
          try { URL.revokeObjectURL(slot.preview); } catch {}
          return false;
        }
        return true;
      }));
      loadAds();
    }
    setAdSaving(false);
  }
  async function toggleAd(id: string, current: boolean) {
    try { await apiFetch(`/api/advertisements/${id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !current }) }, token || undefined); loadAds(); }
    catch (e: any) { setErr(e.message); }
  }
  async function deleteAd(id: string) {
    if (!confirm('Delete this ad?')) return;
    try { await apiFetch(`/api/advertisements/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Ad deleted'); loadAds(); }
    catch (e: any) { setErr(e.message); }
  }
  async function submitAdPayment(id: string, utr: string, note: string) {
    setErr(''); setMsg('');
    try { await apiFetch(`/api/advertisements/${id}/payment-submitted`, { method: 'POST', body: JSON.stringify({ payment_utr: utr, payment_note: note }) }, token || undefined); setMsg('Payment submitted for verification.'); loadAds(); }
    catch (e: any) { setErr(e.message); }
  }
  async function verifyAdPayment(id: string, action: 'approve' | 'reject') {
    setErr(''); setMsg('');
    try { await apiFetch(`/api/advertisements/${id}/verify-payment`, { method: 'POST', body: JSON.stringify({ action }) }, token || undefined); setMsg(action === 'approve' ? 'Payment approved. Ad can go live.' : 'Payment rejected.'); loadAds(); }
    catch (e: any) { setErr(e.message); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated() || user?.role !== 'admin') return null;

  const liveCount = matches.filter(m => m.status === 'live').length;
  const activeStreamCount = streams.filter(s => s.is_active).length;

  return (
      <main className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-6">
          <div className="min-w-0">
            <h1
              className="font-anton text-[clamp(30px,4.5vw,44px)] leading-[0.96] tracking-[0.01em] text-[var(--gc-text)]"
              style={{ textWrap: 'balance' }}
            >
              {TAB_META[tab].title}
            </h1>
            <p className="text-[14px] text-[var(--gc-text-2)] mt-1.5 max-w-2xl leading-relaxed">
              {TAB_META[tab].sub}
            </p>
          </div>
          <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
            <div data-tour="admin-stats" className="flex items-center gap-3 text-[13px] text-[var(--gc-text-2)] tabular-nums flex-wrap">
              <span>{matches.length} {matches.length === 1 ? 'match' : 'matches'}</span>
              <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
              <span className={liveCount > 0 ? 'text-[var(--gc-live-ink)] font-semibold' : ''}>
                {liveCount} live
              </span>
              <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
              <span>{activeStreamCount} active {activeStreamCount === 1 ? 'stream' : 'streams'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
              {isDev && (
                <Link
                  href="/dev"
                  className="gc-ice-dev-btn min-h-[42px] px-4 rounded-xl text-[13px] whitespace-nowrap shrink-0"
                >
                  <span>Dev Console</span>
                </Link>
              )}
              <Link
                href="/admin/auction"
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] hover:opacity-90 text-[var(--gc-ochre-ink)] text-[13px] font-semibold whitespace-nowrap shrink-0 transition-opacity"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                  <rect x="3" y="6" width="12" height="12" rx="2" />
                </svg>
                <span>Live Auction</span>
              </Link>
            </div>
          </div>
        </header>

        <div
          aria-label="Matchday quick steps"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        >
          {[
            { num: '1', label: 'Create Match', desc: matches.length ? `${matches.length} ready` : 'Add teams & time', target: 'matches' as Tab, done: matches.length > 0 },
            { num: '2', label: 'Connect Video', desc: activeStreamCount ? `${activeStreamCount} active` : 'Paste YouTube / HLS URL', target: 'streams' as Tab, done: activeStreamCount > 0 },
            { num: '3', label: 'Score & Ads', desc: 'Ball-by-ball & banners', target: 'score' as Tab, done: liveCount > 0 },
          ].map((step) => {
            const isCurrent = tab === step.target || (step.target === 'score' && tab === 'advertise');
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => setTab(step.target)}
                className={`min-w-0 rounded-2xl border px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  isCurrent
                    ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
                    step.done && !isCurrent
                      ? 'bg-[var(--gc-green)] text-black'
                      : isCurrent
                        ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                        : 'bg-[var(--gc-sunken)] border border-[var(--gc-border-strong)] text-[var(--gc-text)]'
                  }`}
                >
                  {step.done && !isCurrent ? '✓' : step.num}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-[var(--gc-text)] leading-tight truncate">
                    {step.label}
                  </span>
                  <span className="block text-[11.5px] text-[var(--gc-text-3)] leading-tight truncate mt-0.5">
                    {step.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <AdminSubNav
          active={tab}
          onChange={t => setTab(t as Tab)}
          email={user.email}
          onHelp={() => window.dispatchEvent(new Event('gc-admin-guide-open'))}
          liveCount={liveCount}
        />

        <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

        <div className="flex flex-col gap-6">
              {tab === 'matches' && (
                <AdminMatchesTab
                  matches={matches} loading={loading}
                  token={token}
                  onUpdateStatus={updateMatchStatus}
                  onToggleStreaming={toggleStreaming}
                  onDeleteMatch={deleteMatch}
                  onGoToStreams={id => { setTab('streams'); setSMatchId(id); }}
                  onScoreMatch={id => { setSelectedMatchForScore(id); setTab('score'); }}
                  onOpenAds={id => { setAdMatchId(id); setTab('advertise'); }}
                  onMatchesChanged={loadAll}
                />
              )}
              {tab === 'streams' && (
                <AdminStreamsTab
                  matches={matches} streams={streams} loading={loading}
                  sMatchId={sMatchId} setSMatchId={setSMatchId}
                  sCamName={sCamName} setSCamName={setSCamName}
                  sRtmpKey={sRtmpKey} setSRtmpKey={setSRtmpKey}
                  sHlsUrl={sHlsUrl} setSHlsUrl={setSHlsUrl}
                  sLoading={sLoading}
                  onCreateStream={createStream}
                  onToggle={toggleStream}
                  onDelete={deleteStream}
                  onUpdateUrl={updateStreamUrl}
                  onForceReload={forceReloadStream}
                  token={token}
                  onStreamCreated={loadAll}
                />
              )}
              {tab === 'score' && <AdminScoreTab matches={matches} selected={selectedMatchForScore} onSelect={setSelectedMatchForScore} socket={adminSocket} />}
              {tab === 'setup' && <AdminSetupTab onGoToStreams={() => setTab('streams')} onSwitchTab={(t) => setTab(t)} />}
              {tab === 'advertise' && (
                <AdminAdsTab
                  ads={ads} adSlots={adSlots} adSaving={adSaving}
                  sliderActive={sliderActive} adBreakSaving={adBreakSaving} activeAdMatchIds={activeAdMatchIds} token={token}
                  matches={matches} adMatchId={adMatchId} setAdMatchId={setAdMatchId}
                  payment={adPayment}
                  onToggleAdBreak={toggleAdBreak}
                  onAdFilesSelected={onAdFilesSelected}
                  onUploadAllSlots={uploadAllSlots}
                  onSaveAllAds={saveAllAds}
                  onToggleAd={toggleAd}
                  onDeleteAd={deleteAd}
                  onSubmitPayment={submitAdPayment}
                  onVerifyPayment={verifyAdPayment}
                  onQrUploaded={(url) => setAdPayment((prev) => prev ? { ...prev, upi_qr_url: url } : prev)}
                  onAdsChanged={loadAds}
                  setAdSlots={setAdSlots}
                />
              )}
        </div>
      </main>
  );
}




