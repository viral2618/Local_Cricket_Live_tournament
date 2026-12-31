'use client';
import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import AdSliderPreview from '@/components/AdSliderPreview';
import type { Socket } from 'socket.io-client';
import { quickNote } from './Feedback';
import Link from 'next/link';

const ScoreControl = dynamic(() => import('@/components/ScoreControl'), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 text-center text-xs text-[var(--gc-text-3)]">
      Loading live scorer…
    </div>
  ),
});

const SponsorBannerDesigner = dynamic(() => import('./SponsorBannerDesigner'), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 text-center text-xs text-[var(--gc-text-3)]">
      Loading banner designer…
    </div>
  ),
});

interface Match { id: string; title: string; team_home?: string; team_away?: string; team_logo_home?: string; team_logo_away?: string; }
interface Ad { id: string; title: string; image_url: string; link_url: string | null; display_order: number; is_active: boolean; cloudinary_public_id: string; }

// ── Score Tab ────────────────────────────────────────────────
interface ScoreProps {
  matches: Match[];
  selected: string;
  onSelect: (id: string) => void;
  socket?: Socket | null;
}
export function AdminScoreTab({ matches, selected, onSelect, socket }: ScoreProps) {
  const selectedMatch = matches.find(m => m.id === selected);
  const [commentaryOn, setCommentaryOn] = useState(false);
  const [showMatchList, setShowMatchList] = useState(!selected);

  function toggleCommentary(val: boolean) {
    if (!selected) return;
    setCommentaryOn(val);
    if (!socket) return;
    socket.emit('join:match', selected);
    socket.emit('commentary:toggle', { matchId: selected, enabled: val });
  }

  function handleSelect(id: string) {
    onSelect(id);
    setShowMatchList(false);
  }

  // Sync commentary toggle from server whenever match changes or socket reconnects
  useEffect(() => {
    if (!socket || !selected) {
      setCommentaryOn(false);
      return;
    }
    const onState = (payload: { enabled?: boolean }) => {
      setCommentaryOn(Boolean(payload?.enabled));
    };
    const fetchState = () => {
      socket.emit('commentary:state:get', { matchId: selected });
    };
    socket.on('commentary:state', onState);
    socket.on('connect', fetchState);
    if (socket.connected) fetchState();
    return () => {
      socket.off('commentary:state', onState);
      socket.off('connect', fetchState);
    };
  }, [socket, selected]);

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
  <div className="flex items-center gap-1.5 flex-shrink-0">
  <Link
  href="/simulator"
  className="text-[11px] font-semibold text-[var(--gc-text-2)] border border-[var(--gc-border)] px-2.5 py-1 rounded-lg hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)] transition-colors whitespace-nowrap"
  >
  Simulator
  </Link>
  <button
  onClick={() => setShowMatchList(true)}
  className="text-[11px] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/30 px-2.5 py-1 rounded-lg hover:bg-[var(--gc-ochre-tint)] transition-colors flex-shrink-0"
  >
  Change
  </button>
  </div>
  </div>
  )}

  {/* ── Match list (shown when no match selected OR user clicks Change) ── */}
  {showMatchList && (
  <AdminCard title="Choose a match">
   <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
  <p className="text-[var(--gc-text)] font-semibold text-sm flex items-center gap-2">
  AI commentator
  {commentaryOn && (
  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--gc-green-ink)]">Active</span>
  )}
  </p>
  <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Generates ball-by-ball commentary and voice automatically.</p>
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

// ── Setup Tab ──────────────────────────────────────────────
interface SetupProps { onGoToStreams: () => void; onSwitchTab?: (t: 'matches' | 'streams' | 'score' | 'advertise') => void; }
export function AdminSetupTab({ onGoToStreams, onSwitchTab }: SetupProps) {
  const steps = [
    { num: '1', title: 'Create a Match', desc: 'Add both team names, venue, and start time.', btn: 'Open Matches', action: () => onSwitchTab ? onSwitchTab('matches') : onGoToStreams() },
    { num: '2', title: 'Connect Live Video', desc: 'Paste a YouTube Live URL or go live straight from your phone.', btn: 'Open Streams', action: onGoToStreams },
    { num: '3', title: 'Run Live Score', desc: 'Score ball by ball by tap or voice — highlights clip automatically.', btn: 'Open Score', action: () => onSwitchTab ? onSwitchTab('score') : onGoToStreams() },
    { num: '4', title: 'Add Sponsor Banner', desc: 'Pick a template, enter sponsor details, and show it on over breaks.', btn: 'Open Ads', action: () => onSwitchTab ? onSwitchTab('advertise') : onGoToStreams() },
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      {steps.map((s) => (
        <div key={s.num} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-full bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-black flex items-center justify-center shrink-0">{s.num}</span>
              <p className="text-[var(--gc-text)] font-bold text-sm sm:text-base leading-tight">{s.title}</p>
            </div>
            <p className="text-[var(--gc-text-2)] text-xs sm:text-[13px] leading-relaxed">{s.desc}</p>
          </div>
          <button
            type="button"
            onClick={s.action}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-xs font-bold w-fit hover:brightness-110 transition-all cursor-pointer"
          >
            {s.btn} →
          </button>
        </div>
      ))}
      <div className="sm:col-span-2 bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--gc-text)]">Streaming directly from your phone or PRISM Live?</p>
          <p className="text-xs text-[var(--gc-text-3)] mt-0.5">Open the 2-step Live Studio — no complicated setup required.</p>
        </div>
        <Link
          href="/admin/live"
          className="inline-flex items-center min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap shrink-0"
        >
          Open Live Studio →
        </Link>
      </div>
    </div>
  );
}

