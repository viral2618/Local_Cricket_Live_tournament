'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { AdminSidebar, AdminMobileNav, AdminAlerts, inputCls, selectCls, AdminCard, statusBadge, TABS } from '@/components/AdminShared';
import AdminMatchesTab from '@/components/AdminMatchesTab';
import AdminStreamsTab from '@/components/AdminStreamsTab';
import { AdminScoreTab, AdminSetupTab, AdminAdsTab } from '@/components/AdminOtherTabs';
import AdminGuide from '@/components/AdminGuide';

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
  const [adMatchId, setAdMatchId] = useState('');
  const [adPayment, setAdPayment] = useState<AdPaymentConfig | null>(null);

  const [sMatchId, setSMatchId] = useState('');
  const [sCamName, setSCamName] = useState('');
  const [sRtmpKey, setSRtmpKey] = useState('');
  const [sHlsUrl, setSHlsUrl] = useState('');
  const [sLoading, setSLoading] = useState(false);
  const [selectedMatchForScore, setSelectedMatchForScore] = useState('');

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    socketRef.current = appSocket(API);
    return () => { socketRef.current?.disconnect(); };
  }, []);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/home'); return; }
    loadAll(); loadAds();
  }, [_hasHydrated, user]);

  async function loadAll() {
    setLoading(true);
    try {
      const m = await apiFetch('/api/matches/mine', {}, token || undefined);
      setMatches(m);
      const streamLists = await Promise.all(m.map((match: Match) => apiFetch(`/api/streams/${match.id}`, {}, token || undefined).catch(() => [])));
      setStreams(streamLists.flat());
    } catch { setErr('Failed to load data'); }
    finally { setLoading(false); }
  }

  async function loadAds() {
    try { setAds(await apiFetch('/api/advertisements/all', {}, token || undefined)); } catch {}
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
    if (!confirm('Delete this stream?')) return;
    try { await apiFetch(`/api/streams/${id}`, { method: 'DELETE' }, token || undefined); setMsg('Stream deleted'); loadAll(); }
    catch (e: any) { setErr(e.message); }
  }
  function forceReloadStream(matchId: string) {
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', matchId);
    socketRef.current.emit('stream:reload', { matchId });
    setMsg('Stream reload signal sent.');
  }
  async function toggleAdBreak(newVal: boolean) {
    if (!adMatchId) { setErr('Choose a match first'); return; }
    setSliderActive(newVal);
    if (!socketRef.current) return;
    socketRef.current.emit('join:match', adMatchId);
    socketRef.current.emit('ad:break', { matchId: adMatchId, isActive: newVal });
    setMsg(newVal ? 'Ad break started' : 'Ad break ended');
  }
  function onAdFilesSelected(files: FileList) {
    const remaining = 10 - ads.length;
    const picked = Array.from(files).slice(0, remaining);
    if (!picked.length) { setErr('Max 10 ads allowed.'); return; }
    setAdSlots(picked.map(file => ({ file, preview: URL.createObjectURL(file), title: '', link: '', sponsor: '', matchId: adMatchId || '', tempId: '', uploading: false, saved: false })));
  }
  async function uploadAllSlots() {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    await Promise.all(adSlots.map(async (slot, i) => {
      if (slot.tempId || slot.saved) return;
      setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: true } : s));
      try {
        const form = new FormData(); form.append('image', slot.file);
        const res = await fetch(`${API}/api/advertisements/upload-temp`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json(); if (!res.ok) throw new Error(json.error);
        setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, tempId: json.temp_public_id, uploading: false } : s));
      } catch (e: any) { setErr(e.message); setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, uploading: false } : s)); }
    }));
    setMsg('Images uploaded. Add title/link, then save.');
  }
  async function saveAllAds() {
    setAdSaving(true); setErr(''); let saved = 0;
    await Promise.all(adSlots.map(async (slot, i) => {
      if (!slot.tempId || !slot.title.trim() || slot.saved) return;
      try {
        await apiFetch('/api/advertisements', { method: 'POST', body: JSON.stringify({ temp_public_id: slot.tempId, title: slot.title, link_url: slot.link, sponsor_name: slot.sponsor, match_id: slot.matchId || null, display_order: ads.length + i }) }, token || undefined);
        setAdSlots(prev => prev.map((s, j) => j === i ? { ...s, saved: true } : s)); saved++;
      } catch (e: any) { setErr(e.message); }
    }));
    setMsg(`${saved} ad${saved > 1 ? 's' : ''} saved`); setAdSlots([]); loadAds(); setAdSaving(false);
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

  return (
    <>
      <AdminGuide />
      <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] lg:flex">
        <AdminSidebar active={tab} onChange={t => setTab(t as Tab)} email={user.email} onHelp={() => window.dispatchEvent(new Event('gc-admin-guide-open'))} liveCount={liveCount} onHome={() => router.push('/home')} />
        <div className="flex-1 min-w-0">
          <AdminMobileNav active={tab} onChange={t => setTab(t as Tab)} onHelp={() => window.dispatchEvent(new Event('gc-admin-guide-open'))} />
          <main className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
            <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
              <div className="min-w-0">
                <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">{TAB_META[tab].title}</h1>
                <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">{TAB_META[tab].sub}</p>
              </div>
              {tab === 'matches' && (
                <div className="flex gap-2 shrink-0">
                  <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-sm transition-all hover:bg-[var(--gc-glass-lens)]" onClick={() => router.push('/home')}>
                    Home
                  </button>
                </div>
              )}
            </header>

            <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

            <div className="flex flex-col gap-5">
              {tab === 'matches' && (
                <AdminMatchesTab
                  matches={matches} loading={loading}
                  token={token}
                  onUpdateStatus={updateMatchStatus}
                  onToggleStreaming={toggleStreaming}
                  onDeleteMatch={deleteMatch}
                  onGoToStreams={id => { setTab('streams'); setSMatchId(id); }}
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
                />
              )}
              {tab === 'score' && <AdminScoreTab matches={matches} selected={selectedMatchForScore} onSelect={setSelectedMatchForScore} />}
              {tab === 'setup' && <AdminSetupTab onGoToStreams={() => setTab('streams')} />}
              {tab === 'advertise' && (
                <AdminAdsTab
                  ads={ads} adSlots={adSlots} adSaving={adSaving}
                  sliderActive={sliderActive} token={token}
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
                  setAdSlots={setAdSlots}
                />
              )}
            </div>
          </main>
        </div>
      </div>
    </>
  );
}




