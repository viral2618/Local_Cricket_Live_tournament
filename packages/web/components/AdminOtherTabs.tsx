'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { AdminCard } from './AdminShared';
import ScoreControl from '@/components/ScoreControl';
import AdSliderPreview from '@/components/AdSliderPreview';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';

interface Match {
  id: string;
  title: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
}

// ── Score Tab ────────────────────────────────────────────────
interface ScoreProps {
  matches: Match[];
  selected: string;
  onSelect: (id: string) => void;
}

export function AdminScoreTab({ matches, selected, onSelect }: ScoreProps) {
  const selectedMatch = matches.find((m) => m.id === selected);
  const [commentaryOn, setCommentaryOn] = useState(false);
  const [showMatchList, setShowMatchList] = useState(!selected);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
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

  useEffect(() => { setCommentaryOn(false); }, [selected]);
  useEffect(() => { if (!selected) setShowMatchList(true); }, [selected]);

  return (
    <div className="flex flex-col gap-4">
      {selected && !showMatchList && selectedMatch && (
        <div className="flex items-center gap-3 bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
              {selectedMatch.team_logo_home
                ? <img src={selectedMatch.team_logo_home} alt="" className="w-full h-full object-contain p-0.5" />
                : <span className="text-[9px] font-bold text-[var(--gc-text-3)]">{(selectedMatch.team_home || 'H').slice(0, 2).toUpperCase()}</span>}
            </div>
            <span className="text-[var(--gc-text-3)] text-[10px]">vs</span>
            <div className="w-7 h-7 rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] overflow-hidden flex items-center justify-center">
              {selectedMatch.team_logo_away
                ? <img src={selectedMatch.team_logo_away} alt="" className="w-full h-full object-contain p-0.5" />
                : <span className="text-[9px] font-bold text-[var(--gc-text-3)]">{(selectedMatch.team_away || 'A').slice(0, 2).toUpperCase()}</span>}
            </div>
          </div>
          <span className="text-[var(--gc-text)] font-semibold text-sm truncate flex-1">{selectedMatch.title}</span>
          <button
            type="button"
            onClick={() => setShowMatchList(true)}
            className="text-[11px] font-semibold text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/30 px-2.5 py-1 rounded-lg hover:bg-[var(--gc-ochre-tint)] transition-colors shrink-0"
          >
            Switch Match
          </button>
        </div>
      )}

      {showMatchList && (
        <AdminCard title="Choose a match to score">
          <div className="flex flex-col gap-2">
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelect(m.id)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left ${
                  selected === m.id
                    ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-text)]'
                    : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:bg-[var(--gc-glass-lens)] hover:text-[var(--gc-text)]'
                }`}
              >
                <div className="flex items-center gap-1.5 shrink-0">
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
              </button>
            ))}
            {matches.length === 0 && (
              <p className="text-[var(--gc-text-3)] text-sm text-center py-4">No matches yet. Create one in the Matches tab first.</p>
            )}
          </div>
        </AdminCard>
      )}

      {selected && (
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-[var(--gc-text)] font-bold text-sm flex items-center gap-2">
              Live Voice Commentary
              {commentaryOn && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 text-[var(--gc-green-ink)]">ON</span>
              )}
            </p>
            <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Har ball pe live commentary + voice announcement enable karein</p>
          </div>
          <button
            type="button"
            onClick={() => toggleCommentary(!commentaryOn)}
            aria-label="Toggle live voice commentary"
            className={`relative w-14 h-7 rounded-full transition-all shrink-0 ${commentaryOn ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-border)]'}`}
          >
            <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${commentaryOn ? 'left-8' : 'left-1'}`} />
          </button>
        </div>
      )}

      {selected ? (
        <ScoreControl
          matchId={selected}
          matchTitle={selectedMatch?.title || ''}
          teamHome={selectedMatch?.team_home}
          teamAway={selectedMatch?.team_away}
        />
      ) : (
        <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">Choose a match above to open the scorer console.</div>
      )}
    </div>
  );
}

// ── Broadcast & OBS Setup Tab ──────────────────────────────────────────────
interface SetupProps {
  activeMatchId?: string;
  onGoToStreams: () => void;
  onCopyObs?: (matchId: string) => void;
}

export function AdminSetupTab({ activeMatchId, onGoToStreams, onCopyObs }: SetupProps) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gullycast.com';
  const overlayUrl = activeMatchId ? `${origin}/match/${activeMatchId}/overlay` : `${origin}/match/<MATCH_ID>/overlay`;

  return (
    <div className="flex flex-col gap-4">
      <AdminCard title="1. Connect YouTube Live to Gullycast">
        <div className="flex flex-col gap-2.5 text-xs text-[var(--gc-text-2)]">
          <p>Start your YouTube Live stream from phone (YouTube / Prism Live) or laptop (OBS Studio), copy the stream URL, and paste it in the Streams tab:</p>
          <div className="flex flex-wrap gap-2">
            {['https://www.youtube.com/watch?v=XXXXXXXXXXX', 'https://www.youtube.com/live/XXXXXXXXXXX'].map((url) => (
              <span key={url} className="font-mono text-xs text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/20 px-3 py-1.5 rounded-lg select-all">
                {url}
              </span>
            ))}
          </div>
          <p className="text-[var(--gc-text-3)]">Gullycast automatically extracts the YouTube Video ID so your scorer only taps &ldquo;Sync Highlight Clock Now&rdquo; once when play starts.</p>
          <button
            type="button"
            onClick={onGoToStreams}
            className="bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] text-xs font-bold px-4 py-2 rounded-xl w-fit transition-all"
          >
            Go to Streams Tab →
          </button>
        </div>
      </AdminCard>

      <AdminCard title="2. TV-Style OBS / Prism Live Score Overlay (Optional)">
        <div className="flex flex-col gap-3 text-xs text-[var(--gc-text-2)]">
          <p>
            Want IPL-style live score graphics and sponsor banners directly on top of your YouTube Live video? Add a <strong>Browser Source / Web Overlay</strong> (1920 × 1080, transparent background) in OBS Studio or Prism Live and paste this URL:
          </p>
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
            <code className="flex-1 font-mono text-xs bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-[var(--gc-text)] break-all select-all">
              {overlayUrl}
            </code>
            {activeMatchId && onCopyObs && (
              <button
                type="button"
                onClick={() => onCopyObs(activeMatchId)}
                className="whitespace-nowrap px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-xs hover:opacity-90"
              >
                Copy OBS URL
              </button>
            )}
            {activeMatchId && (
              <Link
                href={`/match/${activeMatchId}/overlay`}
                target="_blank"
                className="whitespace-nowrap px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] font-semibold text-xs text-center hover:bg-[var(--gc-raised)]"
              >
                Preview Overlay ↗
              </Link>
            )}
          </div>
          <p className="text-[var(--gc-text-3)]">
            Tip: Append <span className="font-mono">?ads=0</span> if you want to hide the sponsor corner bug on the OBS feed.
          </p>
        </div>
      </AdminCard>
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
}

interface AdsProps {
  ads: any[];
  adSlots: any[];
  adSaving: boolean;
  sliderActive: boolean;
  token: string | null;
  matches: any[];
  adMatchId: string;
  setAdMatchId: (v: string) => void;
  payment: AdPaymentConfig | null;
  onToggleAdBreak: (v: boolean) => void;
  onAdFilesSelected: (files: FileList) => void;
  onUploadAllSlots: () => void;
  onSaveAllAds: () => void;
  onToggleAd: (id: string, current: boolean) => void;
  onDeleteAd: (id: string) => void;
  onSubmitPayment: (id: string, utr: string, note: string) => void;
  onVerifyPayment: (id: string, action: 'approve' | 'reject') => void;
  setAdSlots: any;
}

export function AdminAdsTab({
  ads, adSlots, adSaving, sliderActive,
  matches, adMatchId, setAdMatchId, payment,
  onToggleAdBreak, onAdFilesSelected, onUploadAllSlots, onSaveAllAds,
  onToggleAd, onDeleteAd, onSubmitPayment, onVerifyPayment, setAdSlots,
}: AdsProps) {
  const activeAds = ads.filter((a: any) => a.is_active && a.payment_status === 'paid');
  const [utrById, setUtrById] = useState<Record<string, string>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [confirmDelId, setConfirmDelId] = useState('');

  const price = payment?.ad_price_inr ?? 199;
  const cut = payment?.gullycast_cut_percent ?? 50;
  const gcShare = payment?.gullycast_share_inr ?? Math.round((price * cut) / 100);
  const sponsorShare = payment?.sponsor_share_inr ?? Math.max(0, price - gcShare);

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[.08em] text-[var(--gc-text-3)] font-semibold">Sponsor payment</p>
            <h3 className="text-[18px] font-semibold text-[var(--gc-text)] mt-1">Pay by UPI, then run the ad</h3>
            <p className="text-[13px] text-[var(--gc-text-2)] mt-1 max-w-2xl">
              After sponsor pays, enter UTR and approve. Paid active ads appear on both the Watch screen and OBS Broadcast Overlay.
            </p>
          </div>
          <div className="text-right">
            <p className="text-[24px] font-bold text-[var(--gc-ochre-ink)] tabular-nums">₹{price}</p>
            <p className="text-[11px] text-[var(--gc-text-3)]">per ad campaign</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-3 gap-3 text-[13px]">
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3">
            <p className="text-[var(--gc-text-3)] text-[11px] uppercase">Gullycast</p>
            <p className="font-semibold text-[var(--gc-text)] tabular-nums">₹{gcShare} ({cut}%)</p>
          </div>
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3">
            <p className="text-[var(--gc-text-3)] text-[11px] uppercase">Organiser share</p>
            <p className="font-semibold text-[var(--gc-text)] tabular-nums">₹{sponsorShare}</p>
          </div>
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3">
            <p className="text-[var(--gc-text-3)] text-[11px] uppercase">UPI ID</p>
            <p className="font-semibold text-[var(--gc-text)] break-all">{payment?.upi_id || 'Set in Settings'}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {payment?.upi_qr_url ? (
            <img src={payment.upi_qr_url} alt="Gullycast UPI QR" className="w-28 h-28 rounded-xl border border-[var(--gc-border)] bg-white object-contain p-2" />
          ) : (
            <Link href="/admin/settings" className="w-28 h-28 rounded-xl border border-dashed border-[var(--gc-border)] grid place-items-center text-[11px] text-[var(--gc-ochre-ink)] text-center px-2 hover:bg-[var(--gc-glass-field)]">
              Upload QR in Settings →
            </Link>
          )}
          <div className="text-[12.5px] text-[var(--gc-text-2)] flex flex-col gap-0.5">
            <p><span className="text-[var(--gc-text-3)]">Payee:</span> {payment?.upi_payee_name || 'Gullycast'}</p>
            <p><span className="text-[var(--gc-text-3)]">Step 1:</span> Upload sponsor creative below.</p>
            <p><span className="text-[var(--gc-text-3)]">Step 2:</span> Add UTR and click Approve to unlock live display.</p>
          </div>
        </div>
      </div>

      <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-[var(--gc-text)] font-bold text-sm">Live Ad Break Overlay</p>
          <p className="text-[var(--gc-text-3)] text-xs mt-0.5">Shows paid active sponsor ads on the selected match stream.</p>
          <select
            className="mt-2 w-full sm:w-auto max-w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
            value={adMatchId}
            onChange={(e) => setAdMatchId(e.target.value)}
          >
            <option value="">-- Choose a match --</option>
            {matches.map((m: any) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </div>
        <button
          type="button"
          onClick={() => onToggleAdBreak(!sliderActive)}
          aria-label="Toggle ad break"
          className={`relative w-14 h-7 rounded-full transition-all shrink-0 ${sliderActive ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-border)]'}`}
        >
          <span className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transition-all duration-200 ${sliderActive ? 'left-8' : 'left-1'}`} />
        </button>
      </div>

      {activeAds.length > 0 && <AdminCard title="Live preview (paid ads only)"><AdSliderPreview ads={activeAds} /></AdminCard>}

      <AdminCard title={`Upload sponsor ad (${ads.length}/10)`}>
        {adSlots.length === 0 ? (
          <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl h-28 transition-all cursor-pointer ${ads.length >= 10 ? 'border-[var(--gc-border)] opacity-40 cursor-not-allowed' : 'border-[var(--gc-border)] hover:border-[var(--gc-ochre)]'}`}>
            <div className="flex flex-col items-center gap-2 text-[var(--gc-text-3)]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
              <span className="text-xs">{ads.length >= 10 ? 'Maximum 10 ads reached' : `Select banner images (up to ${10 - ads.length})`}</span>
            </div>
            <input type="file" accept="image/*" multiple className="hidden" disabled={ads.length >= 10} onChange={(e) => e.target.files && onAdFilesSelected(e.target.files)} />
          </label>
        ) : (
          <div className="flex flex-col gap-3">
            {adSlots.some((s: any) => !s.tempId && !s.saved) && (
              <button
                type="button"
                onClick={onUploadAllSlots}
                disabled={adSlots.some((s: any) => s.uploading)}
                className="w-full py-2 rounded-xl bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold transition-all disabled:opacity-40"
              >
                {adSlots.some((s: any) => s.uploading) ? 'Uploading…' : `Upload ${adSlots.filter((s: any) => !s.tempId).length} image(s)`}
              </button>
            )}
            {adSlots.map((slot: any, i: number) => (
              <div key={i} className="flex gap-3 bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3">
                <div className="relative w-20 h-14 rounded-lg overflow-hidden shrink-0">
                  <img src={slot.preview} alt="" className="w-full h-full object-cover" />
                  {slot.uploading && <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-white text-[10px]">…</div>}
                  {slot.saved && <div className="absolute inset-0 bg-[var(--gc-green)]/60 flex items-center justify-center text-white text-xs font-bold">✓</div>}
                </div>
                <div className="grid sm:grid-cols-2 gap-2 flex-1 min-w-0">
                  <input placeholder="Sponsor name" value={slot.sponsor} disabled={!slot.tempId || slot.saved} onChange={(e) => setAdSlots((prev: any[]) => prev.map((s: any, j: number) => (j === i ? { ...s, sponsor: e.target.value } : s)))} className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40" />
                  <input placeholder="Ad title *" value={slot.title} disabled={!slot.tempId || slot.saved} onChange={(e) => setAdSlots((prev: any[]) => prev.map((s: any, j: number) => (j === i ? { ...s, title: e.target.value } : s)))} className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40" />
                  <select value={slot.matchId} disabled={slot.saved} onChange={(e) => setAdSlots((prev: any[]) => prev.map((s: any, j: number) => (j === i ? { ...s, matchId: e.target.value } : s)))} className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40">
                    <option value="">All matches</option>
                    {matches.map((m: any) => <option key={m.id} value={m.id}>{m.title}</option>)}
                  </select>
                  <input placeholder="Click URL (optional)" value={slot.link} disabled={!slot.tempId || slot.saved} onChange={(e) => setAdSlots((prev: any[]) => prev.map((s: any, j: number) => (j === i ? { ...s, link: e.target.value } : s)))} className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] disabled:opacity-40" />
                </div>
                <button type="button" onClick={() => setAdSlots((prev: any[]) => prev.filter((_: any, j: number) => j !== i))} className="text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] shrink-0 self-start">×</button>
              </div>
            ))}
            {adSlots.some((s: any) => s.tempId && !s.saved) && (
              <button
                type="button"
                onClick={onSaveAllAds}
                disabled={adSaving || adSlots.filter((s: any) => s.tempId && !s.saved).every((s: any) => !s.title.trim())}
                className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-black font-bold text-sm transition-all disabled:opacity-40"
              >
                {adSaving ? 'Saving…' : `Save ${adSlots.filter((s: any) => s.tempId && s.title.trim() && !s.saved).length} ad(s)`}
              </button>
            )}
          </div>
        )}
      </AdminCard>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-[var(--gc-text-3)] text-xs uppercase tracking-widest font-semibold">Ads & Payments</span>
          <span className="text-[var(--gc-text-3)] text-xs tabular-nums">{ads.length}/10</span>
        </div>
        {ads.length === 0 ? (
          <div className="text-center py-10 text-[var(--gc-text-3)] text-sm">No ads yet. Upload a sponsor banner above.</div>
        ) : (
          ads.map((ad: any) => {
            const st = ad.payment_status || 'unpaid';
            const stCls = st === 'paid'
              ? 'text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border-[var(--gc-green)]/25'
              : st === 'pending'
                ? 'text-[var(--gc-ochre-ink)] bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/25'
                : st === 'rejected'
                  ? 'text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)] border-[var(--gc-live)]/25'
                  : 'text-[var(--gc-text-2)] bg-[var(--gc-glass-field)] border-[var(--gc-border)]';
            const confirming = confirmDelId === ad.id;
            return (
              <div key={ad.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl p-3 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <img src={ad.image_url} alt={ad.title} className="w-16 h-10 object-cover rounded-lg shrink-0 border border-[var(--gc-border)]" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-[var(--gc-text)] text-sm font-medium truncate">{ad.title}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md border font-semibold uppercase ${stCls}`}>{st}</span>
                    </div>
                    <p className="text-[var(--gc-text-3)] text-xs truncate">
                      {ad.sponsor_name ? `${ad.sponsor_name} · ` : ''}₹{ad.amount_inr || price} · Gullycast ₹{ad.gullycast_share_inr ?? gcShare}
                      {ad.impressions ? ` · ${ad.impressions} views` : ''}
                      {ad.taps ? ` · ${ad.taps} taps` : ''}
                    </p>
                    {ad.payment_utr && <p className="text-[11px] text-[var(--gc-text-3)] font-mono">UTR: {ad.payment_utr}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleAd(ad.id, ad.is_active)}
                      disabled={st !== 'paid'}
                      title={st !== 'paid' ? 'Approve payment before going live' : (ad.is_active ? 'Turn off' : 'Turn on')}
                      className={`text-xs px-2.5 py-1 rounded-lg border transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                        ad.is_active
                          ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/30 text-[var(--gc-green-ink)]'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
                      }`}
                    >
                      {ad.is_active ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirming) { setConfirmDelId(ad.id); return; }
                        setConfirmDelId('');
                        onDeleteAd(ad.id);
                      }}
                      onBlur={() => setConfirmDelId('')}
                      className={`text-xs px-2 py-1 rounded-lg border transition-all ${
                        confirming
                          ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/40 text-[var(--gc-live-ink)] font-semibold'
                          : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'
                      }`}
                    >
                      {confirming ? 'Confirm?' : 'Del'}
                    </button>
                  </div>
                </div>
                {st !== 'paid' && (
                  <div className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
                    <input value={utrById[ad.id] ?? ad.payment_utr ?? ''} onChange={(e) => setUtrById((p) => ({ ...p, [ad.id]: e.target.value }))} placeholder="UPI UTR / reference" className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]" />
                    <input value={noteById[ad.id] ?? ad.payment_note ?? ''} onChange={(e) => setNoteById((p) => ({ ...p, [ad.id]: e.target.value }))} placeholder="Note (optional)" className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]" />
                    <button type="button" onClick={() => onSubmitPayment(ad.id, utrById[ad.id] ?? ad.payment_utr ?? '', noteById[ad.id] ?? ad.payment_note ?? '')} className="px-3 py-2 rounded-lg border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text)] hover:bg-[var(--gc-glass-field)]">Submit UTR</button>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => onVerifyPayment(ad.id, 'approve')} className="px-3 py-2 rounded-lg bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border border-[var(--gc-green)]/25 text-xs font-semibold">Approve</button>
                      <button type="button" onClick={() => onVerifyPayment(ad.id, 'reject')} className="px-3 py-2 rounded-lg bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border border-[var(--gc-live)]/25 text-xs font-semibold">Reject</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function AdminMoreTab() { return null; }
