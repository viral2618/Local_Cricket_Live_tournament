'use client';

/**
 * Zero-cost client-side WebAudio stadium ambience & cricket SFX engine.
 * Synthesizes realistic layered open-ground murmur (5-8% bed) + acoustic
 * bat-crack, timber stump clatter, and dynamic crowd roar swells with zero
 * external audio downloads or API calls.
 */

const SFX_STORAGE_KEY = 'gc:commentary:sfx:v1';
const SFX_CHANGE_EVENT = 'gc-sfx-change';

const AMBIENCE_IDLE_GAIN = 0.058;     // ~5.8% live stadium bed
const AMBIENCE_DUCK_GAIN = 0.036;     // subtle ducking during commentator voice
const AMBIENCE_EXCITED_GAIN = 0.14;   // soft swell under big moments

export function readSfxEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SFX_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveSfxEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, enabled ? '1' : '0');
    window.dispatchEvent(new CustomEvent(SFX_CHANGE_EVENT, { detail: enabled }));
  } catch {}
}

export function subscribeSfxEnabled(cb: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<boolean>).detail;
    cb(typeof detail === 'boolean' ? detail : readSfxEnabled());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === SFX_STORAGE_KEY) cb(readSfxEnabled());
  };
  window.addEventListener(SFX_CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(SFX_CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Generates a seamless pink-ish noise buffer (crossfaded tail->head) so
 * continuous stadium murmur loops infinitely without clicks or hiss fatigue.
 */
function createSeamlessPinkNoiseBuffer(ctx: AudioContext, durationSec = 4.5): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const fadeSamples = Math.floor(sampleRate * 0.45);
  const raw = new Float32Array(length + fadeSamples);

  // Paul Kellet's pink noise filter for warm natural acoustic energy
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
    b6 = white * 0.115926;
  }

  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    if (i < fadeSamples) {
      const t = i / fadeSamples;
      // Equal-power crossfade keeps loop seam completely invisible
      out[i] = raw[i] * Math.sin(t * Math.PI * 0.5) + raw[length + i] * Math.cos(t * Math.PI * 0.5);
    } else {
      out[i] = raw[i];
    }
  }
  return buffer;
}

function createWhiteNoiseBuffer(ctx: AudioContext, durationSec = 2.8): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

class StadiumAudioEngine {
  private ctx: AudioContext | null = null;
  private noisePink: AudioBuffer | null = null;
  private noiseWhite: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceStarted = false;
  private sfxGain: GainNode | null = null;
  private unlocked = false;
  private enabled = true;
  private active = false;
  private speaking = false;
  private swellUntil = 0;
  private swellTimer: ReturnType<typeof setTimeout> | null = null;
  private visibilityBound = false;
  private hidden = false;

