'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { readSplashTheme, fetchPublicSplashTheme, type SplashTheme } from '@/lib/splashTheme';
import { isLowEndPerf } from '@/lib/perf';

type Phase = 'hidden' | 'play' | 'exit';

const SKIP_PREFIXES = ['/auth/', '/admin'];
const EXIT_START_MS = 3900;
const EXIT_DURATION_MS = 760;
const TOTAL_DURATION_MS = EXIT_START_MS + EXIT_DURATION_MS;

function shouldSkipAutoSplash(pathname: string): boolean {
  if (pathname.endsWith('/score')) return true;
  return SKIP_PREFIXES.some((p) => pathname.startsWith(p));
}

function isMobileOrTabletViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(max-width: 1024px)').matches ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

/**
 * Exact Neue Haas Grotesk / Swiss Bold "G" measured directly from the reference video (512×512).
 * Square 1.00 aspect ratio (w=396, h=392), ~22% vertical stroke weight, slightly lighter
 * horizontal arches for authentic optical balance, flat horizontal upper-right mouth cut,
 * wide open counter, thick crossbar starting past center, and straight flush vertical right stem.
 */
const GROTESK_G_PATH =
  'M 454 252 ' +
  'L 276 252 ' +
  'L 276 324 ' +
  'L 368 324 ' +
  'C 358 358 320 378 260 378 ' +
  'C 188 378 148 330 148 256 ' +
  'C 148 182 188 134 260 134 ' +
  'C 314 134 352 156 364 190 ' +
  'L 446 190 ' +
  'C 428 106 358 60 260 60 ' +
  'C 138 60 58 142 58 256 ' +
  'C 58 370 138 452 256 452 ' +
  'C 332 452 390 426 420 388 ' +
  'L 422 444 ' +
  'L 454 444 ' +
  'Z';

interface LogoTextures {
  sharp: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  ring: HTMLCanvasElement;
}

let cachedTextures: LogoTextures | null = null;
let cachedTexturesLowEnd: boolean | null = null;

