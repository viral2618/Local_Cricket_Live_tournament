'use client';

/**
 * Clean, zero-cost client-side cricket SFX engine.
 * No synthetic pink-noise hiss or fake static crowd ambience bed.
 * Provides optional subtle, crisp willow bat-tap and wooden stump cues
 * (OFF by default so commentary voice stays crystal clear).
 */

const SFX_STORAGE_KEY = 'gc:commentary:sfx:v2';
const SFX_CHANGE_EVENT = 'gc-sfx-change';

export function readSfxEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(SFX_STORAGE_KEY);
    if (raw === '1' || raw === 'true') return true;
    return false;
  } catch {
    return false;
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

function createShortTransientBuffer(ctx: AudioContext, durationSec = 0.08): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    // Fast exponential decay keeps the wooden snap crisp with zero hiss tail
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.22));
  }
  return buffer;
}

class StadiumAudioEngine {
  private ctx: AudioContext | null = null;
  private transientBuf: AudioBuffer | null = null;
  private sfxGain: GainNode | null = null;
  private unlocked = false;
  private enabled = false;
  private active = false;
  private hidden = false;
  private visibilityBound = false;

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
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.36;
        this.sfxGain.connect(this.ctx.destination);
        this.transientBuf = createShortTransientBuffer(this.ctx, 0.06);
      } catch {
        return null;
      }
    }

    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      this.hidden = document.hidden;
      document.addEventListener('visibilitychange', () => {
        this.hidden = document.hidden;
      });
    }

    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.unlocked = true;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && this.unlocked && this.ctx?.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setActive(active: boolean): void {
    this.active = active;
  }

  // Kept for API compatibility — no continuous background hiss bed to duck anymore.
  public setSpeaking(_speaking: boolean): void {}

  /**
   * Subtle, clean wooden bat-on-ball click ("sweet spot" willow knock).
   */
  private playBatKnock(offsetSec: number, intensity: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.transientBuf) return;
    const t0 = ctx.currentTime + offsetSec;
    const gainScale = Math.min(1, Math.max(0.15, intensity));

    // Warm hollow willow resonance
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(320, t0);
    body.frequency.exponentialRampToValueAtTime(145, t0 + 0.045);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, t0);
    bodyGain.gain.linearRampToValueAtTime(0.45 * gainScale, t0 + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.055);
    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    body.start(t0);
    body.stop(t0 + 0.062);

    // Crisp dry leather tap
    const tap = ctx.createBufferSource();
    tap.buffer = this.transientBuf;
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.value = 1650;
    tf.Q.value = 2.4;
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.32 * gainScale, t0);
    tg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.036);
    tap.connect(tf);
    tf.connect(tg);
    tg.connect(this.sfxGain);
    tap.start(t0);
    tap.stop(t0 + 0.042);
  }

  /**
   * Clean wooden stump & bail rattle for wickets.
   */
  private playStumpsRattle(offsetSec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const hits = [
      { delay: 0.0, freq: 540, gain: 0.36 },
      { delay: 0.04, freq: 810, gain: 0.28 },
      { delay: 0.088, freq: 1120, gain: 0.20 },
      { delay: 0.145, freq: 680, gain: 0.14 },
    ];
    for (const hit of hits) {
      const t0 = ctx.currentTime + offsetSec + hit.delay;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hit.freq, t0);
      osc.frequency.exponentialRampToValueAtTime(hit.freq * 0.48, t0 + 0.042);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.001, t0);
      og.gain.linearRampToValueAtTime(hit.gain, t0 + 0.002);
      og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.052);
      osc.connect(og);
      og.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    }
  }

  /**
   * Gentle musical chime accent for boundaries (zero white/pink noise hiss).
   */
  private playBoundaryChime(offsetSec: number, isSix: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const notes = isSix ? [523.25, 659.25, 783.99] : [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const t0 = ctx.currentTime + offsetSec + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(isSix ? 0.16 : 0.11, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  public playMoment(momentTag?: string, excitement?: string): void {
    if (!this.enabled || !this.unlocked || !this.active || this.hidden) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const tag = String(momentTag || '').toUpperCase().trim();
    const mood = String(excitement || '').toLowerCase().trim();

    if (tag === 'SIX' || tag === 'CLUTCH' || (tag === 'STREAK' && mood === 'hype')) {
      this.playBatKnock(0, 1.0);
      this.playBoundaryChime(0.06, true);
      return;
    }

    if (tag === 'FOUR') {
      this.playBatKnock(0, 0.85);
      this.playBoundaryChime(0.06, false);
      return;
    }

    if (tag === 'WICKET' || tag === 'HAT-TRICK' || tag === 'TWIST') {
      this.playStumpsRattle(0);
      return;
    }

    if (tag === 'RUN') {
      this.playBatKnock(0, 0.45);
      return;
    }

    if (tag === 'DOT') {
      this.playBatKnock(0, 0.28);
    }
  }

  public dispose(): void {
    this.active = false;
  }
}

let singleton: StadiumAudioEngine | null = null;

export function getStadiumAudio(): StadiumAudioEngine {
  if (!singleton) singleton = new StadiumAudioEngine();
  return singleton;
}
