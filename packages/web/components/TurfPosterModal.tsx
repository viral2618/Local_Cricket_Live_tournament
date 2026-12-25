'use client';

import { useEffect, useState } from 'react';
import { generateTurfPosterDataUrl } from '@/lib/qrPoster';
import { quickNote } from './Feedback';
import { isMobileOrPwa, savePngImage } from '@/lib/saveImage';

interface Props {
  matchId: string;
  matchTitle: string;
  venue?: string;
  onClose: () => void;
}

export default function TurfPosterModal({ matchId, matchTitle, venue, onClose }: Props) {
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const watchUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/match/${matchId}/watch?src=qr`
      : `https://gullycast.app/match/${matchId}/watch?src=qr`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr('');
    generateTurfPosterDataUrl({
      matchId,
      matchTitle,
      venue,
      watchUrl,
    })
      .then((url) => {
        if (!cancelled) setPosterUrl(url);
      })
      .catch((e: any) => {
        if (!cancelled) setErr(e?.message || 'Could not render poster');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, matchTitle, venue, watchUrl]);

  async function handleDownload() {
    if (!posterUrl) return;
    const safeName = matchTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const filename = `gullycast-poster-${safeName || matchId.slice(0, 8)}.png`;
    try {
      const result = await savePngImage(posterUrl, filename, `${matchTitle} · QR Poster`);
      if (result === 'shared') {
        quickNote('Tap "Save Image" to add poster to Photos');
      } else if (result === 'downloaded') {
        quickNote('A4 poster saved as PNG');
      } else if (result === 'unsupported') {
        quickNote('Press & hold the poster → Save to Photos');
      }
    } catch {
      quickNote('Could not save poster — press & hold image to save');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(watchUrl);
      quickNote('QR watch link copied');
    } catch {}
  }

  function handlePrint() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  return (
    <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .gc-print-poster, .gc-print-poster * { visibility: visible !important; }
          .gc-print-poster {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            object-fit: contain !important;
            background: white !important;
          }
        }
      `}</style>
      <div className="w-full max-w-[540px] bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        <div className="px-5 py-4 border-b border-[var(--gc-border)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)] font-semibold">
              Turf QR Poster · A4
            </p>
            <h2 className="text-[16px] font-bold text-[var(--gc-text)] truncate">{matchTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poster preview"
            className="w-9 h-9 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] grid place-items-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col items-center gap-4 bg-[var(--gc-bg)]/50">
          {loading ? (
            <div className="py-16 text-sm text-[var(--gc-text-3)]">Rendering A4 QR poster…</div>
          ) : err ? (
            <div className="py-12 text-sm text-[var(--gc-live-ink)]">{err}</div>
          ) : (
            <img
              src={posterUrl}
              alt={`Printable A4 QR poster for ${matchTitle}`}
              className="gc-print-poster w-full max-w-[340px] rounded-xl border border-[var(--gc-border)] shadow-lg bg-white"
            />
          )}
          <p className="text-[12px] text-[var(--gc-text-3)] text-center max-w-[44ch]">
            Print and tape this sheet at the turf entrance or dugout. Every player or parent who scans opens the live match without signing in.
          </p>
        </div>

        <div className="px-5 py-4 border-t border-[var(--gc-border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--gc-surface)]">
          <button
            type="button"
            onClick={copyLink}
            className="min-h-[40px] px-3.5 rounded-xl border border-[var(--gc-border)] text-[12.5px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] cursor-pointer"
          >
            Copy QR Link
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={!posterUrl}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-glass-field)] text-[13px] font-semibold text-[var(--gc-text)] disabled:opacity-40 cursor-pointer"
            >
              Print A4
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={!posterUrl}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[13px] font-bold disabled:opacity-40 cursor-pointer"
            >
              {isMobileOrPwa() ? 'Save to Photos' : 'Download PNG'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
