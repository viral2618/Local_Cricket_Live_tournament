/**
 * PWA-friendly PNG saver:
 * - On installed mobile PWAs / touch devices (iOS & Android), uses the native Web Share API
 *   with a real PNG File so users can tap "Save Image" / "Google Photos" straight to Photos/Gallery.
 * - On desktop browsers (or when file-sharing is unavailable), triggers a reliable Blob Object URL download.
 */
export type SaveImageResult = 'shared' | 'downloaded' | 'cancelled' | 'unsupported';

function isStandaloneOrMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as any)?.standalone === true;
  const ua = window.navigator.userAgent || '';
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(standalone || mobileUa || coarsePointer);
}

async function sourceToBlob(source: string | Blob): Promise<Blob> {
  if (source instanceof Blob) {
    return source.type === 'image/png' ? source : new Blob([source], { type: 'image/png' });
  }
  if (source.startsWith('data:')) {
    const parts = source.split(',');
    const meta = parts[0] || '';
    const base64 = parts[1] || '';
    const mimeMatch = meta.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  const res = await fetch(source);
  if (!res.ok) throw new Error('Could not fetch image data');
  const blob = await res.blob();
  return blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' });
}

export async function savePngImage(
  source: string | Blob,
  filename: string,
  title?: string
): Promise<SaveImageResult> {
  if (typeof window === 'undefined') return 'unsupported';
  const cleanName = filename.endsWith('.png') ? filename : `${filename}.png`;
  const blob = await sourceToBlob(source);
  const file = new File([blob], cleanName, { type: 'image/png', lastModified: Date.now() });

  // Prefer native share sheet on mobile / installed PWAs so users can save directly to Photos / Gallery
  if (isStandaloneOrMobile() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title: title || cleanName.replace(/\.png$/i, ''),
        });
        return 'shared';
      } catch (err: any) {
        if (err?.name === 'AbortError') return 'cancelled';
        // Fall through to Blob download only if share threw a real non-cancel error
      }
    }
  }

  // Fallback for iOS standalone PWA without file share support: direct download is blocked by WebKit
  const isIosStandalone =
    /iPhone|iPad|iPod/i.test(navigator.userAgent || '') &&
    ((window.navigator as any)?.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches);
  if (isIosStandalone) {
    return 'unsupported';
  }

  // Reliable Blob Object URL download for desktop & Android browsers
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = cleanName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }, 15000);
    return 'downloaded';
  } catch {
    try {
      URL.revokeObjectURL(url);
    } catch {}
    return 'unsupported';
  }
}

export function isMobileOrPwa(): boolean {
  return isStandaloneOrMobile();
}
