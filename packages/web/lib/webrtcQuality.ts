/**
 * WebRTC viewer-chosen quality — mesh me bhi per-viewer quality jata hai:
 * viewer 'quality' signal bhejta hai (webrtc:signal kind 'quality'), publisher
 * us VIEWER ke dedicated video sender pe setParameters lagata hai (mesh me
 * har viewer ka apna sender hota hai — SFU ke bina bhi kaam karta hai).
 */
export type WebrtcQuality = 'auto' | '720p' | '480p' | '240p';

export const WEBRTC_QUALITIES: WebrtcQuality[] = ['auto', '720p', '480p', '240p'];

export const WEBRTC_QUALITY_LABELS: Record<WebrtcQuality, string> = {
  auto: 'Auto',
  '720p': '720p',
  '480p': '480p',
  '240p': '240p',
};

export const WEBRTC_STORAGE_KEY = 'gc-webrtc-quality';

export function isWebrtcQuality(v: unknown): v is WebrtcQuality {
  return typeof v === 'string' && (WEBRTC_QUALITIES as string[]).includes(v);
}

/* publisher side — kisi bhi video sender pe lagta hai (viewer- or startup-time) */
export async function applyQualityToSender(sender: RTCRtpSender, q: WebrtcQuality): Promise<void> {
  const params = sender.getParameters();
  if (!Array.isArray(params.encodings) || params.encodings.length === 0) {
    params.encodings = [{}];
  }
  // degradationPreference typecheck-time lib.dom me nahi — runtime Chrome
  // support karta hai, cast se AIP-safe
  const enc = params.encodings[0] as RTCRtpEncodingParameters & Record<string, unknown>;
  if (q === 'auto') {
    // network khud decide kare — bandwidth estimation driven
    delete enc.maxBitrate;
    enc.scaleResolutionDownBy = 1;
  } else {
    const preset = { '720p': { maxBitrate: 2_000_000, scale: 1 }, '480p': { maxBitrate: 750_000, scale: 2 }, '240p': { maxBitrate: 250_000, scale: 4 } }[q];
    enc.maxBitrate = preset.maxBitrate;
    enc.scaleResolutionDownBy = preset.scale;
  }
  enc.degradationPreference = 'balanced';
  await sender.setParameters(params);
}
