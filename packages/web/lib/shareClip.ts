'use client';

export interface ShareHighlightInput {
  label: string;
  matchTitle?: string;
  batter?: string;
  type?: string;
  ytVideoId?: string;
  startSec?: number;
  endSec?: number;
}

const EVENT_WORD: Record<string, string> = {
  '6': 'SIX! Chakka',
  '4': 'FOUR! Chauka',
  'W': 'WICKET!',
  'NB': 'NO BALL',
  'WD': 'WIDE',
};

export function buildHighlightShareText(input: ShareHighlightInput): { text: string; url: string } {
  const safeVideoId = input.ytVideoId && /^[a-zA-Z0-9_-]{6,20}$/.test(input.ytVideoId)
    ? input.ytVideoId
    : '';
  const start = Math.max(0, Math.floor(Number(input.startSec) || 0));
  const url = safeVideoId
    ? `https://www.youtube.com/watch?v=${safeVideoId}&t=${start}s`
    : (typeof window !== 'undefined' ? window.location.href : 'https://gullycast.app');

  const headline = EVENT_WORD[input.type || ''] || 'Highlight';
  const parts = [
    `${headline}: ${input.label}`,
    input.matchTitle && input.matchTitle !== input.label ? `Match: ${input.matchTitle}` : '',
    input.batter ? `Player: ${input.batter}` : '',
    `Watch moment: ${url}`,
    'via GullyCast',
  ].filter(Boolean);

  return { text: parts.join('\n'), url };
}

/**
 * 1-click native OS share (WhatsApp, Instagram, Telegram, etc. on phones/PWAs)
 * with graceful fallback to opening WhatsApp Web or copying the ready caption.
 */
export async function shareHighlightNative(
  input: ShareHighlightInput,
  videoFile?: File,
): Promise<'shared' | 'copied' | 'cancelled'> {
  const { text, url } = buildHighlightShareText(input);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (videoFile && typeof navigator.canShare === 'function' && navigator.canShare({ files: [videoFile] })) {
        await navigator.share({ title: input.label, text, files: [videoFile] });
        return 'shared';
      }
      await navigator.share({ title: input.label, text, url });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'cancelled';
  }
}

export function openWhatsAppShare(input: ShareHighlightInput): void {
  const { text } = buildHighlightShareText(input);
  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  if (typeof window !== 'undefined') {
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
