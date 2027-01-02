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
  const [showMoreSettings, setShowMoreSettings] = useState(false);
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
      <main className="w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6 pb-5 border-b border-[var(--gc-border)]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--gc-ochre-ink)] mb-1.5">
              Organiser Console
            </p>
            <h1
              className="font-anton text-[clamp(32px,4.6vw,46px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]"
              style={{ textWrap: 'balance' }}
            >
              {TAB_META[tab].title}
            </h1>
            <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl leading-relaxed">
              {TAB_META[tab].sub}
            </p>
          </div>
          <div className="flex flex-col sm:items-end gap-3 shrink-0">
            <div data-tour="admin-stats" className="flex items-center gap-3 text-[13px] text-[var(--gc-text-2)] tabular-nums flex-wrap">
              <span>
                <strong className="font-semibold text-[var(--gc-text)]">{matches.length}</strong>{' '}
                {matches.length === 1 ? 'match' : 'matches'}
              </span>
              <span aria-hidden="true" className="text-[var(--gc-border-strong)]">·</span>
              <span className={liveCount > 0 ? 'text-[var(--gc-live-ink)] font-semibold' : ''}>
                <strong className={liveCount > 0 ? 'font-bold' : 'font-semibold text-[var(--gc-text)]'}>{liveCount}</strong>{' '}
                live
              </span>
              <span aria-hidden="true" className="text-[var(--gc-border-strong)]">·</span>
              <span>
                <strong className="font-semibold text-[var(--gc-text)]">{activeStreamCount}</strong>{' '}
                active {activeStreamCount === 1 ? 'stream' : 'streams'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
              {isDev && (
                <Link
                  href="/dev"
                  className="gc-ice-dev-btn min-h-[40px] px-4 rounded-xl text-[13px] whitespace-nowrap shrink-0"
                >
                  <span>Dev Console</span>
                </Link>
              )}
              <Link
                href="/admin/auction"
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] hover:opacity-92 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/45"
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

        {/* Simple 6-card Matchday Launchpad — obvious on mobile & desktop, zero hunting inside menus */}
        <section aria-label="Main admin actions" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--gc-text-3)]">
              Matchday Launchpad
            </h2>
            <span className="hidden sm:inline text-[11px] text-[var(--gc-text-3)] tabular-nums">
              Steps 1–4 run a match · Finals &amp; Auction for special streams
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            <Link
              href="/admin/teams"
              className="group min-w-0 min-h-[92px] rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)] p-3.5 flex flex-col justify-between gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] grid place-items-center text-[var(--gc-ochre-ink)] shrink-0 transition-colors">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold text-[var(--gc-text-3)] tabular-nums">Step 1</span>
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Teams &amp; Players</p>
                <p className="text-[11.5px] text-[var(--gc-text-3)] truncate mt-0.5">Squads &amp; logos</p>
              </div>
            </Link>

            <button
              type="button"
              onClick={() => setTab('matches')}
              className={`group min-w-0 min-h-[92px] rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40 ${
                tab === 'matches'
                  ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className={`w-8 h-8 rounded-xl border grid place-items-center shrink-0 transition-colors ${
                  tab === 'matches'
                    ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                    : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] text-[var(--gc-ochre-ink)]'
                }`}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <path d="M16 2v4M8 2v4M3 10h18" />
                  </svg>
                </span>
                <span className={`text-[11px] font-semibold tabular-nums ${tab === 'matches' ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-3)]'}`}>
                  {matches.length > 0 ? `${matches.length} ready` : 'Step 2'}
                </span>
              </div>
              <div className="min-w-0 w-full">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Matches</p>
                <p className="text-[11.5px] text-[var(--gc-text-2)] opacity-80 truncate mt-0.5">Create &amp; schedule</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('streams')}
              className={`group min-w-0 min-h-[92px] rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40 ${
                tab === 'streams'
                  ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className={`w-8 h-8 rounded-xl border grid place-items-center shrink-0 transition-colors ${
                  tab === 'streams'
                    ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                    : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] text-[var(--gc-live-ink)]'
                }`}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                    <rect x="3" y="6" width="12" height="12" rx="2" />
                  </svg>
                </span>
                <span className={`text-[11px] font-semibold tabular-nums ${
                  activeStreamCount > 0 ? 'text-[var(--gc-live-ink)]' : tab === 'streams' ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-3)]'
                }`}>
                  {activeStreamCount > 0 ? `${activeStreamCount} active` : 'Step 3'}
                </span>
              </div>
              <div className="min-w-0 w-full">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Go Live</p>
                <p className="text-[11.5px] text-[var(--gc-text-2)] opacity-80 truncate mt-0.5">YouTube / PRISM</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab('score')}
              className={`group min-w-0 min-h-[92px] rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40 ${
                tab === 'score'
                  ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                  : 'border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className={`w-8 h-8 rounded-xl border grid place-items-center shrink-0 transition-colors ${
                  tab === 'score'
                    ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                    : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] text-[var(--gc-green-ink)]'
                }`}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 3v18h18" />
                    <path d="M7 16l4-4 4 4 5-6" />
                  </svg>
                </span>
                <span className={`text-[11px] font-semibold tabular-nums ${
                  liveCount > 0 ? 'text-[var(--gc-green-ink)]' : tab === 'score' ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-3)]'
                }`}>
                  {liveCount > 0 ? `${liveCount} live` : 'Step 4'}
                </span>
              </div>
              <div className="min-w-0 w-full">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Score Match</p>
                <p className="text-[11.5px] text-[var(--gc-text-2)] opacity-80 truncate mt-0.5">Ball-by-ball</p>
              </div>
            </button>

            <Link
              href="/admin/events"
              className="group min-w-0 min-h-[92px] rounded-2xl border border-[var(--gc-ochre-ink)]/35 bg-[var(--gc-surface)] hover:border-[var(--gc-ochre-ink)]/65 hover:bg-[var(--gc-ochre-tint)] p-3.5 flex flex-col justify-between gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre-ink)]/30 grid place-items-center text-[var(--gc-ochre-ink)] shrink-0">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                    <path d="M4 22h16" />
                    <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                    <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                    <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold text-[var(--gc-ochre-ink)]">Finals</span>
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Opening &amp; Final</p>
                <p className="text-[11.5px] text-[var(--gc-text-3)] truncate mt-0.5">Trophy &amp; key vault</p>
              </div>
            </Link>

            <Link
              href="/admin/auction"
              className="group min-w-0 min-h-[92px] rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)] p-3.5 flex flex-col justify-between gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-brand)]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] grid place-items-center text-[var(--gc-plum-ink)] shrink-0 transition-colors">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m14.5 12.5-8 8a2.119 2.119 0 1 1-3-3l8-8" />
                    <path d="m16 16 6-6" />
                    <path d="m8 8 6-6" />
                    <path d="m9 7 8 8" />
                    <path d="m21 11-8-8" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold text-[var(--gc-text-3)]">Live</span>
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[var(--gc-text)] leading-tight truncate">Live Auction</p>
                <p className="text-[11.5px] text-[var(--gc-text-3)] truncate mt-0.5">Bidding stream</p>
              </div>
            </Link>
          </div>

          {/* Expandable plain-English More Settings bar so nothing stays hidden inside a mystery dropdown */}
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMoreSettings((v) => !v)}
              aria-expanded={showMoreSettings}
              className="w-full min-h-[44px] px-4 flex items-center justify-between gap-3 text-left text-[12.5px] font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-raised)]/60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="text-[var(--gc-text-3)] shrink-0" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
                <span className="truncate">
                  More Settings — Tournaments, Scorers, Highlights, Turfs, Ads, Notifications &amp; Reports
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[12px] font-semibold text-[var(--gc-ochre-ink)] whitespace-nowrap">
                <span>{showMoreSettings ? 'Hide' : 'Show'}</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`transition-transform duration-200 ${showMoreSettings ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </span>
            </button>
            {showMoreSettings && (
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 border-t border-[var(--gc-border)] bg-[var(--gc-sunken)]/45">
                {[
                  { href: '/admin/tournaments', label: 'Tournaments' },
                  { href: '/admin/scorers', label: 'Scorers & Roles' },
                  { href: '/admin/highlights', label: 'Highlights' },
                  { href: '/admin/turfs', label: 'Turfs & Bookings' },
                  { href: '/admin/live', label: 'Live Studio' },
                  { href: '/admin/notifications', label: 'Notifications' },
                  { href: '/admin/reports', label: 'Reports' },
                  { href: '/admin/moderation', label: 'Moderation' },
                  { href: '/admin/settings', label: 'Settings & Logs' },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="min-h-[40px] px-3 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)] flex items-center justify-center text-center text-[12.5px] font-medium text-[var(--gc-text)] transition-colors"
                  >
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={() => { setTab('advertise'); setShowMoreSettings(false); }}
                  className="min-h-[40px] px-3 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)] flex items-center justify-center text-center text-[12.5px] font-medium text-[var(--gc-text)] transition-colors cursor-pointer"
                >
                  Sponsor Ads
                </button>
              </div>
            )}
          </div>
        </section>

        <AdminSubNav
          active={tab}
          onChange={t => setTab(t as Tab)}
          email={user.email}
          onHelp={() => window.dispatchEvent(new Event('gc-admin-guide-open'))}
          liveCount={liveCount}
        />

        <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

        <div className="flex flex-col gap-6 pt-1">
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