// ── Ads Tab ─────────────────────────────────────────────────
interface AdPaymentConfig {
  ad_price_inr: number;
  gullycast_cut_percent: number;
  gullycast_share_inr: number;
  sponsor_share_inr: number;
  upi_id: string;
  upi_qr_url: string;
  upi_payee_name: string;
  auto_qr_configured?: boolean;
  auto_qr_api_ready?: boolean;
  dev_approval_configured?: boolean;
  developer_approval_required?: boolean;
}
interface UniqueAdQr {
  ad_id: string;
  qr_id: string;
  qr_image_url: string;
  amount_inr: number;
  close_by: number;
  payment_status?: string;
}
interface AdsProps {
  ads:any[]; adSlots:any[]; adSaving:boolean; sliderActive:boolean; adBreakSaving?:boolean; activeAdMatchIds?:string[]; token:string|null;
  matches:any[]; adMatchId:string; setAdMatchId:(v:string)=>void; payment:AdPaymentConfig|null;
  socket?: Socket | null;
  onToggleAdBreak:(v:boolean, matchId?:string)=>void; onAdFilesSelected:(files:FileList)=>void; onUploadAllSlots:()=>void; onSaveAllAds:()=>void;
  onToggleAd:(id:string,current:boolean)=>void; onDeleteAd:(id:string)=>void;
  onSubmitPayment?:(id:string,utr:string,note:string)=>void; onVerifyPayment?:(id:string,action:'approve'|'reject')=>void;
  onQrUploaded?:(url:string)=>void;
  onAdsChanged?:()=>void;
  setAdSlots:any;
}
export function AdminAdsTab({
  ads, adSlots, adSaving, sliderActive, adBreakSaving = false, activeAdMatchIds = [], token,
  matches, adMatchId, setAdMatchId, payment, socket,
  onToggleAdBreak, onAdFilesSelected, onUploadAllSlots, onSaveAllAds,
  onToggleAd, onDeleteAd, onAdsChanged, setAdSlots,
}: AdsProps) {
  const paidActiveAds = ads.filter((a:any)=>a.is_active && a.payment_status === 'paid');
  const otherActiveMatches = matches.filter((m:any) => activeAdMatchIds.includes(m.id) && m.id !== adMatchId);
  const [adCreateMode, setAdCreateMode] = useState<'designer' | 'upload'>('designer');
  const [qrById, setQrById] = useState<Record<string, UniqueAdQr>>({});
  const [qrLoadingId, setQrLoadingId] = useState<string | null>(null);
  const [qrErrorById, setQrErrorById] = useState<Record<string, string>>({});
  const [utrById, setUtrById] = useState<Record<string, string>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [utrBusyId, setUtrBusyId] = useState<string | null>(null);
  const [utrErrById, setUtrErrById] = useState<Record<string, string>>({});
  const [utrOkById, setUtrOkById] = useState<Record<string, string>>({});
  const price = payment?.ad_price_inr ?? 199;
  const cut = payment?.gullycast_cut_percent ?? 50;
  const gcShare = payment?.gullycast_share_inr ?? Math.round(price * cut / 100);
  const sponsorShare = payment?.sponsor_share_inr ?? Math.max(0, price - gcShare);
  const devApprovalReady = Boolean(payment?.dev_approval_configured);
  const upiId = String(payment?.upi_id || '').trim();
  const upiQrUrl = String(payment?.upi_qr_url || '').trim();
  const upiPayee = String(payment?.upi_payee_name || 'Gullycast').trim();
  const API = process.env.NEXT_PUBLIC_API_URL || '';

  // Real-time developer email approval / rejection listener via Socket.IO
  useEffect(() => {
    if (!socket) return;
    const onVerified = (payload: { adId?: string }) => {
      const verifiedId = String(payload?.adId || '');
      if (verifiedId) {
        setQrById((prev) => {
          if (!prev[verifiedId]) return prev;
          const next = { ...prev };
          delete next[verifiedId];
          return next;
        });
        setUtrErrById((prev) => ({ ...prev, [verifiedId]: '' }));
        setUtrOkById((prev) => ({ ...prev, [verifiedId]: 'Approved by developer! Ad is now LIVE.' }));
      }
      quickNote('Developer approved payment! Ad is now active.');
      onAdsChanged?.();
    };
    const onRejected = (payload: { adId?: string }) => {
      const rejId = String(payload?.adId || '');
      if (rejId) {
        setUtrOkById((prev) => ({ ...prev, [rejId]: '' }));
        setUtrErrById((prev) => ({ ...prev, [rejId]: 'Payment rejected by developer. Please verify and resubmit the correct UTR.' }));
      }
      quickNote('Payment rejected by developer.');
      onAdsChanged?.();
    };
    socket.on('ad:payment-verified', onVerified);
    socket.on('ad:payment-rejected', onRejected);
    return () => {
      socket.off('ad:payment-verified', onVerified);
      socket.off('ad:payment-rejected', onRejected);
    };
  }, [socket, onAdsChanged]);

  // Hydrate cached active QRs for pending unpaid ads on load
  useEffect(() => {
    if (!token) return;
    const pendingAds = ads.filter((a: any) => a.payment_status === 'pending');
    if (!pendingAds.length) return;
    let cancelled = false;
    pendingAds.forEach(async (ad: any) => {
      if (qrById[ad.id]) return;
      try {
        const res = await fetch(`${API}/api/advertisements/${ad.id}/qr-status`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;
        if (json?.payment_status === 'paid') {
          onAdsChanged?.();
          return;
        }
        if (json?.qr_id && json?.qr_image_url) {
          setQrById((prev) => ({
            ...prev,
            [ad.id]: {
              ad_id: ad.id,
              qr_id: json.qr_id,
              qr_image_url: json.qr_image_url,
              amount_inr: Number(json.amount_inr) || price,
              close_by: Number(json.close_by) || 0,
              payment_status: json.payment_status,
            },
          }));
        }
      } catch {}
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ads, token]);

  // Fallback polling every 6s for any open unique QR waiting for bank confirmation
  useEffect(() => {
    const waitingIds = Object.keys(qrById).filter((id) => {
      const ad = ads.find((a: any) => a.id === id);
      return ad && ad.payment_status !== 'paid';
    });
    if (!waitingIds.length || !token) return;
    const timer = window.setInterval(() => {
      waitingIds.forEach(async (adId) => {
        try {
          const res = await fetch(`${API}/api/advertisements/${adId}/qr-status`, {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (!res.ok) return;
          const json = await res.json();
          if (json?.payment_status === 'paid') {
            setQrById((prev) => {
              const next = { ...prev };
              delete next[adId];
              return next;
            });
            quickNote('Payment verified! Ad is now active.');
            onAdsChanged?.();
          }
        } catch {}
      });
    }, 6000);
    return () => window.clearInterval(timer);
  }, [qrById, ads, token, API, onAdsChanged]);

  async function handleSubmitUtr(adId: string) {
    if (!token) return;
    const utr = (utrById[adId] || '').trim();
    const note = (noteById[adId] || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{7,39}$/.test(utr)) {
      setUtrErrById((prev) => ({ ...prev, [adId]: 'Enter a valid 8–40 character UPI UTR (letters, numbers, hyphen only).' }));
      return;
    }
    setUtrBusyId(adId);
    setUtrErrById((prev) => ({ ...prev, [adId]: '' }));
    setUtrOkById((prev) => ({ ...prev, [adId]: '' }));
    try {
      const res = await fetch(`${API}/api/advertisements/${adId}/payment-submitted`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ payment_utr: utr, payment_note: note }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Could not submit UTR for approval');
      }
      setUtrOkById((prev) => ({ ...prev, [adId]: 'Sent to developer email! Ad will turn ON automatically once approved.' }));
      quickNote('UTR sent to developer for secure email approval.');
      onAdsChanged?.();
    } catch (e: any) {
      setUtrErrById((prev) => ({ ...prev, [adId]: e?.message || 'Submission failed' }));
    } finally {
      setUtrBusyId(null);
    }
  }

  async function copyUpiId() {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      quickNote('UPI ID copied');
    } catch {}
  }

  function discardTempBanner(tempPublicId?: string) {
    if (!tempPublicId) return;
    void fetch(`${API}/api/advertisements/discard-temp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ temp_public_id: tempPublicId }),
    }).catch(() => {});
  }

  async function handleDesignerUpload(file: File, meta: { sponsor: string; title: string; link: string }) {
    const form = new FormData();
    form.append('image', file);
    const upRes = await fetch(`${API}/api/advertisements/upload-temp`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const upJson = await upRes.json().catch(() => ({}));
    if (!upRes.ok || !upJson.temp_public_id) {
      throw new Error(upJson.error || 'Banner image upload failed');
    }
    const saveRes = await fetch(`${API}/api/advertisements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        temp_public_id: upJson.temp_public_id,
        title: meta.title,
        sponsor_name: meta.sponsor,
        link_url: meta.link || null,
        match_id: adMatchId || null,
        display_order: ads.length,
      }),
    });
    const saveJson = await saveRes.json().catch(() => ({}));
    if (!saveRes.ok) {
      discardTempBanner(upJson.temp_public_id);
      throw new Error(saveJson.error || 'Could not save banner ad');
    }
    quickNote('Banner saved! Pay via UPI QR and submit the UTR for developer approval.');
    onAdsChanged?.();
  }

  return (
  <div className="flex flex-col gap-5">
    {/* Super-clear 3-step visual flow */}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      {[
        { n: '1', t: 'Create or Upload Banner', d: 'Pick a template or upload artwork', done: ads.length > 0 },
        { n: '2', t: 'Pay Direct UPI (0% Fee)', d: `Scan UPI QR (₹${price}) & enter UTR`, done: ads.some((a:any) => a.payment_status === 'pending' || a.payment_status === 'paid') },
        { n: '3', t: 'Developer Approves Live', d: 'Single-use secure email approval', done: paidActiveAds.length > 0 || ads.some((a:any) => a.payment_status === 'paid') },
      ].map((s) => (
        <div
          key={s.n}
          className={`rounded-2xl border px-3.5 py-3 flex items-center gap-3 ${
            s.done
              ? 'border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)]'
              : 'border-[var(--gc-border)] bg-[var(--gc-surface)]'
          }`}
        >
          <span
            className={`w-7 h-7 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
              s.done ? 'bg-[var(--gc-green)] text-black' : 'bg-[var(--gc-ochre)] text-[#0d111f]'
            }`}
          >
            {s.done ? '✓' : s.n}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--gc-text)] leading-tight">{s.t}</p>
            <p className="text-[11px] text-[var(--gc-text-3)] truncate mt-0.5">{s.d}</p>
          </div>
        </div>
      ))}
    </div>

    <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[11px] uppercase tracking-[.08em] text-[var(--gc-text-3)] font-semibold">Direct UPI billing · 0% gateway fee</p>
            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-[0.05em] ${
              devApprovalReady
                ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/40 text-[var(--gc-green-ink)]'
                : 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)]'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${devApprovalReady ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'}`} />
              {devApprovalReady ? 'Email Approval Ready' : 'Email Setup Needed'}
            </span>
          </div>
          <h3 className="text-[18px] font-semibold text-[var(--gc-text)] mt-1">Pay via UPI QR, verified by Developer Email</h3>
          <p className="text-[13px] text-[var(--gc-text-2)] mt-1 max-w-2xl leading-relaxed">
            Admins cannot self-approve ads. After paying on the official UPI QR below, submit the UTR/reference number — the platform developer receives a secure single-use email link to verify and turn the ad live.
          </p>
        </div>
        <div className="text-right tabular-nums shrink-0">
          <p className="text-[24px] font-bold text-[var(--gc-ochre-ink)]">₹{price}</p>
          <p className="text-[11px] text-[var(--gc-text-3)]">per ad campaign</p>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 py-3 border-y border-[var(--gc-border)] text-[13px] tabular-nums">
        <div><p className="text-[var(--gc-text-3)] text-[11px] uppercase tracking-[0.05em]">Platform share</p><p className="font-semibold text-[var(--gc-text)] mt-0.5">₹{gcShare} ({cut}%)</p></div>
        <div><p className="text-[var(--gc-text-3)] text-[11px] uppercase tracking-[0.05em]">Placement value</p><p className="font-semibold text-[var(--gc-text)] mt-0.5">₹{sponsorShare} sponsor slot</p></div>
        <div><p className="text-[var(--gc-text-3)] text-[11px] uppercase tracking-[0.05em]">Approval mode</p><p className="font-semibold text-[var(--gc-green-ink)] mt-0.5">Developer Email · Single-Use</p></div>
      </div>

      {(upiQrUrl || upiId) && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pt-1">
          {upiQrUrl && (
            <div className="bg-white rounded-xl p-2 border border-[var(--gc-border)] shrink-0">
              <img src={upiQrUrl} alt="Official Gullycast UPI QR" className="w-28 h-28 object-contain" />
            </div>
          )}
          <div className="flex flex-col gap-2 min-w-0">
            <p className="text-[12px] text-[var(--gc-text-2)]">Payee: <strong className="text-[var(--gc-text)]">{upiPayee}</strong></p>
            {upiId && (
              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2.5 py-1.5 rounded-lg bg-[var(--gc-sunken)] border border-[var(--gc-border)] font-mono text-[12px] text-[var(--gc-text)] break-all">{upiId}</code>
                <button
                  type="button"
                  onClick={copyUpiId}
                  className="px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[12px] font-semibold text-[var(--gc-text)] hover:border-[var(--gc-ochre)] cursor-pointer transition-colors"
                >
                  Copy UPI ID
                </button>
              </div>
            )}
            <p className="text-[11px] text-[var(--gc-text-3)]">Save the 12-digit UPI UTR / Reference number after payment and submit it on your ad card below.</p>
          </div>
        </div>
      )}

      {!devApprovalReady && (
        <div className="rounded-xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)] px-3.5 py-3 text-[12px] text-[var(--gc-text-2)] leading-relaxed">
          <p className="font-bold text-[var(--gc-ochre-ink)]">Backend email setup required for developer approval</p>
          <p className="mt-1">
            Add <code className="font-mono text-[11px] text-[var(--gc-text)]">DEVELOPER_EMAIL</code>,{' '}
            <code className="font-mono text-[11px] text-[var(--gc-text)]">BREVO_API_KEY</code>,{' '}
            <code className="font-mono text-[11px] text-[var(--gc-text)]">EMAIL_FROM</code>, and{' '}
            <code className="font-mono text-[11px] text-[var(--gc-text)]">API_URL</code> to your backend server <code className="font-mono text-[11px] text-[var(--gc-text)]">.env</code>.
          </p>
        </div>
      )}
    </div>

    {otherActiveMatches.length > 0 && (
      <div className="bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/35 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[var(--gc-green-ink)] font-bold text-xs uppercase tracking-[0.06em]">
            Ad break currently ON on another match
          </p>
          <p className="text-[var(--gc-text)] text-sm font-medium mt-0.5 truncate">
            {otherActiveMatches.map((m:any) => m.title).join(', ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {otherActiveMatches.map((m:any) => (
            <button
              key={m.id}
              type="button"
              disabled={adBreakSaving}
              onClick={() => onToggleAdBreak(false, m.id)}
              className="px-3 py-1.5 rounded-lg bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/35 text-[var(--gc-live-ink)] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-45 cursor-pointer"
            >
              Turn OFF · {m.title}
            </button>
          ))}
        </div>
      </div>
    )}

    <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[var(--gc-text-2)] text-xs uppercase tracking-widest">Match for ad break</p>
        {activeAdMatchIds.length > 0 && (
          <span className="text-[11px] font-semibold text-[var(--gc-green-ink)] tabular-nums">
            {activeAdMatchIds.length} match{activeAdMatchIds.length === 1 ? '' : 'es'} running ads
          </span>
        )}
      </div>
      <select className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]" value={adMatchId} onChange={e => setAdMatchId(e.target.value)}>
        <option value="">-- Choose a match --</option>
        {matches.map((m:any)=> (
          <option key={m.id} value={m.id}>
            {m.title}{m.status === 'live' ? ' · LIVE' : ''}{activeAdMatchIds.includes(m.id) ? ' · AD ON' : ''}
          </option>
        ))}
      </select>
    </div>

    <div className={`bg-[var(--gc-surface)] border rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 transition-colors ${sliderActive ? 'border-[var(--gc-green)]/50' : 'border-[var(--gc-border)]'}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          <p className="text-[var(--gc-text)] font-bold text-sm">Full-screen Ad Break</p>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-[0.06em] ${
            sliderActive
              ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/40 text-[var(--gc-green-ink)]'
              : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${sliderActive ? 'bg-[var(--gc-green)] animate-pulse' : 'bg-[var(--gc-text-3)]'}`} />
            {adBreakSaving ? 'Saving…' : sliderActive ? 'ON · Live' : 'OFF'}
          </span>
        </div>
        <p className="text-[var(--gc-text-3)] text-xs mt-1 leading-relaxed">
          {!adMatchId
            ? 'Choose a match above to view and control its Ad Break toggle.'
            : sliderActive
              ? 'Paid active ads are currently shown over this match’s live watch preview. Turn OFF to return immediately to live video.'
              : 'Turn ON to show paid active ads full-screen over this match’s live watch preview. While OFF, viewers see uninterrupted live video.'}
        </p>
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        {sliderActive && (
          <button
            type="button"
            disabled={adBreakSaving}
            onClick={() => onToggleAdBreak(false)}
            className="px-3 py-1.5 rounded-lg bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/35 text-[var(--gc-live-ink)] text-xs font-bold hover:brightness-110 transition-all disabled:opacity-45 cursor-pointer"
          >
            Turn OFF ads
          </button>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={sliderActive}
          aria-label="Toggle full-screen ad break"
          disabled={!adMatchId || adBreakSaving}
          onClick={() => onToggleAdBreak(!sliderActive)}
          className={`relative w-14 h-7 rounded-full transition-all flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${sliderActive ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-border)]'}`}
        >
          <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${sliderActive ? 'left-8' : 'left-1'}`} />
        </button>
      </div>
    </div>

    {ads.length > 0 && (
      <AdminCard
        title={
          sliderActive
            ? `Ad Break preview · LIVE on selected match (${paidActiveAds.length} active)`
            : paidActiveAds.length > 0
              ? `Ad Break preview · OFF on match (${paidActiveAds.length} ready · ${ads.length} total)`
              : `Ad Break preview (${ads.length} uploaded — pay unique QR to auto-activate)`
        }
      >
        <AdSliderPreview ads={ads} />
      </AdminCard>
    )}

    <AdminCard
      title={`Create or Upload Banner (${ads.length}/10)`}
      action={
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)]">
          <button
            type="button"
            onClick={() => setAdCreateMode('designer')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              adCreateMode === 'designer'
                ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
            }`}
          >
            Banner Designer
          </button>
          <button
            type="button"
            onClick={() => setAdCreateMode('upload')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              adCreateMode === 'upload'
                ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
            }`}
          >
            Upload Image
          </button>
        </div>
      }
    >
      {adCreateMode === 'designer' ? (
        <SponsorBannerDesigner
          onUseBanner={handleDesignerUpload}
          disabled={ads.length >= 10}
        />
      ) : adSlots.length === 0 ? (
        <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl h-32 transition-all cursor-pointer ${ads.length >= 10 ? 'border-[var(--gc-border)] opacity-40 cursor-not-allowed' : 'border-[var(--gc-border)] hover:border-[var(--gc-ochre)]'}`}>
          <div className="flex flex-col items-center gap-2 text-[var(--gc-text-3)]"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg><span className="text-xs font-medium">{ads.length >= 10 ? 'Maximum 10 ads reached' : `Tap to pick banner image (up to ${10 - ads.length})`}</span></div>
          <input type="file" accept="image/*" multiple className="hidden" disabled={ads.length >= 10} onChange={e => e.target.files && onAdFilesSelected(e.target.files)} />
        </label>
      ) : (
        <div className="flex flex-col gap-3">
          {adSlots.some((s:any)=>!s.tempId && !s.saved) && <button onClick={onUploadAllSlots} disabled={adSlots.some((s:any)=>s.uploading)} className="w-full min-h-[42px] py-2 rounded-xl bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold transition-all disabled:opacity-40 cursor-pointer">{adSlots.some((s:any)=>s.uploading) ? 'Uploading...' : `Upload ${adSlots.filter((s:any)=>!s.tempId).length} image(s)`}</button>}
          {adSlots.map((slot:any, i:number) => (
            <div key={i} className="flex flex-col sm:flex-row gap-3 bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3">
              <div className="flex items-start justify-between gap-2 sm:block shrink-0">
                <div className="relative w-24 h-16 sm:w-20 sm:h-14 rounded-lg overflow-hidden flex-shrink-0"><img src={slot.preview} alt="" className="w-full h-full object-cover" />{slot.uploading && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" className="animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></div>}{slot.saved && <div className="absolute inset-0 bg-[var(--gc-green)]/60 flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg></div>}</div>
                <button onClick={() => { if (slot.tempId && !slot.saved) discardTempBanner(slot.tempId); setAdSlots((prev:any[]) => prev.filter((_:any,j:number)=> j!==i)); }} aria-label="Remove banner" className="sm:hidden w-8 h-8 rounded-lg grid place-items-center text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] hover:bg-[var(--gc-raised)] transition-colors cursor-pointer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
              </div>
              <div className="grid sm:grid-cols-2 gap-2 flex-1 min-w-0">
                <input placeholder="Sponsor name" value={slot.sponsor} disabled={!slot.tempId || slot.saved} onChange={e => setAdSlots((prev:any[]) => prev.map((s:any,j:number)=> j===i?{...s,sponsor:e.target.value}:s))} className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 min-w-0" />
                <input placeholder="Ad title *" value={slot.title} disabled={!slot.tempId || slot.saved} onChange={e => setAdSlots((prev:any[]) => prev.map((s:any,j:number)=> j===i?{...s,title:e.target.value}:s))} className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 min-w-0" />
                <select value={slot.matchId} disabled={slot.saved} onChange={e => setAdSlots((prev:any[]) => prev.map((s:any,j:number)=> j===i?{...s,matchId:e.target.value}:s))} className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 min-w-0"><option value="">All matches</option>{matches.map((m:any)=> <option key={m.id} value={m.id}>{m.title}</option>)}</select>
                <input placeholder="Click URL (optional)" value={slot.link} disabled={!slot.tempId || slot.saved} onChange={e => setAdSlots((prev:any[]) => prev.map((s:any,j:number)=> j===i?{...s,link:e.target.value}:s))} className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40 min-w-0" />
              </div>
              <button onClick={() => { if (slot.tempId && !slot.saved) discardTempBanner(slot.tempId); setAdSlots((prev:any[]) => prev.filter((_:any,j:number)=> j!==i)); }} aria-label="Remove banner" className="hidden sm:block text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] transition-colors flex-shrink-0 self-start mt-1 cursor-pointer"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
            </div>
          ))}
          {adSlots.some((s:any)=>s.tempId && !s.saved) && <button onClick={onSaveAllAds} disabled={adSaving || adSlots.filter((s:any)=>s.tempId && !s.saved).every((s:any)=>!s.title.trim())} className="w-full min-h-[44px] py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-black font-bold text-sm transition-all disabled:opacity-40 cursor-pointer">{adSaving ? 'Saving...' : `Save ${adSlots.filter((s:any)=>s.tempId && s.title.trim() && !s.saved).length} ad(s)`}</button>}
        </div>
      )}
    </AdminCard>

    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-1"><span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest">Ads & payments</span><span className="text-[var(--gc-text-3)] text-xs tabular-nums">{ads.length}/10</span></div>
      {ads.length === 0 ? <div className="text-center py-10 text-[var(--gc-text-3)] text-sm">No ads yet. Add one above.</div> : ads.map((ad:any) => {
        const st = ad.payment_status || 'unpaid';
        const stCls = st === 'paid' ? 'text-[var(--gc-green-ink)]' : st === 'pending' ? 'text-[var(--gc-ochre-ink)]' : st === 'rejected' ? 'text-[var(--gc-live-ink)]' : 'text-[var(--gc-text-3)]';
        const views = Number(ad.impressions) || 0;
        const taps = Number(ad.clicks) || 0;
        const ctr = Number(ad.ctr) || 0;
        const adAmount = Number(ad.amount_inr) || price;
        const activeQr = qrById[ad.id];
        const qrErrMsg = qrErrorById[ad.id];
        const isGenerating = qrLoadingId === ad.id;
        const expiresText = activeQr?.close_by
          ? new Date(activeQr.close_by * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          : '';
        const copyRoiSummary = async () => {
          const text = `Sponsor ROI Report — Gullycast\nSponsor: ${ad.sponsor_name || ad.title}\nCampaign: ${ad.title}\nLive Ad Break Views: ${views}\nSponsor Link Taps: ${taps} (${ctr}% CTR)\nPlacement Value: ₹${adAmount}`;
          try {
            await navigator.clipboard.writeText(text);
            quickNote('Sponsor ROI summary copied');
          } catch {}
        };
        const copyQrUrl = async () => {
          if (!activeQr?.qr_image_url) return;
          try {
            await navigator.clipboard.writeText(activeQr.qr_image_url);
            quickNote('Unique QR link copied to share with sponsor');
          } catch {}
        };
        return (
          <div key={ad.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <img src={ad.image_url} alt={ad.title} className="w-16 h-10 object-cover rounded-lg flex-shrink-0 border border-[var(--gc-border)]" />
              <div className="flex-1 min-w-[160px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-[var(--gc-text)] text-sm font-medium truncate">{ad.title}</p>
                  <span className={`text-[10.5px] font-bold uppercase tracking-[0.05em] ${stCls}`}>
                    {st === 'paid' ? 'PAID · DEV APPROVED' : st === 'pending' ? 'AWAITING DEV APPROVAL' : st === 'rejected' ? 'REJECTED · RESUBMIT' : st}
                  </span>
                </div>
                <p className="text-[var(--gc-text-3)] text-xs truncate tabular-nums">
                  {ad.sponsor_name ? `${ad.sponsor_name} · ` : ''}₹{adAmount} · Platform ₹{ad.gullycast_share_inr ?? gcShare} · Value ₹{ad.sponsor_share_inr ?? sponsorShare}
                </p>
                <p className="text-[11px] text-[var(--gc-text-2)] tabular-nums mt-0.5">
                  ROI: {views.toLocaleString()} views · {taps.toLocaleString()} taps · {ctr}% CTR
                </p>
                {ad.payment_utr && (
                  <p className="text-[11px] text-[var(--gc-text-3)] tabular-nums break-all">
                    UTR: {ad.payment_utr}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
                <button type="button" onClick={copyRoiSummary} className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] cursor-pointer">Copy ROI</button>
                <button onClick={() => onToggleAd(ad.id, ad.is_active)} disabled={st !== 'paid'} title={st !== 'paid' ? 'Developer email approval required to activate' : (ad.is_active ? 'Turn off' : 'Turn on')} className={`text-xs px-2.5 py-1 rounded-lg border transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${ad.is_active ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'}`}>{ad.is_active ? 'ON' : 'OFF'}</button>
                <button onClick={() => onDeleteAd(ad.id)} aria-label="Delete ad" className="w-7 h-7 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-live-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-live)]/25 text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] flex items-center justify-center transition-all cursor-pointer"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg></button>
              </div>
            </div>
            {st !== 'paid' && (
              <div className="pt-3 border-t border-[var(--gc-border)] flex flex-col gap-2.5">
                {st === 'pending' && (
                  <p className="text-[12px] text-[var(--gc-ochre-ink)] font-medium">
                    Sent to developer email for verification (UTR: <span className="font-mono">{ad.payment_utr}</span>). You can update it below only if you entered a wrong UTR.
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                  <input
                    placeholder="UPI UTR / Ref (e.g. 432189012345)"
                    value={utrById[ad.id] ?? ''}
                    onChange={(e) => setUtrById((prev) => ({ ...prev, [ad.id]: e.target.value }))}
                    className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] min-w-0 font-mono"
                  />
                  <input
                    placeholder="Optional note (payer name)"
                    value={noteById[ad.id] ?? ''}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [ad.id]: e.target.value }))}
                    className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] min-w-0"
                  />
                  <button
                    type="button"
                    disabled={utrBusyId === ad.id}
                    onClick={() => handleSubmitUtr(ad.id)}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold hover:brightness-105 transition-all disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {utrBusyId === ad.id ? 'Sending…' : st === 'pending' ? 'Resend UTR' : `Submit UTR (₹${adAmount})`}
                  </button>
                </div>
                {upiId && (
                  <a
                    href={`upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiPayee)}&am=${encodeURIComponent(String(adAmount))}&cu=INR&tn=${encodeURIComponent(`Gullycast Ad ${ad.id.slice(0, 8)}`)}`}
                    className="inline-flex items-center justify-center w-fit px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[11.5px] font-semibold text-[var(--gc-text)] hover:border-[var(--gc-ochre)] transition-colors"
                  >
                    Open UPI App (₹{adAmount}) →
                  </a>
                )}
                {utrErrById[ad.id] && (
                  <p className="text-[12px] text-[var(--gc-live-ink)] leading-snug">{utrErrById[ad.id]}</p>
                )}
                {utrOkById[ad.id] && (
                  <p className="text-[12px] text-[var(--gc-green-ink)] leading-snug">{utrOkById[ad.id]}</p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  </div>
  );
}

// ── More Pages Tab ─────────────────────────────────────────────────
export function AdminMoreTab() {
  const steps = [
    { num: '1', title: 'Create match', desc: 'Matches tab: add title, teams, venue, date, status + logos.' },
    { num: '2', title: 'Add stream', desc: 'Streams tab: add YouTube/HLS URL per match/camera.' },
    { num: '3', title: 'Setup', desc: 'Setup tab: verify URL, read go-live guide.' },
    { num: '4', title: 'Score live', desc: 'Score tab: pick match, mark stream start, score balls. Highlights auto-captured on 4/6/W/NB/WD.' },
    { num: '5', title: 'Ads', desc: 'Ads tab: upload creatives, pick match, start/stop ad break.' },
    { num: '6', title: 'End / reset', desc: 'End match/save highlights or reset for next match flow.' },
  ];

  const ideas = [
    { title: 'Teams and players', desc: 'Add teams once, with logo, captain and squad. Pick them while creating a match instead of typing names every time. Prevents spelling mismatches.', who: 'You save time, users see correct names', status: 'Next' },
    { title: 'Scorers and roles', desc: 'Invite friends as scorers/camera operators for one match only. Limited access - no ads/delete matches.', who: 'You can share work safely', status: 'Planned' },
    { title: 'Tournaments', desc: 'Group matches into a tournament with points table, fixtures, sponsor. Ads can be linked to a whole tournament.', who: 'Organisers, sponsors, users', status: 'Planned' },
    { title: 'Push notifications', desc: 'Send alerts: match starts in 10 min, final tonight. Target followers/team/turf audience.', who: 'Users come back more often', status: 'Planned' },
    { title: 'Turfs and bookings', desc: 'List turfs with price, photos, opening hours. Later take bookings and show free slots.', who: 'Turf owners, players', status: 'Later' },
    { title: 'Highlights library', desc: 'Review auto clips from YouTube tracker, trim, pin best ones on home page.', who: 'You control quality', status: 'Now relevant' },
    { title: 'Reports and numbers', desc: 'Viewers per match, peak minute, ad views/taps, new users/day. Simple useful dashboard.', who: 'You and sponsors', status: 'Later' },
    { title: 'Moderation', desc: 'Report button on comments/chat. Queue to hide comment or ban user.', who: 'Keeps app friendly', status: 'Later' },
    { title: 'Settings and audit log', desc: 'Who changed what and when: score edits, deleted matches, ad changes. Branding/default format.', who: 'Catches mistakes quickly', status: 'Later' },
  ];

  const router = useRouter();
  const ROUTE_BY_TITLE: Record<string, string> = {
    'Teams and players': '/admin/teams',
    'Scorers and roles': '/admin/scorers',
    Tournaments: '/admin/tournaments',
    'Push notifications': '/admin/notifications',
    'Turfs and bookings': '/admin/turfs',
    'Highlights library': '/admin/highlights',
    'Reports and numbers': '/admin/reports',
    Moderation: '/admin/moderation',
    'Settings and audit log': '/admin/settings',
  };

  function goToPage(title: string) {
    const url = ROUTE_BY_TITLE[title];
    if (url) router.push(url);
  }

  return (
    <div className="flex flex-col gap-5">
      <AdminCard title="Admin flow — how it works right now">
        <p className="text-sm text-[var(--gc-text-2)] -mt-2">Follow this order to run a match from start to finish.</p>
        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          {steps.map((s) => (
            <div key={s.num} className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3.5">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-6 h-6 rounded-full bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold flex items-center justify-center">{s.num}</span>
                <span className="font-semibold text-[var(--gc-text)]">{s.title}</span>
              </div>
              <p className="text-[var(--gc-text-2)] leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </AdminCard>

      <AdminCard title="Pages worth adding next">
        <p className="text-sm text-[var(--gc-text-2)] -mt-2">Suggested admin/organiser roadmap. Build in this order for max value.</p>
        <div className="flex flex-col">
          {ideas.map((x) => (
            <Link key={x.title} href={ROUTE_BY_TITLE[x.title]} className="block">
              <div className="grid md:grid-cols-[240px_1fr_200px] gap-3 md:gap-5 py-4 border-b last:border-b-0 border-[var(--gc-border)] hover:bg-[var(--gc-raised)] cursor-pointer transition-colors">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[14px] font-semibold text-[var(--gc-text)]">{x.title}</h3>
                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${x.status==='Now relevant'?'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20':x.status==='Next'?'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border-[var(--gc-ochre)]/20':'bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] border-[var(--gc-border)]'}`}>{x.status}</span>
              </div>
              <p className="text-sm text-[var(--gc-text-2)] leading-relaxed">{x.desc}</p>
              <div className="text-[12px] text-[var(--gc-ochre-ink)] font-medium">{x.who}</div>
            </div>
          </Link>
          ))}
        </div>
      </AdminCard>
    </div>
  );
}