function getLogoTextures(size = 512, lowEnd = false): LogoTextures {
  if (cachedTextures && cachedTexturesLowEnd === lowEnd) return cachedTextures;

  // 1. Crisp binary master "G"
  const sharp = document.createElement('canvas');
  sharp.width = size;
  sharp.height = size;
  const sCtx = sharp.getContext('2d');
  if (sCtx) {
    sCtx.fillStyle = '#000000';
    sCtx.fillRect(0, 0, size, size);
    sCtx.fillStyle = '#ffffff';
    if (typeof Path2D !== 'undefined') {
      const p = new Path2D(GROTESK_G_PATH);
      sCtx.save();
      sCtx.scale(size / 512, size / 512);
      sCtx.fill(p);
      sCtx.restore();
    } else {
      sCtx.font = `700 ${Math.round(size * 0.78)}px "Helvetica Neue", Arial, sans-serif`;
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillText('G', size * 0.5, size * 0.52);
    }
  }

  // 2. Smooth multi-radius optical halation / AM halftone density field
  const glow = document.createElement('canvas');
  glow.width = 256;
  glow.height = 256;
  const gCtx = glow.getContext('2d');
  if (gCtx) {
    gCtx.fillStyle = '#000000';
    gCtx.fillRect(0, 0, 256, 256);
    if (lowEnd) {
      // Hardware-fast pyramid blur via downscaled bilinear passes (skips heavy CPU Gaussian filter)
      const mipA = document.createElement('canvas');
      mipA.width = 36;
      mipA.height = 36;
      const mACtx = mipA.getContext('2d');
      if (mACtx) {
        mACtx.imageSmoothingEnabled = true;
        mACtx.imageSmoothingQuality = 'high';
        mACtx.drawImage(sharp, 0, 0, 36, 36);
      }
      const mipB = document.createElement('canvas');
      mipB.width = 72;
      mipB.height = 72;
      const mBCtx = mipB.getContext('2d');
      if (mBCtx) {
        mBCtx.imageSmoothingEnabled = true;
        mBCtx.imageSmoothingQuality = 'high';
        mBCtx.drawImage(sharp, 0, 0, 72, 72);
      }
      gCtx.imageSmoothingEnabled = true;
      gCtx.imageSmoothingQuality = 'high';
      gCtx.globalAlpha = 0.72;
      gCtx.drawImage(mipA, 0, 0, 256, 256);
      gCtx.globalAlpha = 0.65;
      gCtx.drawImage(mipB, 0, 0, 256, 256);
      gCtx.globalAlpha = 1.0;
    } else {
      try {
        gCtx.filter = 'blur(22px)';
        gCtx.globalAlpha = 0.72;
        gCtx.drawImage(sharp, 0, 0, 256, 256);
        gCtx.filter = 'blur(9px)';
        gCtx.globalAlpha = 0.65;
        gCtx.drawImage(sharp, 0, 0, 256, 256);
        gCtx.filter = 'none';
        gCtx.globalAlpha = 1.0;
      } catch {
        gCtx.drawImage(sharp, 0, 0, 256, 256);
      }
    }
  }

  // 3. Concentric optical echo texture for the iconic 5×5 sliced grid frames
  const ring = document.createElement('canvas');
  ring.width = size;
  ring.height = size;
  const rCtx = ring.getContext('2d');
  if (rCtx) {
    rCtx.fillStyle = '#000000';
    rCtx.fillRect(0, 0, size, size);
    const drawScaled = (sc: number, col: string) => {
      rCtx.save();
      rCtx.translate(size * 0.5, size * 0.5);
      rCtx.scale(sc * (size / 512), sc * (size / 512));
      rCtx.translate(-256, -256);
      rCtx.fillStyle = col;
      if (typeof Path2D !== 'undefined') {
        rCtx.fill(new Path2D(GROTESK_G_PATH));
      }
      rCtx.restore();
    };
    drawScaled(1.02, '#ffffff');
    drawScaled(0.84, '#000000');
    drawScaled(0.76, '#ffffff');
    drawScaled(0.56, '#000000');
    drawScaled(0.46, '#ffffff');
    if (typeof Path2D !== 'undefined') {
      rCtx.save();
      rCtx.scale(size / 512, size / 512);
      rCtx.fillStyle = '#ffffff';
      rCtx.fillRect(274, 248, 180, 74);
      rCtx.fillRect(386, 248, 68, 196);
      rCtx.fillStyle = '#000000';
      rCtx.fillRect(334, 232, 16, 212);
      rCtx.restore();
    }
  }

  cachedTextures = { sharp, glow, ring };
  cachedTexturesLowEnd = lowEnd;
  return cachedTextures;
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Physically-grounded optical glass & kinetic typography shader replicating every signature
 * frame of the reference video:
 *   - True AM Halftone micro-dot matrix (00:11 / 00:28) — dot area proportional to glow luminance
 *   - 3D Convex Pillow-Glass lenslet array (00:10 / 00:27) — normal lighting, bevel & specular
 *   - Spherical Fly-Eye Compound Mini-"G" dome (00:07 / 00:13 / 00:18 / 00:24)
 *   - 5×5 / 6×6 Concentric Sliced Optical Grid "G" (00:08 / 00:09 / 00:14 / 00:15 / 00:20 / 00:26)
 *   - Crisp damped settle to compact splash-screen-sized solid hero "G" on pure #000000 / #ffffff
 */
const FRAG_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uTex;
uniform sampler2D uGlow;
uniform sampler2D uRing;
uniform vec2 uResolution;
uniform float uTime;
uniform float uInvert;

uniform float uGrid;       // lenslet cells per axis
uniform float uMacro;      // macro coordinate spread across cells
uniform float uTileZoom;   // UV magnification inside each individual cell
uniform float uGap;        // crisp black seam width ratio inside each cell
uniform float uLensPinch;  // 3D convex pillow-glass barrel refraction & normal lighting
uniform float uSlice;      // 0..1 blend to concentric sliced Swiss ring geometry (00:09 / 00:26)
uniform float uHalftone;   // 0..1 true AM halftone square-dot screen (00:11 / 00:28)
uniform float uCoreMix;    // 0..1 blend to compact razor-sharp solid hero "G"
uniform float uBloom;      // crisp optical corona strength
uniform float uScale;      // dynamic viewport scale (large mid-show, compact logo settle!)
uniform float uDome;       // 0 = G mask, 1 = spherical rounded-square fly-eye dome
uniform float uVelocity;   // kinetic transition energy for subtle optical micro-refraction
uniform float uExit;       // 0..1 silky physical anticipation + optical iris push-through reveal
uniform vec2 uPointer;     // subtle damped pointer/touch parallax shifting studio key light
uniform float uLogoDim;    // clamped reference stage size so emblem stays compact on tablets/desktops
uniform float uLowQuality; // 1.0 strictly on low-end devices (skips heavy blur taps & dither)

float sampleSharp(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture2D(uTex, vec2(uv.x, 1.0 - uv.y)).r;
}

float sampleGlow(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture2D(uGlow, vec2(uv.x, 1.0 - uv.y)).r;
}

float sampleRing(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture2D(uRing, vec2(uv.x, 1.0 - uv.y)).r;
}

void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  float logoDim = max(1.0, uLogoDim);
  vec2 pIris = (vUv - 0.5) * (uResolution / minDim);
  vec2 p = (vUv - 0.5) * (uResolution / logoDim);
  float radLen = length(pIris);
  float safeScale = max(0.14, uScale);

  float lum = 0.0;
  float outAlpha = 1.0;

  if (uExit > 0.001) {
    // Fast optical iris reveal path (skips 10+ grid/lens texture taps for locked 60–120fps)
    float pull = smoothstep(0.0, 0.18, uExit) * (1.0 - smoothstep(0.18, 0.36, uExit));
    float push = clamp((uExit - 0.14) / 0.86, 0.0, 1.0);
    float pushEase = push * push * push * (push * (push * 6.0 - 15.0) + 10.0);
    float exitScale = max(0.18, safeScale * (1.0 - 0.09 * pull + pushEase * 4.8));

    vec2 euv = p / exitScale + 0.5;
    float exitG = sampleSharp(euv);
    float exitGlow = sampleGlow(euv);

    float irisT = clamp((uExit - 0.15) / 0.85, 0.0, 1.0);
    float irisEase = irisT * irisT * (3.0 - 2.0 * irisT);
    float irisRad = mix(-0.04, 1.24, pow(max(irisEase, 0.0001), 1.28));
    float feather = mix(0.055, 0.22, irisEase);
    float irisOpen = 1.0 - smoothstep(irisRad - feather, irisRad + feather * 0.62, radLen);

    float rimWidth = max(0.008, mix(0.016, 0.072, irisEase));
    float echoWidth = max(0.012, rimWidth * 1.4);
    float rimSin = sin(irisT * 3.14159);
    float dRim = (radLen - irisRad) / rimWidth;
    float dEcho = (radLen - (irisRad - 0.14)) / echoWidth;
    float rimBand = exp(-dRim * dRim) * rimSin;
    float innerEcho = exp(-dEcho * dEcho) * rimSin * 0.16;

    float gFade = 1.0 - smoothstep(0.30, 0.92, pushEase);
    lum = clamp(exitG * gFade + exitGlow * 0.24 * sin(pushEase * 3.14159) + rimBand * 0.32 + innerEcho, 0.0, 1.0);

    float curtainFade = 1.0 - smoothstep(0.70, 1.0, uExit);
    outAlpha = clamp((1.0 - irisOpen) * curtainFade + (rimBand * 0.24 + innerEcho * 0.4) * curtainFade, 0.0, 1.0);
    outAlpha = max(outAlpha, exitG * gFade * 0.94 * curtainFade);
  } else {
    vec2 sp = p / safeScale;
    vec2 uv = sp + 0.5;
    float gGlow = sampleGlow(uv);
    float gCore = sampleSharp(uv);
    float heroOut = clamp(gCore + gGlow * 0.22 * uBloom, 0.0, 1.0);

    if (uCoreMix > 0.996) {
      // Compact hero settle hold: 2 texture taps total!
      lum = heroOut;
    } else {
      vec2 absSp = max(abs(sp), vec2(0.0001));
      float squircle = pow(absSp.x * absSp.x * absSp.x * absSp.x + absSp.y * absSp.y * absSp.y * absSp.y + 0.0001, 0.25);
      float domeMask = smoothstep(0.56, 0.34, squircle);

      float N = max(1.0, uGrid);
      vec2 g = sp * N + N * 0.5;
      vec2 cellId = floor(g);
      vec2 cellCenter = (cellId + 0.5) / N - 0.5;
      vec2 local = fract(g) - 0.5;

      float cr = length(cellCenter);
      float sphereMag = 1.0 + uDome * 0.62 * cr * cr;
      vec2 curvedCellCenter = cellCenter * sphereMag;

      float lr2 = dot(local, local);
      vec2 warpedLocal = local * (1.0 - uLensPinch * (1.15 * lr2));
      float horizCurve = 1.0 + uDome * abs(cellCenter.x) * 0.95;
      vec2 lensLocal = vec2(warpedLocal.x * horizCurve, warpedLocal.y);
      vec2 su = 0.5 + curvedCellCenter * uMacro + lensLocal * uTileZoom;

      float dEdge = min(0.5 - abs(local.x), 0.5 - abs(local.y));
      float pxPerCell = (minDim * safeScale) / N;
      float aa = max(0.012, 1.15 / max(2.0, pxPerCell));
      float seamMask = smoothstep(uGap - aa, uGap + aa, dEdge);

      float opticalOut = 0.0;

      if (uSlice < 0.995) {
        vec3 normal = normalize(vec3(local.x * 2.2 * uLensPinch, local.y * 2.2 * uLensPinch, 1.0));
        float sweepX = sin(uTime * 1.65 - 0.6) * 0.45 + uPointer.x * 0.55;
        float sweepY = cos(uTime * 1.25 - 0.3) * 0.38 - uPointer.y * 0.55;
        vec3 lightDir = normalize(vec3(-0.22 + sweepX, 0.28 + sweepY, 0.84));
        vec3 halfVec = normalize(lightDir + vec3(0.0, 0.0, 1.0));
        float diff = clamp(dot(normal, lightDir), 0.0, 1.0);
        float spec = pow(max(dot(normal, halfVec), 0.0001), 22.0) * uLensPinch;
        float fresnel = pow(clamp(1.0 - normal.z, 0.0001, 1.0), 2.4) * uLensPinch;

        vec2 touchShift = uPointer * (0.018 * uDome + 0.012 * uLensPinch);
        vec2 suPar = su + touchShift;
        float tileAvg = sampleSharp(suPar);
        if (uLowQuality < 0.5 && uLensPinch > 0.22 && uVelocity > 0.03) {
          float velShift = uVelocity * 0.012;
          tileAvg = (
            tileAvg * 0.52 +
            sampleSharp(suPar + vec2(velShift, 0.0)) * 0.24 +
            sampleSharp(suPar - vec2(velShift, 0.0)) * 0.24
          );
        }

        float glassLum = mix(
          tileAvg,
          tileAvg * (0.46 + 0.72 * diff) + spec * (0.42 + gGlow * 1.25) + fresnel * gGlow * 0.58,
          clamp(uLensPinch, 0.0, 1.0)
        );
        if (uLensPinch > 0.05) {
          float causticPos = (sp.x * 0.72 - sp.y * 0.68) - sin(uTime * 1.45 - 0.8) * 0.42;
          float causticD = causticPos / 0.14;
          float caustic = exp(-causticD * causticD) * uLensPinch * 0.22;
          float flankGlow = gGlow * smoothstep(0.08, 0.42, abs(sp.x)) * (0.34 * uLensPinch);
          glassLum = clamp(glassLum + flankGlow + caustic * gGlow, 0.0, 1.0);
        }

        float cellGlow = sampleGlow(0.5 + cellCenter);
        float flyEyeAlpha = smoothstep(0.56, 0.26, squircle) * mix(0.28, 1.0, smoothstep(0.58, 0.16, cr));
        float pillowAlpha = clamp(cellGlow * 2.15 + domeMask * 0.16, 0.0, 1.0) * smoothstep(0.58, 0.36, squircle);
        float activeAlpha = mix(pillowAlpha, flyEyeAlpha, clamp(uDome * 1.15 - uLensPinch * 0.55, 0.0, 1.0));
        opticalOut = glassLum * seamMask * activeAlpha;
      }

      if (uSlice > 0.002) {
        float bladeParity = mod(floor(g.x) + floor(g.y), 2.0) * 2.0 - 1.0;
        float bladeMicro = sin(uTime * 1.1) * 0.004 * (1.0 - uVelocity);
        vec2 sliceShift = cellCenter * (0.082 * (1.0 - uVelocity * 0.45)) + vec2(bladeMicro * bladeParity, -bladeMicro * bladeParity);
        float ringTile = sampleRing(uv - sliceShift);
        float ringMask = smoothstep(0.46, 0.36, length(sp));
        float slicedOut = max(ringTile, gCore * 0.25) * ringMask * seamMask;
        opticalOut = mix(opticalOut, slicedOut, uSlice);
      }

      if (uHalftone > 0.002) {
        float hN = max(36.0, uGrid);
        vec2 hg = sp * hN + hN * 0.5;
        vec2 hCellCenter = (floor(hg) + 0.5) / hN;
        vec2 hLocal = fract(hg) - 0.5;
        float hDensity = clamp(sampleGlow(hCellCenter) * 1.28 + sampleSharp(hCellCenter) * 0.55, 0.0, 1.0);
        vec2 hAbs = max(abs(hLocal), vec2(0.0001));
        float hDist = pow(hAbs.x * hAbs.x * hAbs.x + hAbs.y * hAbs.y * hAbs.y + 0.0001, 0.3333);
        float dotRadius = 0.56 * sqrt(max(hDensity, 0.0001));
        float hAA = max(0.03, 1.2 / max(2.0, (minDim * safeScale) / hN));
        float dotMask = 1.0 - smoothstep(dotRadius - hAA, dotRadius + hAA, hDist);
        float hOut = max(dotMask * smoothstep(0.04, 0.25, hDensity), gCore * 0.96);
        hOut = clamp(hOut + gGlow * 0.14 * uBloom, 0.0, 1.0);
        opticalOut = mix(opticalOut, hOut, uHalftone);
      }

      lum = mix(opticalOut, heroOut, uCoreMix);
    }

    float vig = smoothstep(1.15, 0.18, radLen);
    lum *= mix(0.92, 1.0, vig);
  }

  vec3 col = smoothstep(vec3(0.03), vec3(0.94), vec3(lum));
  if (uLowQuality < 0.5) {
    float dither = fract(sin(dot(vUv * uResolution + uTime * 3.1, vec2(12.9898, 78.233))) * 43758.5453);
    col = clamp(col + (dither - 0.5) * 0.011, 0.0, 1.0);
  }

  vec3 color = mix(col, vec3(1.0) - col, uInvert);
  gl_FragColor = vec4(color * outAlpha, outAlpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Smooth cinema-grade ease functions for tactile physical optical inertia
function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutBackSoft(t: number): number {
  const c1 = 1.05;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

type EaseMode = 'quart' | 'expo' | 'spring' | 'hold';

function applyEase(t: number, mode: EaseMode): number {
  const c = clamp01(t);
  if (mode === 'hold') return c;
  if (mode === 'expo') return easeOutExpo(c);
  if (mode === 'spring') return easeOutBackSoft(c);
  return easeInOutQuart(c);
}

interface LensState {
  grid: number;
  macro: number;
  tileZoom: number;
  gap: number;
  lensPinch: number;
  slice: number;
  halftone: number;
  coreMix: number;
  bloom: number;
  scale: number;
  dome: number;
}

/**
 * Exact 5-beat optical choreography matching the uploaded video with real holds & physical easing:
 *   1. Luminous AM Halftone "G" (00:11 / 00:28)
 *   2. Glossy 3D Convex Pillow-Glass Cube Array (00:10 / 00:23 / 00:27)
 *   3. Fly-Eye Compound Mini-"G" Spherical Dome (00:07 / 00:13 / 00:18 / 00:24)
 *   4. Iconic 5×5 / 6×6 Sliced Concentric Optical Grid "G" (00:08 / 00:09 / 00:14 / 00:15 / 00:20 / 00:26)
 *   5. Quick optical refocus & damped spring settle down to COMPACT splash-logo size (scale = 0.30)!
 */
const TIMELINE: { t: number; ease: EaseMode; v: LensState }[] = [
  // 0.00 — Crisp luminous AM halftone dot matrix "G" (compact app-splash scale)
  {
    t: 0.0,
    ease: 'hold',
    v: { grid: 44, macro: 1.0, tileZoom: 0.2, gap: 0.06, lensPinch: 0.15, slice: 0.0, halftone: 1.0, coreMix: 0.0, bloom: 0.85, scale: 0.34, dome: 0.1 },
  },
  {
    t: 0.09,
    ease: 'quart',
    v: { grid: 42, macro: 1.0, tileZoom: 0.22, gap: 0.06, lensPinch: 0.2, slice: 0.0, halftone: 1.0, coreMix: 0.0, bloom: 0.8, scale: 0.35, dome: 0.12 },
  },
  // 0.18 → 0.27 — Glossy 3D convex pillow-glass cube lens array
  {
    t: 0.18,
    ease: 'quart',
    v: { grid: 20, macro: 0.96, tileZoom: 0.3, gap: 0.11, lensPinch: 1.0, slice: 0.0, halftone: 0.0, coreMix: 0.0, bloom: 0.24, scale: 0.38, dome: 0.72 },
  },
  {
    t: 0.27,
    ease: 'hold',
    v: { grid: 18, macro: 0.94, tileZoom: 0.38, gap: 0.1, lensPinch: 0.92, slice: 0.0, halftone: 0.0, coreMix: 0.0, bloom: 0.18, scale: 0.39, dome: 0.82 },
  },
  // 0.36 → 0.45 — Fly-eye compound spherical dome filled with crisp repeated mini-"G"s
  {
    t: 0.36,
    ease: 'expo',
    v: { grid: 11.5, macro: 0.76, tileZoom: 0.92, gap: 0.06, lensPinch: 0.24, slice: 0.0, halftone: 0.0, coreMix: 0.0, bloom: 0.0, scale: 0.4, dome: 1.0 },
  },
  {
    t: 0.45,
    ease: 'quart',
    v: { grid: 8.0, macro: 0.6, tileZoom: 0.88, gap: 0.055, lensPinch: 0.18, slice: 0.12, halftone: 0.0, coreMix: 0.0, bloom: 0.0, scale: 0.38, dome: 0.92 },
  },
  // 0.54 → 0.64 — Iconic 5×5 sliced concentric optical grid "G" with crisp cuts
  {
    t: 0.54,
    ease: 'spring',
    v: { grid: 5.5, macro: 0.42, tileZoom: 0.62, gap: 0.044, lensPinch: 0.08, slice: 1.0, halftone: 0.0, coreMix: 0.0, bloom: 0.0, scale: 0.35, dome: 0.5 },
  },
  {
    t: 0.64,
    ease: 'hold',
    v: { grid: 5.0, macro: 0.4, tileZoom: 0.58, gap: 0.04, lensPinch: 0.06, slice: 1.0, halftone: 0.0, coreMix: 0.0, bloom: 0.0, scale: 0.33, dome: 0.4 },
  },
  // 0.70 — Quick luminous AM halftone refocus pulling inward
  {
    t: 0.7,
    ease: 'quart',
    v: { grid: 40, macro: 0.98, tileZoom: 0.18, gap: 0.07, lensPinch: 0.25, slice: 0.0, halftone: 0.8, coreMix: 0.32, bloom: 0.5, scale: 0.29, dome: 0.1 },
  },
  // 0.77 → 1.00 — Crisp, clean centered app-splash icon "G" (~82px CSS dead-center) held cleanly
  {
    t: 0.77,
    ease: 'spring',
    v: { grid: 1, macro: 1.0, tileZoom: 1.0, gap: 0.0, lensPinch: 0.0, slice: 0.0, halftone: 0.0, coreMix: 1.0, bloom: 0.08, scale: 0.25, dome: 0.0 },
  },
  {
    t: 1.0,
    ease: 'hold',
    v: { grid: 1, macro: 1.0, tileZoom: 1.0, gap: 0.0, lensPinch: 0.0, slice: 0.0, halftone: 0.0, coreMix: 1.0, bloom: 0.0, scale: 0.25, dome: 0.0 },
  },
];

function sampleTimeline(progress: number): { state: LensState; velocity: number } {
  const c = clamp01(progress);
  for (let i = 0; i < TIMELINE.length - 1; i++) {
    const a = TIMELINE[i];
    const b = TIMELINE[i + 1];
    if (c >= a.t && c <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const raw = (c - a.t) / span;
      const k = applyEase(raw, b.ease);
      // Estimate kinetic velocity for subtle physical refraction dispersion during fast sweeps
      const vel = Math.sin(raw * Math.PI) * Math.min(1, Math.abs(b.v.grid - a.v.grid) / 24);
      return {
        velocity: clamp01(vel),
        state: {
          grid: lerp(a.v.grid, b.v.grid, k),
          macro: lerp(a.v.macro, b.v.macro, k),
          tileZoom: lerp(a.v.tileZoom, b.v.tileZoom, k),
          gap: lerp(a.v.gap, b.v.gap, k),
          lensPinch: lerp(a.v.lensPinch, b.v.lensPinch, k),
          slice: clamp01(lerp(a.v.slice, b.v.slice, k)),
          halftone: clamp01(lerp(a.v.halftone, b.v.halftone, k)),
          coreMix: clamp01(lerp(a.v.coreMix, b.v.coreMix, k)),
          bloom: Math.max(0, lerp(a.v.bloom, b.v.bloom, k)),
          scale: Math.max(0.18, lerp(a.v.scale, b.v.scale, k)),
          dome: clamp01(lerp(a.v.dome, b.v.dome, k)),
        },
      };
    }
  }
  return { state: TIMELINE[TIMELINE.length - 1].v, velocity: 0 };
}

/** Crisp 2D Canvas fallback when WebGL isn't available */
function drawFallback2D(
  ctx: CanvasRenderingContext2D,
  sharp: HTMLCanvasElement,
  ring: HTMLCanvasElement,
  w: number,
  h: number,
  logoDim: number,
  progress: number,
  exitProgress: number,
  invert: boolean
) {
  ctx.clearRect(0, 0, w, h);
  const bg = invert ? '#ffffff' : '#000000';
  const e = clamp01(exitProgress);
  const eSmooth = e * e * (3 - 2 * e);
  const pull = e > 0 ? Math.min(1, e / 0.18) * (1 - Math.max(0, Math.min(1, (e - 0.18) / 0.2))) : 0;

  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - eSmooth);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const { state: f } = sampleTimeline(progress);
  const sideScale = f.scale * (1 - 0.09 * pull + eSmooth * 2.8);
  const side = logoDim * sideScale;
  const x0 = (w - side) * 0.5;
  const y0 = (h - side) * 0.5;

  if (invert) ctx.filter = 'invert(1)';
  if (f.slice > 0.5 && e <= 0) {
    ctx.drawImage(ring, x0, y0, side, side);
    const n = 5;
    const step = side / n;
    ctx.fillStyle = '#000000';
    for (let i = 1; i < n; i++) {
      ctx.fillRect(x0 + i * step - side * 0.012, y0, side * 0.024, side);
      ctx.fillRect(x0, y0 + i * step - side * 0.012, side, side * 0.024);
    }
  } else if (f.coreMix < 0.7 && f.grid <= 16 && e <= 0) {
    const n = Math.round(Math.max(5, Math.min(13, f.grid)));
    const step = side / n;
    const pad = step * 0.08;
    for (let ry = 0; ry < n; ry++) {
      for (let rx = 0; rx < n; rx++) {
        const dx = (rx + 0.5) / n - 0.5;
        const dy = (ry + 0.5) / n - 0.5;
        const d = Math.hypot(dx, dy);
        if (d > 0.54) continue;
        ctx.globalAlpha = Math.max(0.2, 1 - d * 1.45);
        ctx.drawImage(sharp, x0 + rx * step + pad, y0 + ry * step + pad, step - pad * 2, step - pad * 2);
      }
    }
  } else {
    ctx.drawImage(sharp, x0, y0, side, side);
  }
  ctx.restore();
}

export default function MobilePwaSplash() {
  const pathname = usePathname() || '/';
  const [phase, setPhase] = useState<Phase>('hidden');
  const [theme, setTheme] = useState<SplashTheme>('dusk');
  const [runId, setRunId] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const mountedOnceRef = useRef(false);
  const phaseRef = useRef<Phase>('hidden');
  const themeRef = useRef<SplashTheme>('dusk');
  const exitStartRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const unmountKillTimerRef = useRef<number | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const cleanSplashQuery = useCallback(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('splash')) {
        url.searchParams.delete('splash');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {}
  }, []);

  const dismiss = useCallback(() => {
    if (phaseRef.current === 'hidden' || phaseRef.current === 'exit') return;
    clearTimers();
    exitStartRef.current = performance.now();
    setPhase('exit');
    const t = window.setTimeout(() => {
      stopLoop();
      setPhase('hidden');
      cleanSplashQuery();
    }, reducedMotionRef.current ? 240 : EXIT_DURATION_MS);
    timersRef.current.push(t);
  }, [clearTimers, stopLoop, cleanSplashQuery]);

  const startSequence = useCallback(
    (nextTheme?: SplashTheme) => {
      clearTimers();
      stopLoop();
      exitStartRef.current = null;
      if (nextTheme) setTheme(nextTheme);
      setRunId((n) => n + 1);

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      reducedMotionRef.current = Boolean(reduced);

      setPhase('play');

      if (reduced) {
        const tExit = window.setTimeout(() => {
          exitStartRef.current = performance.now();
          setPhase('exit');
        }, 900);
        const tHide = window.setTimeout(() => {
          stopLoop();
          setPhase('hidden');
          cleanSplashQuery();
        }, 1150);
        timersRef.current.push(tExit, tHide);
        return;
      }

      const tExit = window.setTimeout(() => {
        exitStartRef.current = performance.now();
        setPhase('exit');
      }, EXIT_START_MS);
      const tHide = window.setTimeout(() => {
        stopLoop();
        setPhase('hidden');
        cleanSplashQuery();
      }, TOTAL_DURATION_MS);
      timersRef.current.push(tExit, tHide);
    },
    [clearTimers, stopLoop, cleanSplashQuery]
  );

  // Auto-play on mobile + tablet PWA opens or when ?splash=1 is passed
  useEffect(() => {
    // Cancel deferred StrictMode unmount cleanup if remounted immediately
    if (unmountKillTimerRef.current !== null) {
      window.clearTimeout(unmountKillTimerRef.current);
      unmountKillTimerRef.current = null;
    }

    if (!mountedOnceRef.current) {
      mountedOnceRef.current = true;

      const initialTheme = readSplashTheme();
      setTheme(initialTheme);

      let forceSplash = false;
      try {
        forceSplash = new URLSearchParams(window.location.search).get('splash') === '1';
      } catch {}

      fetchPublicSplashTheme().then((remote) => {
        if (remote) setTheme(remote);
      });

      const clearBootCurtain = () => {
        try {
          delete document.documentElement.dataset.gcSplashBoot;
        } catch {}
      };

      const lowEnd = isLowEndPerf();
      if (forceSplash || (!lowEnd && !shouldSkipAutoSplash(pathname) && isMobileOrTabletViewport())) {
        startSequence(initialTheme);
        requestAnimationFrame(() => requestAnimationFrame(clearBootCurtain));
      } else {
        clearBootCurtain();
      }
    }

    const onThemeChange = (e: Event) => {
      const val = (e as CustomEvent<SplashTheme>).detail;
      if (val === 'dusk' || val === 'daylight') setTheme(val);
    };
    const onPreview = (e: Event) => {
      const val = (e as CustomEvent<SplashTheme>).detail;
      startSequence(val === 'daylight' || val === 'dusk' ? val : readSplashTheme());
    };

    window.addEventListener('gc-splash-theme-change', onThemeChange);
    window.addEventListener('gc-splash-preview', onPreview);
    return () => {
      window.removeEventListener('gc-splash-theme-change', onThemeChange);
      window.removeEventListener('gc-splash-preview', onPreview);
      // Defer cleanup so React StrictMode's instant dev double-mount never kills live timers
      unmountKillTimerRef.current = window.setTimeout(() => {
        clearTimers();
        stopLoop();
        unmountKillTimerRef.current = null;
      }, 120);
    };
  }, [pathname, startSequence, clearTimers, stopLoop]);

  // Real-time WebGL renderer (Retina DPI on capable devices; adaptive low-end DPR & pacing)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const lowEnd = isLowEndPerf();
    const { sharp, glow, ring } = getLogoTextures(512, lowEnd);
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false, // shader computes analytical AA; saves 25% mobile GPU bandwidth!
      powerPreference: lowEnd ? 'default' : 'high-performance',
    });

    let currentDpr = 1;
    const resize = () => {
      currentDpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : 2);
      const w = Math.max(1, Math.floor(window.innerWidth * currentDpr));
      const h = Math.max(1, Math.floor(window.innerHeight * currentDpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    // Smooth dt-normalized pointer/touch parallax for consistent 60/90/120Hz glass sheen
    let targetPx = 0;
    let targetPy = 0;
    let smoothPx = 0;
    let smoothPy = 0;
    const onPointerMove = (e: PointerEvent) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      targetPx = Math.max(-1, Math.min(1, (e.clientX / vw) * 2 - 1));
      targetPy = Math.max(-1, Math.min(1, (e.clientY / vh) * 2 - 1));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const startAt = performance.now();
    let lastNow = startAt;
    let lastLowEndPaintAt = 0;

    if (!gl) {
      const ctx2d = canvas.getContext('2d');
      const tick2d = (now: number) => {
        if (document.hidden) {
          if (!reducedMotionRef.current) rafRef.current = requestAnimationFrame(tick2d);
          return;
        }
        if (ctx2d) {
          const progress = reducedMotionRef.current ? 1.0 : Math.min(1, (now - startAt) / EXIT_START_MS);
          const exitProg =
            exitStartRef.current !== null && !reducedMotionRef.current
              ? clamp01((now - exitStartRef.current) / EXIT_DURATION_MS)
              : 0;
          const logoDim = Math.min(canvas.width, canvas.height, Math.round(320 * currentDpr));
          drawFallback2D(
            ctx2d,
            sharp,
            ring,
            canvas.width,
            canvas.height,
            logoDim,
            progress,
            exitProg,
            themeRef.current === 'daylight'
          );
        }
        if (!reducedMotionRef.current) {
          rafRef.current = requestAnimationFrame(tick2d);
        }
      };
      rafRef.current = requestAnimationFrame(tick2d);
      return () => {
        stopLoop();
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointermove', onPointerMove);
      };
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = vs && fs ? gl.createProgram() : null;
    if (prog && vs && fs) {
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
    }
    if (!vs || !fs || !prog || !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      // Never leave a blank black screen if a GPU driver fails WebGL shader compilation
      dismiss();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uploadTex = (unit: number, src: HTMLCanvasElement) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return t;
    };

    const tex0 = uploadTex(0, sharp);
    const tex1 = uploadTex(1, glow);
    const tex2 = uploadTex(2, ring);

    const uTex = gl.getUniformLocation(prog, 'uTex');
    const uGlow = gl.getUniformLocation(prog, 'uGlow');
    const uRing = gl.getUniformLocation(prog, 'uRing');
    const uRes = gl.getUniformLocation(prog, 'uResolution');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uInvert = gl.getUniformLocation(prog, 'uInvert');
    const uGrid = gl.getUniformLocation(prog, 'uGrid');
    const uMacro = gl.getUniformLocation(prog, 'uMacro');
    const uTileZoom = gl.getUniformLocation(prog, 'uTileZoom');
    const uGap = gl.getUniformLocation(prog, 'uGap');
    const uLensPinch = gl.getUniformLocation(prog, 'uLensPinch');
    const uSlice = gl.getUniformLocation(prog, 'uSlice');
    const uHalftone = gl.getUniformLocation(prog, 'uHalftone');
    const uCoreMix = gl.getUniformLocation(prog, 'uCoreMix');
    const uBloom = gl.getUniformLocation(prog, 'uBloom');
    const uScale = gl.getUniformLocation(prog, 'uScale');
    const uDome = gl.getUniformLocation(prog, 'uDome');
    const uVelocity = gl.getUniformLocation(prog, 'uVelocity');
    const uExit = gl.getUniformLocation(prog, 'uExit');
    const uPointer = gl.getUniformLocation(prog, 'uPointer');
    const uLogoDim = gl.getUniformLocation(prog, 'uLogoDim');
    const uLowQuality = gl.getUniformLocation(prog, 'uLowQuality');

    gl.uniform1i(uTex, 0);
    gl.uniform1i(uGlow, 1);
    gl.uniform1i(uRing, 2);
    gl.uniform1f(uLowQuality, lowEnd ? 1.0 : 0.0);

    const render = (now: number) => {
      if (document.hidden) {
        lastNow = now;
        if (!reducedMotionRef.current) {
          rafRef.current = requestAnimationFrame(render);
        }
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;
      const elapsed = now - startAt;
      const progress = reducedMotionRef.current ? 1.0 : Math.min(1, elapsed / EXIT_START_MS);
      const { state: f, velocity } = sampleTimeline(progress);
      const exitProg =
        exitStartRef.current !== null && !reducedMotionRef.current
          ? clamp01((now - exitStartRef.current) / EXIT_DURATION_MS)
          : 0;

      // On low-end devices during static final logo hold, pace GPU draws to ~30fps
      if (lowEnd && f.coreMix > 0.996 && exitProg <= 0.001 && now - lastLowEndPaintAt < 33) {
        if (!reducedMotionRef.current) {
          rafRef.current = requestAnimationFrame(render);
        }
        return;
      }
      lastLowEndPaintAt = now;

      // Frame-rate independent exponential smoothing across 60/90/120Hz displays
      const alpha = 1 - Math.exp(-dt * 7.5);
      smoothPx += (targetPx - smoothPx) * alpha;
      smoothPy += (targetPy - smoothPy) * alpha;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed * 0.001);
      gl.uniform1f(uInvert, themeRef.current === 'daylight' ? 1.0 : 0.0);
      gl.uniform1f(uGrid, f.grid);
      gl.uniform1f(uMacro, f.macro);
      gl.uniform1f(uTileZoom, f.tileZoom);
      gl.uniform1f(uGap, f.gap);
      gl.uniform1f(uLensPinch, f.lensPinch);
      gl.uniform1f(uSlice, f.slice);
      gl.uniform1f(uHalftone, f.halftone);
      gl.uniform1f(uCoreMix, f.coreMix);
      gl.uniform1f(uBloom, f.bloom);
      gl.uniform1f(uScale, f.scale);
      gl.uniform1f(uDome, f.dome);
      gl.uniform1f(uVelocity, velocity);
      gl.uniform1f(uExit, exitProg);
      gl.uniform2f(uPointer, smoothPx, smoothPy);
      gl.uniform1f(uLogoDim, Math.min(canvas.width, canvas.height, Math.round(320 * currentDpr)));

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!reducedMotionRef.current) {
        rafRef.current = requestAnimationFrame(render);
      }
    };

    rafRef.current = requestAnimationFrame(render);

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      gl.deleteTexture(tex0);
      gl.deleteTexture(tex1);
      gl.deleteTexture(tex2);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [runId, stopLoop, dismiss]);

  // Lock page scroll & allow instant keyboard skip while splash plays
  useEffect(() => {
    if (phase === 'hidden') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase, dismiss]);

  if (phase === 'hidden') return null;

  return (
    <div
      key={runId}
      className={`gc-sp ${phase === 'exit' ? 'is-exit' : ''}`}
      data-splash-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label="Gullycast launch screen"
    >
      <canvas ref={canvasRef} className="gc-sp-canvas" aria-hidden="true" />
      {phase === 'play' && (
        <div className="gc-sp-from" aria-label="from Viral">
          <span className="gc-sp-from-label">from</span>
          <span className="gc-sp-from-brand">
            <svg
              className="gc-sp-from-mark"
              width="20"
              height="19"
              viewBox="0 0 106 100"
              fill="none"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M51.5 0.5 C65.0 0.5 71.5 8.5 75.5 20.5 C80.0 34.0 88.5 48.0 98.5 63.0 C105.0 73.0 106.0 81.5 104.2 89.0 C102.0 97.2 94.8 100.0 84.0 100.0 C74.0 100.0 65.5 91.5 52.5 91.5 C39.5 91.5 30.5 100.0 18.5 100.0 C7.5 100.0 1.0 95.0 0.2 85.0 C-0.4 76.5 4.0 68.5 12.0 56.5 C21.5 42.5 28.0 29.5 32.5 16.5 C36.8 5.2 42.5 0.5 51.5 0.5 Z M54.5 23.5 C48.0 23.5 45.0 30.0 45.5 40.5 C46.2 55.5 56.5 74.0 68.5 79.8 C76.2 83.2 83.2 77.0 83.2 65.0 C83.2 47.5 67.8 23.5 54.5 23.5 Z"
                fill={theme === 'daylight' ? '#0f172a' : '#ffffff'}
              />
            </svg>
            <span className="gc-sp-from-name">Viral</span>
          </span>
        </div>
      )}
    </div>
  );
}
