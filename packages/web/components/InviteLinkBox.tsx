'use client';
import { useState } from 'react';
import { quickNote } from './Feedback';

export interface InviteInfo {
  url: string;
  token?: string;
  matchId?: string;
  cameraKey?: string;
  cameraName?: string;
  matchTitle?: string;
  expiresInHours?: number;
  expiresAt?: string;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface Props {
  invite: InviteInfo;
  compact?: boolean;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

export default function InviteLinkBox({ invite, compact, onRegenerate, regenerating }: Props) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    const ok = await copyText(invite.url);
    if (ok) {
      setCopied(true);
      quickNote('Invite link copied');
      setTimeout(() => setCopied(false), 1800);
    }
  }

  const shareMessage = [
    invite.matchTitle ? `${invite.matchTitle} — ${invite.cameraName || 'camera'}` : (invite.cameraName || 'Camera'),
    'aapko Gullycast live camera slot mila hai. Link kholo aur "Start Broadcasting" dabao:',
    invite.url,
    `(link ${invite.expiresInHours ?? 24} ghante ke liye valid hai)`,
  ].join('\n');

  function onShare() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({ title: invite.matchTitle || 'Gullycast invite', text: shareMessage }).catch(() => {});
      return;
    }
    onCopy();
  }

  return (
    <div className={`flex flex-col gap-2 ${compact ? '' : 'bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 rounded-xl p-3'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-widest text-[var(--gc-ochre-ink)] font-bold">
          Invite link
        </span>
        {invite.cameraName && (
          <span className="text-[10px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-full px-2 py-0.5 text-[var(--gc-text-2)] truncate max-w-[180px]">
            {invite.cameraName}
          </span>
        )}
        <span className="text-[10px] text-[var(--gc-text-3)]">{invite.expiresInHours ?? 24}h valid</span>
        {onRegenerate && (
          <button
            type="button"
            onClick={onRegenerate}
            disabled={regenerating}
            className="ml-auto text-[10px] font-bold px-2 py-1 rounded-lg border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] hover:bg-[var(--gc-glass-field)] disabled:opacity-50 transition-colors"
          >
            {regenerating ? 'Bana raha…' : 'Naya link'}
          </button>
        )}
      </div>

      <p className="font-mono text-[10.5px] leading-relaxed text-[var(--gc-text-2)] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-2.5 py-2 break-all select-all max-h-24 overflow-y-auto">
        {invite.url}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onCopy}
          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[var(--gc-bg)] hover:opacity-85 transition-all"
        >
          {copied ? '✓ Copied' : 'Copy link'}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareMessage)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[var(--gc-green)]/30 text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] hover:opacity-85 transition-all"
        >
          WhatsApp
        </a>
        <button
          type="button"
          onClick={onShare}
          className="text-xs font-bold px-3 py-1.5 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:bg-[var(--gc-glass-field)] transition-all"
        >
          Share
        </button>
      </div>
    </div>
  );
}