  constructor() {
    this.enabled = readSfxEnabled();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1;
        this.masterGain.connect(this.ctx.destination);

        this.ambienceGain = this.ctx.createGain();
        this.ambienceGain.gain.value = 0;
        this.ambienceGain.connect(this.masterGain);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.85;
        this.sfxGain.connect(this.masterGain);

        this.noisePink = createSeamlessPinkNoiseBuffer(this.ctx, 4.5);
        this.noiseWhite = createWhiteNoiseBuffer(this.ctx, 3.0);
      } catch {
        return null;
      }
    }

    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      this.hidden = document.hidden;
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.hidden;
        this.updateAmbienceLevel();
      });
    }

    return this.ctx;
  }

  private startAmbienceBed(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceGain || !this.noisePink || this.ambienceStarted) return;
    this.ambienceStarted = true;

    // Layer 1: Warm distant crowd body hum (~290Hz)
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = this.noisePink;
    lowSrc.loop = true;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'bandpass';
    lowFilter.frequency.value = 290;
    lowFilter.Q.value = 0.65;
    const lowLevel = ctx.createGain();
    lowLevel.gain.value = 0.82;

    // Gentle organic crowd breathing wave
    const lowLfo = ctx.createOscillator();
    lowLfo.type = 'sine';
    lowLfo.frequency.value = 0.09;
    const lowLfoGain = ctx.createGain();
    lowLfoGain.gain.value = 0.14;
    lowLfo.connect(lowLfoGain);
    lowLfoGain.connect(lowLevel.gain);

    lowSrc.connect(lowFilter);
    lowFilter.connect(lowLevel);
    lowLevel.connect(this.ambienceGain);
    lowSrc.start();
    lowLfo.start();

    // Layer 2: Soft open-ground chatter shimmer (~920Hz)
    const midSrc = ctx.createBufferSource();
    midSrc.buffer = this.noisePink;
    midSrc.loop = true;
    midSrc.playbackRate.value = 1.07; // offset phase so layers never comb-filter
    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'bandpass';
    midFilter.frequency.value = 920;
    midFilter.Q.value = 1.15;
    const midLevel = ctx.createGain();
    midLevel.gain.value = 0.42;

    const midLfo = ctx.createOscillator();
    midLfo.type = 'sine';
    midLfo.frequency.value = 0.14;
    const midLfoGain = ctx.createGain();
    midLfoGain.gain.value = 0.11;
    midLfo.connect(midLfoGain);
    midLfoGain.connect(midLevel.gain);

    midSrc.connect(midFilter);
    midFilter.connect(midLevel);
    midLevel.connect(this.ambienceGain);
    midSrc.start();
    midLfo.start();
  }

  private targetAmbienceGain(): number {
    if (!this.unlocked || !this.enabled || !this.active || this.hidden) return 0;
    if (Date.now() < this.swellUntil) {
      return this.speaking ? AMBIENCE_EXCITED_GAIN * 0.72 : AMBIENCE_EXCITED_GAIN;
    }
    return this.speaking ? AMBIENCE_DUCK_GAIN : AMBIENCE_IDLE_GAIN;
  }

  private updateAmbienceLevel(timeConstant = 0.45): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const target = this.targetAmbienceGain();
    try {
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(target, now, timeConstant);
    } catch {}
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.unlocked = true;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    this.startAmbienceBed();
    this.updateAmbienceLevel(0.35);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && this.unlocked && this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.updateAmbienceLevel(0.25);
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.updateAmbienceLevel(0.4);
  }

  public setSpeaking(speaking: boolean): void {
    this.speaking = speaking;
    this.updateAmbienceLevel(speaking ? 0.18 : 0.45);
  }

  private scheduleSwell(durationMs: number): void {
    this.swellUntil = Math.max(this.swellUntil, Date.now() + durationMs);
    this.updateAmbienceLevel(0.16);
    if (this.swellTimer) clearTimeout(this.swellTimer);
    this.swellTimer = setTimeout(() => {
      this.swellTimer = null;
      this.updateAmbienceLevel(0.75);
    }, durationMs + 40);
  }

  /**
   * Acoustic cricket bat hitting leather ball ("sweet-spot crack").
   */
  private playBatCrack(offsetSec: number, intensity: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseWhite) return;
    const t0 = ctx.currentTime + offsetSec;

    // 1. Crisp wooden impact snap (filtered micro noise transient)
    const snap = ctx.createBufferSource();
    snap.buffer = this.noiseWhite;
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(2150, t0);
    snapFilter.frequency.exponentialRampToValueAtTime(1050, t0 + 0.032);
    snapFilter.Q.value = 1.9;
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.001, t0);
    snapGain.gain.linearRampToValueAtTime(0.55 * intensity, t0 + 0.0025);
    snapGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.038);
    snap.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(this.sfxGain);
    snap.start(t0);
    snap.stop(t0 + 0.045);

    // 2. Hollow willow body resonance thump
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(340, t0);
    body.frequency.exponentialRampToValueAtTime(125, t0 + 0.048);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, t0);
    bodyGain.gain.linearRampToValueAtTime(0.46 * intensity, t0 + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.058);
    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    body.start(t0);
    body.stop(t0 + 0.065);

    // 3. Dry leather-on-wood overtone ping
    const ping = ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(710, t0);
    ping.frequency.exponentialRampToValueAtTime(520, t0 + 0.025);
    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.001, t0);
    pingGain.gain.linearRampToValueAtTime(0.2 * intensity, t0 + 0.0015);
    pingGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.032);
    ping.connect(pingGain);
    pingGain.connect(this.sfxGain);
    ping.start(t0);
    ping.stop(t0 + 0.038);
  }

  /**
   * Staggered wooden stump & bail rattle on wickets.
   */
  private playStumpsRattle(offsetSec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseWhite) return;
    const hits = [
      { delay: 0.0, freq: 560, gain: 0.42 },
      { delay: 0.038, freq: 890, gain: 0.34 },
      { delay: 0.082, freq: 1280, gain: 0.25 },
      { delay: 0.135, freq: 720, gain: 0.18 },
    ];
    for (const hit of hits) {
      const t0 = ctx.currentTime + offsetSec + hit.delay;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hit.freq, t0);
      osc.frequency.exponentialRampToValueAtTime(hit.freq * 0.46, t0 + 0.042);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.001, t0);
      og.gain.linearRampToValueAtTime(hit.gain, t0 + 0.002);
      og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.052);
      osc.connect(og);
      og.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.06);

      const n = ctx.createBufferSource();
      n.buffer = this.noiseWhite;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = hit.freq * 2.1;
      nf.Q.value = 3.1;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t0);
      ng.gain.linearRampToValueAtTime(hit.gain * 0.72, t0 + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.035);
      n.connect(nf);
      nf.connect(ng);
      ng.connect(this.sfxGain);
      n.start(t0);
      n.stop(t0 + 0.04);
    }
  }

  /**
   * Layered stadium roar / cheer wave (chest rumble + vocal cheer + clap shimmer).
   */
  private playCrowdRoar(offsetSec: number, level: number, sustainSec: number, decaySec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noisePink) return;
    const t0 = ctx.currentTime + offsetSec;
    const peak = Math.min(0.45, Math.max(0.05, level));
    const riseEnd = t0 + 0.24;
    const sustainEnd = riseEnd + sustainSec;
    const end = sustainEnd + decaySec;

    // Formant 1: Deep stadium roar body
    const low = ctx.createBufferSource();
    low.buffer = this.noisePink;
    low.loop = true;
    const lf = ctx.createBiquadFilter();
    lf.type = 'bandpass';
    lf.frequency.setValueAtTime(340, t0);
    lf.frequency.linearRampToValueAtTime(430, riseEnd);
    lf.frequency.linearRampToValueAtTime(310, end);
    lf.Q.value = 0.72;
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.001, t0);
    lg.gain.exponentialRampToValueAtTime(peak * 0.85, riseEnd);
    lg.gain.setValueAtTime(peak * 0.76, sustainEnd);
    lg.gain.exponentialRampToValueAtTime(0.001, end);
    low.connect(lf);
    lf.connect(lg);
    lg.connect(this.sfxGain);
    low.start(t0);
    low.stop(end + 0.05);

    // Formant 2: Vocal crowd cheer swell ("YEAHH / OHHH")
    const mid = ctx.createBufferSource();
    mid.buffer = this.noisePink;
    mid.loop = true;
    mid.playbackRate.value = 1.12;
    const mf = ctx.createBiquadFilter();
    mf.type = 'bandpass';
    mf.frequency.setValueAtTime(760, t0);
    mf.frequency.exponentialRampToValueAtTime(1180, riseEnd + 0.12);
    mf.frequency.exponentialRampToValueAtTime(780, end);
    mf.Q.value = 1.25;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.001, t0);
    mg.gain.exponentialRampToValueAtTime(peak * 0.62, riseEnd + 0.08);
    mg.gain.setValueAtTime(peak * 0.54, sustainEnd);
    mg.gain.exponentialRampToValueAtTime(0.001, end);
    mid.connect(mf);
    mf.connect(mg);
    mg.connect(this.sfxGain);
    mid.start(t0);
    mid.stop(end + 0.05);

    // Formant 3: Airy clapping & cheering shimmer
    if (this.noiseWhite) {
      const high = ctx.createBufferSource();
      high.buffer = this.noiseWhite;
      high.loop = true;
      const hf = ctx.createBiquadFilter();
      hf.type = 'bandpass';
      hf.frequency.value = 2650;
      hf.Q.value = 1.4;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.001, t0);
      hg.gain.exponentialRampToValueAtTime(peak * 0.14, riseEnd + 0.15);
      hg.gain.exponentialRampToValueAtTime(0.001, end);
      high.connect(hf);
      hf.connect(hg);
      hg.connect(this.sfxGain);
      high.start(t0);
      high.stop(end + 0.05);
    }
  }

  public playMoment(momentTag?: string, excitement?: string): void {
    if (!this.enabled || !this.unlocked || this.hidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const tag = String(momentTag || '').toUpperCase().trim();
    const mood = String(excitement || '').toLowerCase().trim();

    if (tag === 'SIX' || tag === 'CLUTCH' || (tag === 'STREAK' && mood === 'hype')) {
      this.playBatCrack(0, 1.0);
      this.playCrowdRoar(0.11, 0.34, 1.25, 2.3);
      this.scheduleSwell(3800);
      return;
    }

    if (tag === 'FOUR') {
      this.playBatCrack(0, 0.86);
      this.playCrowdRoar(0.1, 0.24, 0.72, 1.7);
      this.scheduleSwell(2600);
      return;
    }

    if (tag === 'WICKET' || tag === 'HAT-TRICK' || tag === 'TWIST') {
      this.playStumpsRattle(0);
      this.playCrowdRoar(0.14, 0.35, 1.4, 2.4);
      this.scheduleSwell(4000);
      return;
    }

    if (tag === 'FREE HIT') {
      this.playCrowdRoar(0.05, 0.16, 0.5, 1.2);
      this.scheduleSwell(1900);
      return;
    }

    if (tag === 'PRESSURE') {
      this.playCrowdRoar(0.04, 0.1, 0.45, 0.9);
      this.scheduleSwell(1500);
      return;
    }

    if (tag === 'RUN') {
      this.playBatCrack(0, 0.42);
      this.playCrowdRoar(0.08, 0.08, 0.25, 0.7);
      return;
    }

    if (tag === 'DOT') {
      this.playBatCrack(0, 0.26);
    }
  }

  public dispose(): void {
    if (this.swellTimer) {
      clearTimeout(this.swellTimer);
      this.swellTimer = null;
    }
    this.swellUntil = 0;
    this.speaking = false;
    this.active = false;
    this.updateAmbienceLevel(0.15);
  }
}

let singleton: StadiumAudioEngine | null = null;

export function getStadiumAudio(): StadiumAudioEngine {
  if (!singleton) singleton = new StadiumAudioEngine();
  return singleton;
}
