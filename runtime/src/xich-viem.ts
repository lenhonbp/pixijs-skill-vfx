// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Xích Viêm Đoạt Mệnh (xich-viem-doat-menh) — Hỏa / Viêm diệt sát runtime engine.
// Hybrid architecture: procedural SoA math, triangle-strip plasma ribbon mesh, anti-formulaic directional telegraph
// (pinning barbs, overhead blade vibration, ember/charcoal implosion, optional directional ground burn — NO magic
// circles), 150 ms heavy hit-stop with trajectory camera shake, V23 5-slot 0x1F bitmask layering, A15 WebKit 19.44 ms
// audio sync via sfx-pool.ts, and graceful nonfatal fallback when baked impact art is omitted.
// Zero-GC hot path: all typed buffers, display objects, and event payloads are preallocated at construction.
import * as PIXI from 'pixi.js';
import type { Container, Texture } from 'pixi.js';
import { frameTexture, setBlend, v8 } from './compat.js';
import { INK_A15_SUBMIT_AFTER_OUTPUT_MS, triggerAudioTimestampMs } from './sfx-pool.js';
import {
  V23_LAYER_MASK_ALL,
  V23_LAYER_SLOTS,
  V23_LAYER_SLOT_BIT,
  V23_LAYER_SLOT_RANK,
  normalizeV23LayerMask,
  type V23LayerSlot,
} from './v23-layers.js';

const TAU = Math.PI * 2;

/** Four canonical timeline beats from staging/xich-viem-doat-menh/xich-viem-doat-menh.skill.v2.json. */
export const XV_BEATS = [
  'tu-viem-nap-dao',
  'xich-viem-doat-tram',
  'dung-nham-liet-dia',
  'tan-hoa-chay-xem',
] as const;
export type XichViemBeat = typeof XV_BEATS[number];

/** Isometric 35.264° pitch ground compression (1 / sqrt(3) ≈ 0.57735). */
export const XV_GROUND_Y = 0.57735;
/** Heavy impact freeze duration (ms), reconciled with SSOT spec hitStop.durationMs. */
export const XV_HIT_STOP_MS = 150;
/** Default audio sync anchor (ms) from staging/xich-viem-doat-menh/thermobaric-slash.json. */
export const XV_AUDIO_SYNC_ANCHOR_MS = 460;
/** Default mastered audio cue filename from SSOT spec. */
export const XV_AUDIO_CUE_ID = 'thermobaric-slash-e2d1817d7c9a.wav';

/** Anti-plastic high-contrast palette (peak luma > 100 core -> sharp burnt intermediate -> dark carbon rim). */
export const XV_PALETTE = {
  core: 0xfffce8,
  main: 0xff5a1f,
  dark: 0x1b0d0a,
  scorch: 0x140c0a,
  accent: 0xffd447,
} as const;

/** Optional atlas cell keys matching staging/xich-viem-doat-menh/xich-viem-main-atlas.atlas.json. */
export const XV_CELLS = {
  lavaFissure: 'lava-fissure',
  lavaFissureGlow: 'lava-fissure-glow',
  scorchTrail: 'scorch-trail',
  superheatedBlade: 'superheated-blade',
  pinBarb: 'pin-barb',
  plasmaRibbon: 'plasma-ribbon',
  dashStreak: 'dash-streak',
  rockSlab: 'rock-slab',
  thermobaricBurst: 'thermobaric-burst',
  flare: 'flare',
  spark: 'spark',
  charcoalFlake: 'charcoal-flake',
} as const;

export const XV_IMPLOSION_FLOATS = 7 as const; // x, y, rotation, scaleX, scaleY, alpha, kind (0=ember, 1=charcoal)
export const XV_PIN_BARB_FLOATS = 6 as const;  // x, y, rotation, scaleX, scaleY, alpha
export const XV_STREAK_FLOATS = 6 as const;    // x0, y0, x1, y1, width, alpha
export const XV_SLAB_FLOATS = 7 as const;      // x, y, rotation, scaleX, scaleY, alpha, depthLayer (0=rear, 1=front)

export interface XichViemTimelinePhase {
  name: string;
  startMs: number;
  durationMs: number;
  holdMs?: number;
}

/** Subset of SkillSpecV2 consumed by XichViemDoatMenh (compatible with xich-viem-doat-menh.skill.v2.json). */
export interface XichViemSpec {
  id?: string;
  projection?: { yCompression?: number };
  timeline?: readonly XichViemTimelinePhase[];
  hitStop?: { durationMs?: number };
  choreography?: {
    kind?: string;
    telegraph?: {
      implosionCount?: number;
      implosionRadiusPx?: number;
      scorchLengthScale?: number;
      bladeVibrationHz?: number;
      pinBarbCount?: number;
      overheadRaisePx?: number;
      heatDistortionRadiusPx?: number;
    };
    dashSlash?: {
      ribbonSegments?: number;
      ribbonWidthPx?: number;
      arcCurvePx?: number;
      overshootPx?: number;
      streakCount?: number;
      verticalOverhead?: boolean;
    };
    fissure?: {
      slabCount?: number;
      fissureLengthPx?: number;
      fissureScale?: number;
      eruptionHeightPx?: number;
    };
  };
  cameraProfile?: {
    hit_stop_ms?: number;
    shake_vector?: {
      pattern?: 'vertical' | 'trajectory' | 'multi-directional';
      x?: number;
      y?: number;
      intensityPx?: number;
      durationMs?: number;
      frequencyHz?: number;
      decay?: 'linear' | 'quadratic' | 'exponential';
    };
  };
  lifecycle?: {
    impact?: {
      impactMs?: number;
      hitStopMs?: number;
      audio?: {
        syncAnchorMs?: number;
        syncOffsetMs?: number;
        cueId?: string;
      };
    };
  };
  proceduralDebris?: {
    enabled?: boolean;
    maxParticles?: number;
    gravityPxS2?: number;
    drag?: number;
    restitution?: number;
    lifetimeMs?: { min?: number; max?: number };
  };
}

export interface XichViemLayerContainers {
  groundDecal?: Container;
  rearVfx?: Container;
  frontVfx?: Container;
  bodyResidual?: Container;
  debrisOverlay?: Container;
}

export type XichViemEventType = 'beat' | 'impact' | 'release' | 'end';

export interface XichViemEvent {
  type: XichViemEventType;
  beat: number;
  tMs: number;
  x: number;
  y: number;
}

export interface XichViemSfxSchedule {
  impactVisualMs: number;
  syncAnchorMs: number;
  syncOffsetMs: number;
  triggerMs: number;
  cueId: string;
}

export interface XichViemOptions {
  /** Below-actor layer (hosts GROUND_DECAL and REAR_VFX unless overridden in `layers`). */
  under: Container;
  /** Above-actor layer (hosts FRONT_VFX, BODY_RESIDUAL, DEBRIS_OVERLAY unless overridden in `layers`). */
  over: Container;
  /** Target ground impact position in display space. */
  impact: { x: number; y: number };
  /** Caster ground position; defaults to 260 px behind impact along `headingDeg`. */
  caster?: { x: number; y: number };
  /** Heading in degrees when `caster` is omitted (0 = right, 45 = down-right). Default 0. */
  headingDeg?: number;
  /** Uniform display scale. Default 1. */
  scale?: number;
  /** Isometric ground y compression. Defaults to spec.projection.yCompression or 0.57735. */
  groundY?: number;
  /** Optional SkillSpecV2 JSON (reconciled with staging/xich-viem-doat-menh/xich-viem-doat-menh.skill.v2.json). */
  spec?: XichViemSpec;
  /** Optional preloaded textures keyed by cell name (see XV_CELLS). Missing cells gracefully fall back. */
  art?: Readonly<Record<string, Texture>>;
  /** Optional explicit baked impact slot texture (overrides art['thermobaric-burst'] when provided). */
  impactTexture?: Texture;
  /** Optional per-slot host containers for the 5 V23 depth-sandwich slots. */
  layers?: XichViemLayerContainers;
  /** Initial V23 5-slot bitmask (default V23_LAYER_MASK_ALL = 0x1F). */
  layerMask?: number;
  /** Deterministic seed for procedural variation. Default 1. */
  seed?: number;
  /** Lifecycle event callback (reuses a single event object; do not retain reference across frames). */
  onEvent?: (event: XichViemEvent) => void;
}

/** Deterministic hash in [0, 1) matching showcase/src/v23-spec-core.ts. */
export function xvHash(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// Pre-boxed number tables (PACKED_ELEMENTS) so Pixi v8 setters store shared HeapNumbers with 0 B/frame allocation.
function boxedTable(count: number, value: (i: number) => number): number[] {
  const table = [{}] as unknown as number[];
  table.length = 0;
  for (let i = 0; i < count; i++) table.push(value(i));
  return table;
}
const QA_RES = 1024, QA_MASK = 2047, QA = boxedTable(QA_MASK + 1, i => Math.min(1, i / QA_RES));
const QS_RES = 256, QS_MASK = 8191, QS = boxedTable(QS_MASK + 1, i => i / QS_RES);
const QR_RES = 8192 / TAU, QR_MASK = 8191, QR = boxedTable(QR_MASK + 1, i => i / QR_RES);
const QP_MIN = -2048, QP_RES = 2, QP_MASK = 16383, QP = boxedTable(QP_MASK + 1, i => QP_MIN + i / QP_RES);

// --- Anti-plastic procedural fallback textures (created once off hot path when art is omitted) -------------------
// Enforces high-contrast burnt-carbon rim -> sharp orange-red intermediate -> high-luma (>100) core; no Phong/Blinn.
const fallbackCache: Record<string, Texture> = {};
function makeFallbackTexture(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  if (fallbackCache[key]) return fallbackCache[key];
  if (typeof document === 'undefined') return PIXI.Texture.WHITE;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return fallbackCache[key] = PIXI.Texture.from(canvas as any);
}

function plasmaRibbonFallback(): Texture {
  return makeFallbackTexture('xv-ribbon', 64, 32, c => {
    // Crisp banded cross-section: dark carbon rim -> sharp #ff5a1f mid -> blazing #fffce8 core (peak luma > 240).
    const g = c.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0.00, 'rgba(20,12,10,0)');
    g.addColorStop(0.10, 'rgba(27,13,10,0.95)');
    g.addColorStop(0.22, 'rgba(255,90,31,1)');
    g.addColorStop(0.42, 'rgba(255,212,71,1)');
    g.addColorStop(0.50, 'rgba(255,252,232,1)');
    g.addColorStop(0.58, 'rgba(255,212,71,1)');
    g.addColorStop(0.78, 'rgba(255,90,31,1)');
    g.addColorStop(0.90, 'rgba(27,13,10,0.95)');
    g.addColorStop(1.00, 'rgba(20,12,10,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 32);
  });
}

function emberFallback(): Texture {
  return makeFallbackTexture('xv-ember', 32, 12, c => {
    c.fillStyle = '#1b0d0a';
    c.fillRect(1, 2, 30, 8);
    c.fillStyle = '#ff5a1f';
    c.fillRect(4, 3, 24, 6);
    c.fillStyle = '#fffce8';
    c.fillRect(9, 4, 14, 4);
  });
}

function charcoalFallback(): Texture {
  return makeFallbackTexture('xv-charcoal', 16, 16, c => {
    c.fillStyle = '#140c0a';
    c.beginPath();
    c.moveTo(2, 5); c.lineTo(7, 1); c.lineTo(14, 4); c.lineTo(13, 12); c.lineTo(6, 15); c.lineTo(1, 11);
    c.closePath();
    c.fill();
    c.strokeStyle = '#ff5a1f';
    c.lineWidth = 1.5;
    c.stroke();
  });
}

function barbFallback(): Texture {
  return makeFallbackTexture('xv-barb', 48, 16, c => {
    c.fillStyle = '#140c0a';
    c.beginPath();
    c.moveTo(0, 8); c.lineTo(38, 1); c.lineTo(48, 8); c.lineTo(38, 15);
    c.closePath();
    c.fill();
    c.fillStyle = '#ff5a1f';
    c.beginPath();
    c.moveTo(6, 8); c.lineTo(36, 4); c.lineTo(45, 8); c.lineTo(36, 12);
    c.closePath();
    c.fill();
    c.fillStyle = '#fffce8';
    c.fillRect(18, 7, 22, 2);
  });
}

function bladeFallback(): Texture {
  return makeFallbackTexture('xv-blade', 96, 24, c => {
    c.fillStyle = '#1b0d0a';
    c.beginPath();
    c.moveTo(2, 12); c.lineTo(16, 4); c.lineTo(78, 5); c.lineTo(95, 12); c.lineTo(78, 19); c.lineTo(16, 20);
    c.closePath();
    c.fill();
    c.fillStyle = '#ff5a1f';
    c.beginPath();
    c.moveTo(8, 12); c.lineTo(20, 7); c.lineTo(76, 8); c.lineTo(91, 12); c.lineTo(76, 16); c.lineTo(20, 17);
    c.closePath();
    c.fill();
    c.fillStyle = '#fffce8';
    c.fillRect(16, 10, 68, 4);
  });
}

function fissureFallback(): Texture {
  return makeFallbackTexture('xv-fissure', 128, 48, c => {
    // Crisp jagged scorch tear with carbonized edge and hot magma core (no circular decal).
    c.fillStyle = '#140c0a';
    c.beginPath();
    c.moveTo(4, 24); c.lineTo(26, 10); c.lineTo(52, 16); c.lineTo(78, 6); c.lineTo(106, 15); c.lineTo(124, 24);
    c.lineTo(102, 34); c.lineTo(74, 42); c.lineTo(48, 33); c.lineTo(22, 38);
    c.closePath();
    c.fill();
    c.fillStyle = '#ff5a1f';
    c.beginPath();
    c.moveTo(12, 24); c.lineTo(34, 17); c.lineTo(66, 14); c.lineTo(96, 18); c.lineTo(116, 24);
    c.lineTo(94, 30); c.lineTo(64, 34); c.lineTo(32, 30);
    c.closePath();
    c.fill();
    c.fillStyle = '#fffce8';
    c.fillRect(24, 22, 76, 4);
  });
}

function impactFallback(): Texture {
  return makeFallbackTexture('xv-impact', 64, 64, c => {
    // High-contrast jagged thermobaric star with crisp carbon rim and peak-luma core.
    c.fillStyle = '#1b0d0a';
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const r = (i & 1) === 0 ? 30 : 14;
      const x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    c.fill();
    c.fillStyle = '#ff5a1f';
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const r = (i & 1) === 0 ? 24 : 11;
      const x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    c.fill();
    c.fillStyle = '#fffce8';
    c.beginPath();
    c.arc(32, 32, 10, 0, TAU);
    c.fill();
  });
}

function slabFallback(): Texture {
  return makeFallbackTexture('xv-slab', 28, 36, c => {
    c.fillStyle = '#140c0a';
    c.beginPath();
    c.moveTo(6, 34); c.lineTo(2, 14); c.lineTo(13, 2); c.lineTo(26, 11); c.lineTo(22, 34);
    c.closePath();
    c.fill();
    c.strokeStyle = '#ff5a1f';
    c.lineWidth = 2;
    c.stroke();
  });
}

// --- Zero-GC procedural SoA buffers -----------------------------------------------------------------------------

export class XVImplosionBuffer {
  readonly particleCapacity: number;
  readonly barbCapacity: number;
  readonly particleData: Float32Array;
  readonly barbData: Float32Array;
  /** [bladeX, bladeY, targetX, targetY, squash, elapsedMs, phaseDurationMs, radiusPx, seed] */
  readonly params = new Float64Array(9);
  particleCount = 0;
  barbCount = 0;

  constructor(particleCapacity = 42, barbCapacity = 4) {
    this.particleCapacity = Math.max(1, particleCapacity | 0);
    this.barbCapacity = Math.max(0, barbCapacity | 0);
    this.particleData = new Float32Array(this.particleCapacity * XV_IMPLOSION_FLOATS);
    this.barbData = new Float32Array(Math.max(1, this.barbCapacity) * XV_PIN_BARB_FLOATS);
  }

  reset(): void {
    this.particleCount = 0;
    this.barbCount = 0;
  }

  evaluate(particleCount: number, barbCount: number): void {
    const P = this.params;
    const bx = P[0], by = P[1], tx = P[2], ty = P[3], squash = P[4];
    const elapsedMs = P[5], durMs = P[6] > 1 ? P[6] : 1, rad = P[7], seed = P[8];
    const n = particleCount < this.particleCapacity ? particleCount : this.particleCapacity;
    const nb = barbCount < this.barbCapacity ? barbCount : this.barbCapacity;
    const pd = this.particleData;
    const bd = this.barbData;
    this.particleCount = 0;
    this.barbCount = 0;
    if (elapsedMs < 0 || elapsedMs > durMs + 35 || n <= 0) return;

    const uRaw = elapsedMs / durMs;
    const u = uRaw > 1 ? 1 : uRaw;
    const dirX = tx - bx, dirY = ty - by;
    const dirLen = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
    const ux = dirX / dirLen, uy = dirY / dirLen;
    const baseAng = Math.atan2(uy, ux);
    const tailFade = uRaw > 1 ? 1 - (elapsedMs - durMs) / 35 : 1;

    let pc = 0;
    for (let i = 0; i < n; i++) {
      const sOff = seed * 17.3;
      const cycleOffset = xvHash(i * 5.17 + 1.3 + sOff);
      const speedMul = 0.85 + 0.55 * xvHash(i * 9.41 + 2.7 + sOff);
      const local = (u * 1.65 * speedMul + cycleOffset) % 1;
      const pull = local * local * local;
      const remain = 1 - pull;
      const spread = (xvHash(i * 7.83 + 0.9 + sOff) - 0.5) * Math.PI * 1.45;
      const startAng = baseAng + spread;
      const startDist = rad * (0.42 + 0.72 * xvHash(i * 3.91 + 4.1 + sOff));
      const sx = bx + Math.cos(startAng) * startDist;
      const sy = by + Math.sin(startAng) * startDist * (0.55 + 0.45 * squash);
      const swirl = Math.sin(local * Math.PI) * ((i & 1) === 0 ? 16 : -16) * remain;
      const px = sx + (bx - sx) * pull - Math.sin(startAng) * swirl;
      const py = sy + (by - sy) * pull + Math.cos(startAng) * swirl * squash;
      const rot = Math.atan2(by - py, bx - px);
      const isCharcoal = (i % 3 === 0) ? 1 : 0;
      const aIn = local < 0.16 ? local / 0.16 : 1;
      const aOut = local > 0.86 ? (1 - local) / 0.14 : 1;
      const alpha = aIn * (aOut < 0 ? 0 : aOut) * (0.35 + 0.65 * u) * tailFade;
      const stretch = isCharcoal ? (0.45 + 0.35 * remain) : (0.55 + 1.25 * pull);
      const thick = isCharcoal ? (0.42 + 0.28 * remain) : (0.34 + 0.25 * (1 - pull * 0.4));
      const o = pc++ * XV_IMPLOSION_FLOATS;
      pd[o] = px;
      pd[o + 1] = py;
      pd[o + 2] = rot;
      pd[o + 3] = stretch;
      pd[o + 4] = thick;
      pd[o + 5] = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
      pd[o + 6] = isCharcoal;
    }
    this.particleCount = pc;

    // Directional thermal pinning barbs converging on target along attack heading (NO circular ground ring).
    let bc = 0;
    const pinU = u < 0.25 ? 0 : (u - 0.25) / 0.75;
    if (pinU > 0 && nb > 0) {
      const pk = 1 - pinU;
      const pinEase = 1 - pk * pk * pk;
      const nx = -uy, ny = ux;
      for (let i = 0; i < nb; i++) {
        const side = (i & 1) === 0 ? -1 : 1;
        const tier = i >> 1;
        const along = (tier === 0 ? -54 : 54) * (1 - 0.58 * pinEase);
        const lateral = side * (34 + tier * 18) * (1 - 0.52 * pinEase);
        const px = tx + ux * along + nx * lateral;
        const py = ty + uy * along + ny * lateral * 0.7;
        const rot = Math.atan2(ty - py, tx - px);
        const sc = 0.52 + 0.42 * pinEase;
        const o = bc++ * XV_PIN_BARB_FLOATS;
        bd[o] = px;
        bd[o + 1] = py;
        bd[o + 2] = rot;
        bd[o + 3] = sc * 1.15;
        bd[o + 4] = sc * 0.72;
        bd[o + 5] = pinEase * 0.92 * tailFade;
      }
    }
    this.barbCount = bc;
  }
}

export class XVPlasmaRibbonBuffer {
  readonly segments: number;
  readonly streakCapacity: number;
  readonly vertices: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly streakData: Float32Array;
  /** [x, y, rotation, scaleX, scaleY, alpha] for the superheated blade tip. */
  readonly bladeState = new Float32Array(6);
  /** [startX, startY, targetX, targetY, squash, elapsedMs, phaseDurationMs, ribbonWidthPx, arcCurvePx, overshootPx, verticalMode] */
  readonly params = new Float64Array(11);
  ribbonAlpha = 0;
  streakCount = 0;

  constructor(segments = 28, streakCapacity = 10) {
    this.segments = segments < 4 ? 4 : segments | 0;
    this.streakCapacity = Math.max(0, streakCapacity | 0);
    const verts = (this.segments + 1) * 2;
    this.vertices = new Float32Array(verts * 2);
    this.uvs = new Float32Array(verts * 2);
    this.indices = new Uint32Array(this.segments * 6);
    this.streakData = new Float32Array(Math.max(1, this.streakCapacity) * XV_STREAK_FLOATS);
    for (let i = 0; i < this.segments; i++) {
      const b = i * 6;
      const v = i * 2;
      this.indices[b] = v;
      this.indices[b + 1] = v + 1;
      this.indices[b + 2] = v + 2;
      this.indices[b + 3] = v + 1;
      this.indices[b + 4] = v + 3;
      this.indices[b + 5] = v + 2;
    }
    this.initUvs(0, 0, 1, 1);
  }

  initUvs(u0: number, v0: number, u1: number, v1: number): void {
    const segs = this.segments;
    const uvs = this.uvs;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const u = u0 + (u1 - u0) * t;
      const o = i * 4;
      uvs[o] = u;
      uvs[o + 1] = v0;
      uvs[o + 2] = u;
      uvs[o + 3] = v1;
    }
  }

  reset(): void {
    this.ribbonAlpha = 0;
    this.streakCount = 0;
    this.bladeState.fill(0);
  }

  evaluate(streakCount: number): void {
    const P = this.params;
    const x0 = P[0], y0 = P[1], tx = P[2], ty = P[3], squash = P[4];
    const elapsedMs = P[5], durMs = P[6] > 1 ? P[6] : 1;
    const widthPx = P[7], curvePx = P[8], overshoot = P[9];
    const verticalMode = P[10] > 0.5;
    const lingerMs = verticalMode ? 210 : 240;
    this.ribbonAlpha = 0;
    this.streakCount = 0;
    this.bladeState[5] = 0;
    if (elapsedMs < 0 || elapsedMs > durMs + lingerMs) return;

    const dx = tx - x0, dy = ty - y0;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    const nx = -uy, ny = ux;
    let ex: number, ey: number, cx: number, cy: number;
    if (verticalMode) {
      ex = tx + ux * overshoot * 0.25;
      ey = ty + overshoot * 0.18;
      const rawDx = tx - x0;
      const absDx = rawDx < 0 ? -rawDx : rawDx;
      const minBow = curvePx * 0.42;
      const bowX = absDx < minBow ? (rawDx < 0 ? -minBow : minBow) : 0;
      cx = x0 + rawDx * 0.76 + bowX;
      cy = (y0 < ty ? y0 : ty) - curvePx * 0.48;
    } else {
      ex = tx + ux * overshoot;
      ey = ty + uy * overshoot * (0.65 + 0.35 * squash);
      cx = (x0 + ex) * 0.5 + nx * curvePx;
      cy = (y0 + ey) * 0.5 + ny * curvePx * (0.65 + 0.35 * squash);
    }

    const uRaw = elapsedMs / durMs;
    const headRaw = uRaw > 1 ? 1 : uRaw;
    let headT: number;
    if (verticalMode) {
      if (headRaw < 0.28) {
        const w = headRaw / 0.28;
        headT = 0.18 * w * w;
      } else {
        const w = (headRaw - 0.28) / 0.72;
        const wk = 1 - w;
        headT = 0.18 + 0.82 * (1 - wk * wk * wk);
      }
    } else {
      const hk = 1 - headRaw;
      headT = 1 - hk * hk * hk;
    }
    const fadeU = uRaw <= 1 ? 1 : 1 - (elapsedMs - durMs) / lingerMs;
    const tailT = uRaw <= 1
      ? (verticalMode ? (headT > 0.82 ? (headT - 0.82) * 0.35 : 0) : (headT > 0.72 ? (headT - 0.72) * 0.45 : 0))
      : (1 - fadeU) * 0.58;
    const spanT = headT - tailT;
    const verts = this.vertices;
    const segs = this.segments;

    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const t = tailT + spanT * s;
      const mt = 1 - t;
      const px = mt * mt * x0 + 2 * mt * t * cx + t * t * ex;
      const py = mt * mt * y0 + 2 * mt * t * cy + t * t * ey;
      const dtx = 2 * mt * (cx - x0) + 2 * t * (ex - cx);
      const dty = 2 * mt * (cy - y0) + 2 * t * (ey - cy);
      const tLen = Math.sqrt(dtx * dtx + dty * dty) || 1;
      const pnx = -dty / tLen;
      const pny = dtx / tLen;
      const taper = Math.sin(s * Math.PI);
      const crescentBias = verticalMode ? (0.68 + 0.46 * s) : 1;
      const halfW = widthPx * 0.5 * (0.14 + 0.86 * Math.pow(taper, 0.58)) * crescentBias * (0.55 + 0.45 * fadeU);
      const vo = i * 4;
      verts[vo] = px + pnx * halfW;
      verts[vo + 1] = py + pny * halfW;
      verts[vo + 2] = px - pnx * halfW;
      verts[vo + 3] = py - pny * halfW;
    }

    const ra = (uRaw < 0.08 ? uRaw / 0.08 : 1) * (fadeU < 0 ? 0 : fadeU > 1 ? 1 : fadeU);
    this.ribbonAlpha = ra < 0 ? 0 : ra > 1 ? 1 : ra;

    if (uRaw < 1.18) {
      const mt = 1 - headT;
      const bx = mt * mt * x0 + 2 * mt * headT * cx + headT * headT * ex;
      const by = mt * mt * y0 + 2 * mt * headT * cy + headT * headT * ey;
      const dtx = 2 * mt * (cx - x0) + 2 * headT * (ex - cx);
      const dty = 2 * mt * (cy - y0) + 2 * headT * (ey - cy);
      const bFade = uRaw <= 1 ? 1 : 1 - (uRaw - 1) / 0.18;
      this.bladeState[0] = bx;
      this.bladeState[1] = by;
      this.bladeState[2] = Math.atan2(dty, dtx);
      this.bladeState[3] = 1.24 + 0.34 * (1 - headRaw);
      this.bladeState[4] = verticalMode ? 1.12 : 1.05;
      this.bladeState[5] = bFade < 0 ? 0 : bFade > 1 ? 1 : bFade;
    }

    const sn = streakCount < this.streakCapacity ? streakCount : this.streakCapacity;
    const sd = this.streakData;
    let sc = 0;
    for (let i = 0; i < sn; i++) {
      const f = (i + 0.5) / sn;
      const tEnd = headT - (1 - f) * 0.18;
      if (tEnd <= 0.05) continue;
      const tStart = tEnd - (0.26 + 0.18 * xvHash(i * 4.7 + 1.1));
      const ts = tStart < 0 ? 0 : tStart;
      const te = tEnd > 1 ? 1 : tEnd;
      const lat = (xvHash(i * 8.3 + 2.5) - 0.5) * widthPx * (verticalMode ? 0.95 : 1.15);
      const mt0 = 1 - ts, mt1 = 1 - te;
      const sx0 = mt0 * mt0 * x0 + 2 * mt0 * ts * cx + ts * ts * ex + nx * lat;
      const sy0 = mt0 * mt0 * y0 + 2 * mt0 * ts * cy + ts * ts * ey + ny * lat * (verticalMode ? 1 : squash);
      const sx1 = mt1 * mt1 * x0 + 2 * mt1 * te * cx + te * te * ex + nx * lat * 0.7;
      const sy1 = mt1 * mt1 * y0 + 2 * mt1 * te * cy + te * te * ey + ny * lat * 0.7 * (verticalMode ? 1 : squash);
      const sa = fadeU * fadeU * (0.55 + 0.45 * xvHash(i * 3.1 + 6.2));
      if (sa <= 0.01) continue;
      const so = sc++ * XV_STREAK_FLOATS;
      sd[so] = sx0;
      sd[so + 1] = sy0;
      sd[so + 2] = sx1;
      sd[so + 3] = sy1;
      sd[so + 4] = 8 + 14 * fadeU;
      sd[so + 5] = sa;
    }
    this.streakCount = sc;
  }
}

export class XVFissureSlabsBuffer {
  readonly capacity: number;
  readonly slabData: Float32Array;
  /** [groundX, groundY, headingRad, squash, postMs, postRelMs, durationMs, fissureLenPx, eruptionHeightPx, seed] */
  readonly params = new Float64Array(10);
  slabCount = 0;

  constructor(capacity = 10) {
    this.capacity = Math.max(1, capacity | 0);
    this.slabData = new Float32Array(this.capacity * XV_SLAB_FLOATS);
  }

  reset(): void {
    this.slabCount = 0;
  }

  evaluate(count: number): void {
    const P = this.params;
    const gx = P[0], gy = P[1], heading = P[2], squash = P[3];
    const postMs = P[4], postRelMs = P[5], durMs = P[6] > 1 ? P[6] : 1, len = P[7], maxLift = P[8], seed = P[9];
    const n = count < this.capacity ? count : this.capacity;
    const sd = this.slabData;
    this.slabCount = 0;
    if (postMs < 0 || postRelMs >= durMs || n <= 0) return;

    const growRaw = (postMs + postRelMs) / 90;
    const growC = growRaw > 1 ? 1 : growRaw;
    const gb = growC - 1;
    const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
    const fadeU = postRelMs / durMs;
    const fade = fadeU < 0.58 ? 1 : 1 - (fadeU - 0.58) / 0.42;
    const alpha = fade < 0 ? 0 : fade > 1 ? 1 : fade;
    const ux = Math.cos(heading), uy = Math.sin(heading);
    const nx = -uy, ny = ux;
    const sOff = seed * 11.7;

    for (let i = 0; i < n; i++) {
      const u = (i / Math.max(1, n - 1)) - 0.5;
      const side = (i & 1) === 0 ? -1 : 1;
      const along = u * len * (0.78 + 0.22 * xvHash(i * 4.3 + 1.1 + sOff));
      const lateral = side * (22 + 30 * xvHash(i * 6.7 + 2.3 + sOff));
      const worldX = ux * along + nx * lateral;
      const worldY = uy * along + ny * lateral;
      const depthLayer = worldY < 0 ? 0 : 1;
      const liftPhase = postRelMs / 340;
      const liftC = liftPhase > 1 ? 1 : liftPhase;
      const arcZ = maxLift * (0.35 + 0.65 * xvHash(i * 9.1 + 3.7 + sOff)) * Math.sin(liftC * Math.PI) * 0.42;
      const sx = gx + worldX;
      const sy = gy + worldY * squash - arcZ;
      const tilt = side * (0.18 + 0.36 * xvHash(i * 5.9 + 0.8 + sOff)) * (0.5 + 0.5 * grow);
      const wScale = 0.42 + 0.36 * xvHash(i * 3.1 + 4.9 + sOff);
      const hScale = (0.46 + 0.44 * xvHash(i * 7.7 + 1.7 + sOff)) * (0.25 + 0.75 * grow);
      const o = i * XV_SLAB_FLOATS;
      sd[o] = sx;
      sd[o + 1] = sy;
      sd[o + 2] = tilt;
      sd[o + 3] = wScale;
      sd[o + 4] = hScale;
      sd[o + 5] = alpha;
      sd[o + 6] = depthLayer;
    }
    this.slabCount = n;
  }
}

export class XVDebrisPool {
  readonly capacity: number;
  readonly gravityPxS2: number;
  readonly drag: number;
  readonly restitution: number;
  readonly yCompression: number;
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly posZ: Float32Array;
  readonly velX: Float32Array;
  readonly velY: Float32Array;
  readonly velZ: Float32Array;
  readonly rot: Float32Array;
  readonly angVel: Float32Array;
  readonly scale: Float32Array;
  readonly ageMs: Float32Array;
  readonly lifeMs: Float32Array;
  readonly alpha: Float32Array;
  readonly screenX: Float32Array;
  readonly screenY: Float32Array;
  /** dtMs slot for zero-GC stepClock(). */
  readonly clock = new Float64Array(1);
  activeCount = 0;
  private readonly fields: Float32Array[];
  private burst: Float32Array[] = [];
  private burstCount = 0;

  constructor(capacity = 96, gravityPxS2 = 980, drag = 0.14, restitution = 0.34, yCompression = XV_GROUND_Y) {
    const cap = Math.max(1, capacity | 0);
    this.capacity = cap;
    this.gravityPxS2 = gravityPxS2;
    this.drag = drag;
    this.restitution = restitution;
    this.yCompression = yCompression;
    this.posX = new Float32Array(cap);
    this.posY = new Float32Array(cap);
    this.posZ = new Float32Array(cap);
    this.velX = new Float32Array(cap);
    this.velY = new Float32Array(cap);
    this.velZ = new Float32Array(cap);
    this.rot = new Float32Array(cap);
    this.angVel = new Float32Array(cap);
    this.scale = new Float32Array(cap);
    this.ageMs = new Float32Array(cap);
    this.lifeMs = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.screenX = new Float32Array(cap);
    this.screenY = new Float32Array(cap);
    this.fields = [
      this.posX, this.posY, this.posZ, this.velX, this.velY, this.velZ,
      this.rot, this.angVel, this.scale, this.ageMs, this.lifeMs, this.alpha,
      this.screenX, this.screenY,
    ];
  }

  /** Pre-populates and snapshots a deterministic burst once at construction (zero-GC replay via restoreBurst). */
  prepareBurst(count: number, originX: number, originY: number, minLifeMs: number, maxLifeMs: number, seed: number): void {
    this.reset();
    const n = count < this.capacity ? count : this.capacity;
    const sOff = seed * 23.1;
    for (let i = 0; i < n; i++) {
      const ang = (i / Math.max(1, n)) * TAU + (xvHash(i * 3.7 + sOff) - 0.5) * 0.45;
      const spd = 95 + 240 * xvHash(i * 5.3 + 1.2 + sOff);
      const vz = 220 + 360 * xvHash(i * 7.1 + 2.4 + sOff);
      const life = minLifeMs + (maxLifeMs - minLifeMs) * xvHash(i * 9.7 + 3.1 + sOff);
      const sc = 0.28 + 0.52 * xvHash(i * 4.1 + 0.7 + sOff);
      const av = (xvHash(i * 6.3 + 5.1 + sOff) - 0.5) * 14;
      this.spawn(originX, originY, 6 + 18 * xvHash(i * 2.9 + sOff), Math.cos(ang) * spd, Math.sin(ang) * spd, vz, ang, av, sc, life);
    }
    this.burst = this.fields.map(f => f.slice());
    this.burstCount = this.activeCount;
    this.reset();
  }

  restoreBurst(): number {
    if (this.burst.length === 0) return 0;
    for (let k = 0; k < this.fields.length; k++) this.fields[k].set(this.burst[k]);
    this.activeCount = this.burstCount;
    return this.activeCount;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, rot: number, angVel: number, scale: number, lifeMs: number): number {
    if (this.activeCount >= this.capacity || lifeMs <= 0) return -1;
    const i = this.activeCount++;
    this.posX[i] = x;
    this.posY[i] = y;
    this.posZ[i] = z;
    this.velX[i] = vx;
    this.velY[i] = vy;
    this.velZ[i] = vz;
    this.rot[i] = rot;
    this.angVel[i] = angVel;
    this.scale[i] = scale;
    this.ageMs[i] = 0;
    this.lifeMs[i] = lifeMs;
    this.alpha[i] = 1;
    this.screenX[i] = x;
    this.screenY[i] = y - z;
    return i;
  }

  stepClock(): number {
    const dtMs = this.clock[0];
    if (dtMs <= 0 || this.activeCount === 0) return this.activeCount;
    const dt = dtMs * 0.001;
    const damp = Math.max(0, 1 - this.drag * dt);
    const grav = this.gravityPxS2;
    const rest = this.restitution;
    const squash = this.yCompression;
    let i = 0;
    while (i < this.activeCount) {
      const age = this.ageMs[i] + dtMs;
      const life = this.lifeMs[i];
      if (age >= life) {
        const last = --this.activeCount;
        if (i !== last) {
          this.posX[i] = this.posX[last];
          this.posY[i] = this.posY[last];
          this.posZ[i] = this.posZ[last];
          this.velX[i] = this.velX[last];
          this.velY[i] = this.velY[last];
          this.velZ[i] = this.velZ[last];
          this.rot[i] = this.rot[last];
          this.angVel[i] = this.angVel[last];
          this.scale[i] = this.scale[last];
          this.ageMs[i] = this.ageMs[last];
          this.lifeMs[i] = this.lifeMs[last];
          this.alpha[i] = this.alpha[last];
          this.screenX[i] = this.screenX[last];
          this.screenY[i] = this.screenY[last];
        }
        this.alpha[last] = 0;
        continue;
      }
      this.ageMs[i] = age;
      const vx = this.velX[i] * damp;
      const vy = this.velY[i] * damp;
      let vz = this.velZ[i] - grav * dt;
      const px = this.posX[i] + vx * dt;
      const py = this.posY[i] + vy * dt * squash;
      let pz = this.posZ[i] + vz * dt;
      if (pz < 0) {
        pz = 0;
        vz = -vz * rest;
        if (vz < 8 && vz > -8) vz = 0;
      }
      this.posX[i] = px;
      this.posY[i] = py;
      this.posZ[i] = pz;
      this.velX[i] = vx;
      this.velY[i] = vy;
      this.velZ[i] = vz;
      this.rot[i] += this.angVel[i] * dt;
      const remain = 1 - age / life;
      this.alpha[i] = remain < 0.25 ? remain * 4 : 1;
      this.screenX[i] = px;
      this.screenY[i] = py - pz;
      i++;
    }
    return this.activeCount;
  }

  step(dtMs: number): number {
    this.clock[0] = dtMs;
    return this.stepClock();
  }

  reset(): void {
    this.activeCount = 0;
    this.alpha.fill(0);
  }
}

// --- Main runtime controller ------------------------------------------------------------------------------------

export class XichViemDoatMenh {
  /** Beat boundaries [telegraphStart, dashStart, impactStart, aftermathStart, end] in ms. */
  readonly timeline: Float64Array;
  readonly durationMs: number;
  readonly impactMs: number;
  readonly hitStopMs: number;
  readonly audioSyncAnchorMs: number;
  readonly audioCueId: string;
  /** Current camera shake offset [dx, dy] in display px (zero during hit-stop). */
  readonly shake = new Float32Array(2);
  /** Ordered V23 slot names matching `layerContainers[0..4]`. */
  readonly slotOrder: readonly V23LayerSlot[] = V23_LAYER_SLOTS;
  /** Dedicated child containers for GROUND_DECAL, REAR_VFX, FRONT_VFX, BODY_RESIDUAL, DEBRIS_OVERLAY. */
  readonly layerContainers: readonly Container[];
  /** Exposed preallocated SoA buffers for inspection & determinism checks. */
  readonly implosion: XVImplosionBuffer;
  readonly ribbon: XVPlasmaRibbonBuffer;
  readonly fissureSlabs: XVFissureSlabsBuffer;
  readonly debris: XVDebrisPool;

  private readonly onEvent?: (event: XichViemEvent) => void;
  private readonly ev: XichViemEvent = { type: 'beat', beat: 0, tMs: 0, x: 0, y: 0 };
  /** External zero-GC time slot for `advance()` (avoids boxing fractional `tMs` across non-inlined calls). */
  readonly now = new Float64Array(1);
  /** [tMs, prevMs, dtMs, visualMs, postMs, postRelMs] */
  private readonly clk = new Float64Array(6);
  private readonly ix: number;
  private readonly iy: number;
  private readonly cx: number;
  private readonly cy: number;
  private readonly k: number;
  private readonly squash: number;
  private readonly worldHeading: number;
  private readonly seed: number;

  // Resolved choreography & shake scalars (read from spec or SSOT defaults)
  private readonly implosionCount: number;
  private readonly implosionRadius: number;
  private readonly scorchLengthScale: number;
  private readonly bladeVibrationHz: number;
  private readonly pinBarbCount: number;
  private readonly overheadRaisePx: number;
  private readonly heatDistortionRadiusPx: number;
  private readonly ribbonWidthPx: number;
  private readonly arcCurvePx: number;
  private readonly overshootPx: number;
  private readonly streakCount: number;
  private readonly verticalOverhead: boolean;
  private readonly slabCount: number;
  private readonly fissureLengthPx: number;
  private readonly fissureScale: number;
  private readonly eruptionHeightPx: number;
  private readonly shakeVecX: number;
  private readonly shakeVecY: number;
  private readonly shakeIntensity: number;
  private readonly shakeDurationMs: number;
  private readonly shakeFreqHz: number;
  private readonly shakeDecayKind: number; // 0=linear, 1=quadratic, 2=exponential
  private readonly debrisEnabled: boolean;
  private readonly debrisCount: number;

  // Pooled display objects (allocated once at construction)
  private readonly scorchWrap: Container;
  private readonly scorchSprite: PIXI.Sprite;
  private readonly fissureWrap: Container;
  private readonly fissureSprite: PIXI.Sprite;
  private readonly fissureGlowSprite: PIXI.Sprite;
  private readonly bladeTelegraphSprite: PIXI.Sprite;
  private readonly heatHaloSprite: PIXI.Sprite;
  private readonly bladeDashSprite: PIXI.Sprite;
  private readonly impactBurstSprite: PIXI.Sprite;
  private readonly bodyResidualSprite: PIXI.Sprite;
  private readonly plasmaMesh: any;
  private readonly plasmaPosBuf: any;
  private readonly implosionEmbers: PIXI.Sprite[] = [];
  private readonly implosionCharcoal: PIXI.Sprite[] = [];
  private readonly pinBarbs: PIXI.Sprite[] = [];
  private readonly dashStreaks: PIXI.Sprite[] = [];
  private readonly rearSlabs: PIXI.Sprite[] = [];
  private readonly frontSlabs: PIXI.Sprite[] = [];
  private readonly debrisSprites: PIXI.Sprite[] = [];

  private readonly scorchTexW: number;
  private readonly streakTexW: number;
  private readonly streakTexH: number;

  // Lifecycle state
  private mask: number = V23_LAYER_MASK_ALL;
  private beatIdx = -1;
  private impacted = false;
  private released = false;
  private debrisTriggered = false;
  private finished = false;
  private dead = false;
  private implosionShown = 0;
  private barbShown = 0;
  private streakShown = 0;
  private slabShown = 0;
  private debrisShown = 0;

  constructor(options: XichViemOptions) {
    const spec = options.spec;
    const k = this.k = options.scale ?? 1;
    const squash = this.squash = options.groundY ?? spec?.projection?.yCompression ?? XV_GROUND_Y;
    this.seed = options.seed ?? 1;
    this.onEvent = options.onEvent;

    const ix = this.ix = options.impact.x;
    const iy = this.iy = options.impact.y;
    const headingRad = ((options.headingDeg ?? 0) * Math.PI) / 180;
    const defaultDist = 260 * k;
    this.cx = options.caster ? options.caster.x : ix - Math.cos(headingRad) * defaultDist;
    this.cy = options.caster ? options.caster.y : iy - Math.sin(headingRad) * defaultDist * squash;
    this.worldHeading = Math.atan2((iy - this.cy) / squash, ix - this.cx);

    // Resolve timeline from SSOT spec (defaults match staging/xich-viem-doat-menh/xich-viem-doat-menh.skill.v2.json)
    const phases = spec?.timeline;
    const p0Start = phases?.[0]?.startMs ?? 0;
    const p1Start = phases?.[1]?.startMs ?? 420;
    const p2Start = phases?.[2]?.startMs ?? 600;
    const p2Dur = phases?.[2]?.durationMs ?? 260;
    const p2Hold = phases?.[2]?.holdMs ?? XV_HIT_STOP_MS;
    const p3Start = phases?.[3]?.startMs ?? (p2Start + p2Dur + p2Hold);
    const p3Dur = phases?.[3]?.durationMs ?? 580;
    const endMs = p3Start + p3Dur;

    this.timeline = Float64Array.of(p0Start, p1Start, p2Start, p3Start, endMs);
    this.impactMs = spec?.lifecycle?.impact?.impactMs ?? p2Start;
    this.hitStopMs = spec?.cameraProfile?.hit_stop_ms ?? spec?.hitStop?.durationMs ?? spec?.lifecycle?.impact?.hitStopMs ?? p2Hold;
    this.durationMs = endMs;
    this.audioSyncAnchorMs = spec?.lifecycle?.impact?.audio?.syncAnchorMs ?? XV_AUDIO_SYNC_ANCHOR_MS;
    this.audioCueId = spec?.lifecycle?.impact?.audio?.cueId ?? XV_AUDIO_CUE_ID;

    // Choreography parameters
    const tel = spec?.choreography?.telegraph;
    const ds = spec?.choreography?.dashSlash;
    const fis = spec?.choreography?.fissure;
    this.implosionCount = Math.max(1, (tel?.implosionCount ?? 42) | 0);
    this.implosionRadius = (tel?.implosionRadiusPx ?? 150) * k;
    this.scorchLengthScale = tel?.scorchLengthScale ?? 0;
    this.bladeVibrationHz = tel?.bladeVibrationHz ?? 64;
    this.pinBarbCount = Math.max(0, (tel?.pinBarbCount ?? 4) | 0);
    this.overheadRaisePx = (tel?.overheadRaisePx ?? 148) * k;
    this.heatDistortionRadiusPx = (tel?.heatDistortionRadiusPx ?? 68) * k;

    const segs = Math.max(4, (ds?.ribbonSegments ?? 28) | 0);
    this.ribbonWidthPx = (ds?.ribbonWidthPx ?? 86) * k;
    this.arcCurvePx = (ds?.arcCurvePx ?? 175) * k;
    this.overshootPx = (ds?.overshootPx ?? 26) * k;
    this.streakCount = Math.max(0, (ds?.streakCount ?? 10) | 0);
    this.verticalOverhead = ds?.verticalOverhead ?? true;

    this.slabCount = Math.max(1, (fis?.slabCount ?? 10) | 0);
    this.fissureLengthPx = (fis?.fissureLengthPx ?? 280) * k;
    this.fissureScale = (fis?.fissureScale ?? 1.08) * k;
    this.eruptionHeightPx = (fis?.eruptionHeightPx ?? 104) * k;

    const sv = spec?.cameraProfile?.shake_vector;
    const svx = sv?.x ?? 0.45, svy = sv?.y ?? 1;
    const svLen = Math.sqrt(svx * svx + svy * svy) || 1;
    this.shakeVecX = svx / svLen;
    this.shakeVecY = svy / svLen;
    this.shakeIntensity = (sv?.intensityPx ?? 13) * k;
    this.shakeDurationMs = sv?.durationMs ?? 280;
    this.shakeFreqHz = sv?.frequencyHz ?? 46;
    this.shakeDecayKind = sv?.decay === 'linear' ? 0 : sv?.decay === 'quadratic' ? 1 : 2;

    const deb = spec?.proceduralDebris;
    this.debrisEnabled = deb?.enabled ?? true;
    this.debrisCount = Math.max(0, (deb?.maxParticles ?? 96) | 0);

    // Preallocate V23 5-slot containers in strict rank order 0..4
    const makeSlot = (label: string, parent: Container): Container => {
      const c = new PIXI.Container();
      (c as any).label = label;
      parent.addChild(c);
      return c;
    };
    const L = options.layers;
    const slotGround = makeSlot('V23:GROUND_DECAL', L?.groundDecal ?? options.under);
    const slotRear = makeSlot('V23:REAR_VFX', L?.rearVfx ?? options.under);
    const slotFront = makeSlot('V23:FRONT_VFX', L?.frontVfx ?? options.over);
    const slotResidual = makeSlot('V23:BODY_RESIDUAL', L?.bodyResidual ?? options.over);
    const slotDebris = makeSlot('V23:DEBRIS_OVERLAY', L?.debrisOverlay ?? options.over);
    this.layerContainers = [slotGround, slotRear, slotFront, slotResidual, slotDebris];

    // Preallocate SoA procedural buffers
    this.implosion = new XVImplosionBuffer(this.implosionCount, Math.max(1, this.pinBarbCount));
    this.ribbon = new XVPlasmaRibbonBuffer(segs, Math.max(1, this.streakCount));
    this.fissureSlabs = new XVFissureSlabsBuffer(this.slabCount);
    this.debris = new XVDebrisPool(
      Math.max(1, this.debrisCount),
      (deb?.gravityPxS2 ?? 980) * k,
      deb?.drag ?? 0.14,
      deb?.restitution ?? 0.34,
      squash,
    );
    if (this.debrisEnabled && this.debrisCount > 0) {
      this.debris.prepareBurst(
        this.debrisCount,
        ix,
        iy,
        deb?.lifetimeMs?.min ?? 380,
        deb?.lifetimeMs?.max ?? 920,
        this.seed,
      );
    }

    // Resolve supplied textures or graceful anti-plastic procedural fallbacks (never creates/bakes sprite sheets)
    const art = options.art;
    const tex = (key: string, fallback: () => Texture): Texture => art?.[key] ?? fallback();
    const scorchTex = tex(XV_CELLS.scorchTrail, fissureFallback);
    const fissureTex = tex(XV_CELLS.lavaFissure, fissureFallback);
    const fissureGlowTex = tex(XV_CELLS.lavaFissureGlow, fissureFallback);
    const bladeTex = tex(XV_CELLS.superheatedBlade, bladeFallback);
    const barbTex = tex(XV_CELLS.pinBarb, barbFallback);
    const ribbonTex = tex(XV_CELLS.plasmaRibbon, plasmaRibbonFallback);
    const impactTex = options.impactTexture ?? tex(XV_CELLS.thermobaricBurst, impactFallback);
    const flareTex = art?.[XV_CELLS.flare] ?? impactTex;
    const streakTex = art?.[XV_CELLS.dashStreak] ?? art?.[XV_CELLS.spark] ?? emberFallback();
    const slabTex = tex(XV_CELLS.rockSlab, slabFallback);
    const emberTex = tex(XV_CELLS.spark, emberFallback);
    const charcoalTex = tex(XV_CELLS.charcoalFlake, charcoalFallback);

    this.scorchTexW = Math.max(1, (scorchTex as any).width || (scorchTex as any).frame?.width || 128);
    this.streakTexW = Math.max(1, (streakTex as any).width || (streakTex as any).frame?.width || 32);
    this.streakTexH = Math.max(1, (streakTex as any).height || (streakTex as any).frame?.height || 12);

    const makeSprite = (parent: Container, t: Texture, additive: boolean, ax = 0.5, ay = 0.5): PIXI.Sprite => {
      const sp = new PIXI.Sprite(t);
      sp.anchor.set(ax, ay);
      sp.alpha = 0;
      setBlend(sp, additive);
      parent.addChild(sp);
      return sp;
    };

    // Slot 0: GROUND_DECAL (directional scorch trail + directional lava fissure — NO circular foot seals)
    this.scorchWrap = new PIXI.Container();
    this.scorchWrap.alpha = 0;
    slotGround.addChild(this.scorchWrap);
    this.scorchSprite = makeSprite(this.scorchWrap, scorchTex, false, 0, 0.5);
    this.scorchSprite.alpha = 1;

    this.fissureWrap = new PIXI.Container();
    this.fissureWrap.alpha = 0;
    slotGround.addChild(this.fissureWrap);
    this.fissureSprite = makeSprite(this.fissureWrap, fissureTex, false, 0.5, 0.5);
    this.fissureGlowSprite = makeSprite(this.fissureWrap, fissureGlowTex, true, 0.5, 0.5);

    // Slot 1: REAR_VFX (depth-layered rear volcanic slabs behind target)
    for (let i = 0; i < this.slabCount; i++) {
      this.rearSlabs.push(makeSprite(slotRear, slabTex, false, 0.5, 0.85));
    }

    // Slot 2: FRONT_VFX (overhead blade, heat distortion halo, implosion embers/charcoal, pinning barbs,
    //                    plasma ribbon mesh, dash streaks, front volcanic slabs, baked impact burst slot)
    this.heatHaloSprite = makeSprite(slotFront, flareTex, true);
    this.bladeTelegraphSprite = makeSprite(slotFront, bladeTex, false);
    for (let i = 0; i < this.implosionCount; i++) {
      this.implosionEmbers.push(makeSprite(slotFront, emberTex, true));
      this.implosionCharcoal.push(makeSprite(slotFront, charcoalTex, false));
    }
    for (let i = 0; i < this.pinBarbCount; i++) {
      this.pinBarbs.push(makeSprite(slotFront, barbTex, true));
    }

    // Preallocated Pixi v7/v8 MeshSimple / SimpleMesh for the plasma ribbon
    const mesh = v8
      ? new (PIXI as any).MeshSimple({
        texture: ribbonTex,
        vertices: this.ribbon.vertices,
        uvs: this.ribbon.uvs,
        indices: this.ribbon.indices,
        topology: 'triangle-list',
      })
      : new (PIXI as any).SimpleMesh(
        ribbonTex,
        this.ribbon.vertices,
        this.ribbon.uvs,
        this.ribbon.indices,
        (PIXI as any).DRAW_MODES?.TRIANGLES ?? 4,
      );
    if (v8) mesh.autoUpdate = false;
    mesh.alpha = 0;
    mesh.blendMode = (v8 ? 'add' : 1) as any;
    slotFront.addChild(mesh);
    this.plasmaMesh = mesh;
    this.plasmaPosBuf = mesh.geometry?.getBuffer?.(v8 ? 'aPosition' : 'aVertexPosition') ?? null;

    for (let i = 0; i < this.streakCount; i++) {
      this.dashStreaks.push(makeSprite(slotFront, streakTex, true));
    }
    this.bladeDashSprite = makeSprite(slotFront, bladeTex, true);
    for (let i = 0; i < this.slabCount; i++) {
      this.frontSlabs.push(makeSprite(slotFront, slabTex, false, 0.5, 0.85));
    }
    this.impactBurstSprite = makeSprite(slotFront, impactTex, true);

    // Slot 3: BODY_RESIDUAL (incandescent burn residual on target chest)
    this.bodyResidualSprite = makeSprite(slotResidual, flareTex, true);

    // Slot 4: DEBRIS_OVERLAY (SoA ballistic volcanic rock chunks)
    for (let i = 0; i < this.debrisCount; i++) {
      this.debrisSprites.push(makeSprite(slotDebris, charcoalTex, false));
    }

    this.setLayerMask(options.layerMask ?? V23_LAYER_MASK_ALL);
    this.restart();
  }

  /** Active 5-bit V23 layer mask (0x00..0x1F). */
  get layerMask(): number {
    return this.mask;
  }

  /** Updates the active V23 layer mask via zero-GC alpha-gating across all 5 slot containers. */
  setLayerMask(mask: number): void {
    const normalized = normalizeV23LayerMask(mask);
    this.mask = normalized;
    for (let r = 0; r < 5; r++) {
      this.layerContainers[r].alpha = (normalized & (1 << r)) !== 0 ? 1 : 0;
    }
  }

  /** True during the heavy hit-stop freeze window [impactMs, impactMs + hitStopMs). */
  get frozen(): boolean {
    const t = this.clk[0];
    return !this.dead && this.hitStopMs > 0 && t >= this.impactMs && t < this.impactMs + this.hitStopMs;
  }

  /** Returns the beat index (0..3) for a given cast time in ms. */
  beatAt(tMs: number): number {
    const tl = this.timeline;
    if (tMs < tl[1]) return 0;
    if (tMs < tl[2]) return 1;
    if (tMs < tl[3]) return 2;
    return 3;
  }

  /** Resets all state and hides every pooled display node with zero allocations. */
  restart(): void {
    if (this.dead) return;
    this.clk.fill(0);
    this.shake[0] = 0;
    this.shake[1] = 0;
    this.beatIdx = -1;
    this.impacted = false;
    this.released = false;
    this.debrisTriggered = false;
    this.finished = false;
    this.implosion.reset();
    this.ribbon.reset();
    this.fissureSlabs.reset();
    this.debris.reset();
    this.hideAll();
  }

  private hideAll(): void {
    this.scorchWrap.alpha = 0;
    this.fissureWrap.alpha = 0;
    this.bladeTelegraphSprite.alpha = 0;
    this.heatHaloSprite.alpha = 0;
    this.bladeDashSprite.alpha = 0;
    this.impactBurstSprite.alpha = 0;
    this.bodyResidualSprite.alpha = 0;
    this.plasmaMesh.alpha = 0;
    for (let i = 0; i < this.implosionEmbers.length; i++) {
      this.implosionEmbers[i].alpha = 0;
      this.implosionCharcoal[i].alpha = 0;
    }
    for (let i = 0; i < this.pinBarbs.length; i++) this.pinBarbs[i].alpha = 0;
    for (let i = 0; i < this.dashStreaks.length; i++) this.dashStreaks[i].alpha = 0;
    for (let i = 0; i < this.rearSlabs.length; i++) {
      this.rearSlabs[i].alpha = 0;
      this.frontSlabs[i].alpha = 0;
    }
    for (let i = 0; i < this.debrisSprites.length; i++) this.debrisSprites[i].alpha = 0;
    this.implosionShown = 0;
    this.barbShown = 0;
    this.streakShown = 0;
    this.slabShown = 0;
    this.debrisShown = 0;
  }

  private emit(type: XichViemEventType, beat: number, tMs: number): void {
    if (!this.onEvent || this.dead) return;
    const ev = this.ev;
    ev.type = type;
    ev.beat = beat;
    ev.tMs = tMs;
    ev.x = this.ix;
    ev.y = this.iy;
    this.onEvent(ev);
  }

  /**
   * Advances the cast to `tMs` (frame-rate independent). Kept tiny so V8 inlines it into callers without boxing `tMs`.
   */
  update(tMs: number): boolean {
    this.now[0] = tMs;
    return this.advance();
  }

  /** Zero-GC per-frame entry point reading cast time from `this.now[0]`. */
  advance(): boolean {
    if (this.dead || this.finished) return false;
    const tMs = this.now[0];
    const prev = this.clk[0];
    this.clk[1] = prev;
    this.clk[0] = tMs;
    if (tMs > prev) this.clk[2] = tMs - prev;
    else this.clk[2] = 0;

    const tl = this.timeline;
    const impactMs = this.impactMs;
    const hitStopMs = this.hitStopMs;
    const releaseMs = impactMs + hitStopMs;

    // Visual time freezes at impactMs during [impactMs, releaseMs) (hit-stop accumulator invariant I5).
    // Written via branches (no Smi/Float64 ternary Phi) so V8 keeps all clock slots unboxed.
    if (hitStopMs > 0 && tMs >= impactMs && tMs < releaseMs) {
      this.clk[3] = impactMs;
    } else if (tMs >= releaseMs) {
      this.clk[3] = tMs - hitStopMs;
    } else {
      this.clk[3] = tMs;
    }
    this.clk[4] = tMs - impactMs;
    this.clk[5] = tMs - releaseMs;

    // Deterministic chronological event order even when a single step crosses multiple boundaries:
    // beat:0 -> beat:1 -> beat:2 -> impact:2 -> release:2 -> beat:3 -> end:3
    const b = tMs >= tl[3] ? 3 : tMs >= tl[2] ? 2 : tMs >= tl[1] ? 1 : 0;
    const preAftermath = b < 2 ? b : 2;
    while (this.beatIdx < preAftermath && !this.dead) {
      this.beatIdx++;
      this.emit('beat', this.beatIdx, tl[this.beatIdx]);
      if (this.dead) return false;
    }
    if (!this.impacted && tMs >= impactMs) {
      this.impacted = true;
      this.emit('impact', 2, impactMs);
      if (this.dead) return false;
    }
    if (!this.released && tMs >= releaseMs) {
      this.released = true;
      this.emit('release', 2, releaseMs);
      if (this.dead) return false;
    }
    while (this.beatIdx < b && !this.dead) {
      this.beatIdx++;
      this.emit('beat', this.beatIdx, tl[this.beatIdx]);
      if (this.dead) return false;
    }

    if (tMs >= this.durationMs) {
      this.finished = true;
      this.shake[0] = 0;
      this.shake[1] = 0;
      this.hideAll();
      this.emit('end', 3, this.durationMs);
      return false;
    }

    this.updateShake();
    this.renderTelegraph();
    this.renderDashSlash();
    this.renderFissureAndImpact();
    this.renderBodyResidual();
    this.renderDebris();
    return !this.dead;
  }

  private updateShake(): void {
    const postRel = this.clk[5];
    if (this.frozen || postRel < 0 || postRel >= this.shakeDurationMs || this.shakeIntensity <= 0) {
      this.shake[0] = 0;
      this.shake[1] = 0;
      return;
    }
    const u = postRel / this.shakeDurationMs;
    const decay = this.shakeDecayKind === 0
      ? (1 - u)
      : this.shakeDecayKind === 1
        ? (1 - u) * (1 - u)
        : Math.exp(-4 * u);
    const wave = Math.sin(postRel * 0.001 * TAU * this.shakeFreqHz);
    const amp = this.shakeIntensity * decay * wave;
    this.shake[0] = this.shakeVecX * amp;
    this.shake[1] = this.shakeVecY * amp;
  }

  private renderTelegraph(): void {
    const vMs = this.clk[3];
    const post = this.clk[4];
    const postRel = this.clk[5];
    const dashStart = this.timeline[1];
    const handX = this.cx;
    const handY = this.cy - 44 * this.k;

    // Optional directional ground scorch (only when scorchLengthScale > 0; never circular)
    const scorchEnd = this.impactMs + this.hitStopMs + 220;
    if (this.scorchLengthScale > 0 && (this.mask & V23_LAYER_SLOT_BIT.GROUND_DECAL) !== 0 && vMs >= 0 && vMs <= scorchEnd) {
      const worldDx = this.ix - this.cx;
      const worldDy = (this.iy - this.cy) / this.squash;
      const worldLen = Math.sqrt(worldDx * worldDx + worldDy * worldDy) || 1;
      const growRaw = vMs / Math.max(1, dashStart * 0.85);
      const growC = growRaw > 1 ? 1 : growRaw;
      const gk = 1 - growC;
      const growEase = 1 - gk * gk * gk;
      const fadeOut = post >= 0 ? Math.max(0, 1 - postRel / 220) : 1;
      const sLen = ((worldLen * this.scorchLengthScale) / this.scorchTexW) * (0.25 + 0.78 * growEase);
      const sWid = (0.42 + 0.36 * growEase) * this.k;
      this.scorchWrap.position.set(
        QP[(((this.cx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((this.cy - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      this.scorchWrap.scale.set(
        QS[((1 * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((this.squash * QS_RES + 0.5) | 0) & QS_MASK],
      );
      this.scorchWrap.alpha = QA[((fadeOut * 0.94 * QA_RES + 0.5) | 0) & QA_MASK];
      this.scorchSprite.rotation = QR[((this.worldHeading * QR_RES + 0.5) | 0) & QR_MASK];
      this.scorchSprite.scale.set(
        QS[((sLen * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((sWid * QS_RES + 0.5) | 0) & QS_MASK],
      );
    } else {
      this.scorchWrap.alpha = 0;
    }

    // Overhead superheated blade raise + 64 Hz vibration + compressed air/heat distortion cue
    const uRaw = vMs / Math.max(1, dashStart);
    const u = uRaw < 0 ? 0 : uRaw > 1 ? 1 : uRaw;
    const uk = 1 - u;
    const raiseEase = 1 - uk * uk * uk;
    const raisedY = handY - this.overheadRaisePx;
    const bladeAnchorX = handX + (this.ix - handX) * (this.overheadRaisePx > 0 ? 0.16 * raiseEase : 0);
    const bladeAnchorY = handY + (raisedY - handY) * raiseEase;

    if (vMs >= 0 && vMs <= dashStart + 20) {
      const vib = Math.sin(vMs * 0.001 * TAU * this.bladeVibrationHz) * (1.2 + 3.4 * u) * this.k;
      let bladeAng: number;
      if (this.overheadRaisePx > 0) {
        const facingRight = this.ix >= handX;
        const startAng = facingRight ? -0.35 : -Math.PI + 0.35;
        const cockedAng = facingRight ? -Math.PI * 0.64 : -Math.PI * 0.36;
        bladeAng = startAng + (cockedAng - startAng) * raiseEase;
      } else {
        bladeAng = Math.atan2(this.iy - 44 * this.k - handY, this.ix - handX);
      }
      const nx = -Math.sin(bladeAng), ny = Math.cos(bladeAng);
      const bx = bladeAnchorX + nx * vib;
      const by = bladeAnchorY + ny * vib;
      const sx = (0.54 + 0.72 * u * u) * this.k;
      const sy = (0.56 + 0.52 * u) * this.k;
      const ba = (u < 0.12 ? u / 0.12 : 1) * (uRaw > 1 ? 1 - (vMs - dashStart) / 20 : 1);
      const sp = this.bladeTelegraphSprite;
      sp.position.set(QP[(((bx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((by - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((bladeAng * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[((sx * QS_RES + 0.5) | 0) & QS_MASK], QS[((sy * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((Math.max(0, ba) * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.bladeTelegraphSprite.alpha = 0;
    }

    if (this.overheadRaisePx > 0 && vMs >= 0 && vMs < dashStart) {
      const shimmer = Math.sin(vMs * 0.052);
      const baseScale = (0.30 + 0.24 * u * u) * (this.heatDistortionRadiusPx / Math.max(1, 68 * this.k)) * this.k;
      const ha = (u < 0.15 ? u / 0.15 : 1) * (0.28 + 0.44 * u * u);
      const hs = this.heatHaloSprite;
      hs.position.set(
        QP[(((bladeAnchorX - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((bladeAnchorY - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      hs.rotation = QR[((vMs * 0.0055 * QR_RES + 0.5) | 0) & QR_MASK];
      hs.scale.set(
        QS[((baseScale * (1 + 0.16 * shimmer) * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((baseScale * (1 - 0.16 * shimmer) * QS_RES + 0.5) | 0) & QS_MASK],
      );
      hs.alpha = QA[((ha * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.heatHaloSprite.alpha = 0;
    }

    // Implosion particles & directional pinning barbs
    const P = this.implosion.params;
    P[0] = bladeAnchorX; P[1] = bladeAnchorY;
    P[2] = this.ix; P[3] = this.iy - 44 * this.k;
    P[4] = this.squash; P[5] = vMs; P[6] = dashStart; P[7] = this.implosionRadius; P[8] = this.seed;
    this.implosion.evaluate(this.implosionCount, this.pinBarbCount);

    const pd = this.implosion.particleData;
    const pCount = this.implosion.particleCount;
    for (let i = 0; i < pCount; i++) {
      const o = i * XV_IMPLOSION_FLOATS;
      const px = QP[(((pd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const py = QP[(((pd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const rr = QR[((pd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      const sx = QS[((pd[o + 3] * this.k * QS_RES + 0.5) | 0) & QS_MASK];
      const sy = QS[((pd[o + 4] * this.k * QS_RES + 0.5) | 0) & QS_MASK];
      const al = QA[((pd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
      if (pd[o + 6] === 0) {
        const es = this.implosionEmbers[i];
        es.position.set(px, py); es.rotation = rr; es.scale.set(sx, sy); es.alpha = al;
        this.implosionCharcoal[i].alpha = 0;
      } else {
        const cs = this.implosionCharcoal[i];
        cs.position.set(px, py); cs.rotation = rr; cs.scale.set(sx, sy); cs.alpha = al;
        this.implosionEmbers[i].alpha = 0;
      }
    }
    for (let i = pCount; i < this.implosionShown; i++) {
      this.implosionEmbers[i].alpha = 0;
      this.implosionCharcoal[i].alpha = 0;
    }
    this.implosionShown = pCount;

    const bd = this.implosion.barbData;
    const bCount = this.implosion.barbCount;
    for (let i = 0; i < bCount; i++) {
      const o = i * XV_PIN_BARB_FLOATS;
      const sp = this.pinBarbs[i];
      sp.position.set(
        QP[(((bd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((bd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      sp.rotation = QR[((bd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(
        QS[((bd[o + 3] * this.k * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((bd[o + 4] * this.k * QS_RES + 0.5) | 0) & QS_MASK],
      );
      sp.alpha = QA[((bd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = bCount; i < this.barbShown; i++) this.pinBarbs[i].alpha = 0;
    this.barbShown = bCount;
  }

  private renderDashSlash(): void {
    const vMs = this.clk[3];
    const dashStart = this.timeline[1];
    const dashDur = Math.max(1, this.timeline[2] - dashStart);
    const handX = this.cx;
    const handY = this.cy - 44 * this.k;

    const P = this.ribbon.params;
    if (this.verticalOverhead) {
      P[0] = handX + (this.ix - handX) * 0.16;
      P[1] = handY - this.overheadRaisePx;
      P[2] = this.ix;
      P[3] = this.iy;
    } else {
      P[0] = handX;
      P[1] = handY;
      P[2] = this.ix;
      P[3] = this.iy - 44 * this.k;
    }
    P[4] = this.squash;
    P[5] = vMs - dashStart;
    P[6] = dashDur;
    P[7] = this.ribbonWidthPx;
    P[8] = this.arcCurvePx;
    P[9] = this.overshootPx;
    P[10] = this.verticalOverhead ? 1 : 0;
    this.ribbon.evaluate(this.streakCount);

    if (this.ribbon.ribbonAlpha > 0.005) {
      this.plasmaPosBuf?.update?.();
      this.plasmaMesh.alpha = QA[((this.ribbon.ribbonAlpha * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.plasmaMesh.alpha = 0;
    }

    const bs = this.ribbon.bladeState;
    const bSp = this.bladeDashSprite;
    if (bs[5] > 0.005) {
      bSp.position.set(
        QP[(((bs[0] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((bs[1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      bSp.rotation = QR[((bs[2] * QR_RES + 0.5) | 0) & QR_MASK];
      bSp.scale.set(
        QS[((bs[3] * this.k * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((bs[4] * this.k * QS_RES + 0.5) | 0) & QS_MASK],
      );
      bSp.alpha = QA[((bs[5] * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      bSp.alpha = 0;
    }

    const sd = this.ribbon.streakData;
    const sc = this.ribbon.streakCount;
    const sw = this.streakTexW, sh = this.streakTexH;
    for (let i = 0; i < sc; i++) {
      const sp = this.dashStreaks[i];
      const o = i * XV_STREAK_FLOATS;
      const x0 = sd[o], y0 = sd[o + 1], x1 = sd[o + 2], y1 = sd[o + 3], w = sd[o + 4], a = sd[o + 5];
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.sqrt(dx * dx + dy * dy) + 10 * this.k;
      const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5, rot = Math.atan2(dy, dx);
      sp.position.set(QP[(((mx - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK], QP[(((my - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK]);
      sp.rotation = QR[((rot * QR_RES + 0.5) | 0) & QR_MASK];
      sp.scale.set(QS[(((len / sw) * QS_RES + 0.5) | 0) & QS_MASK], QS[(((w / sh) * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((a * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = sc; i < this.streakShown; i++) this.dashStreaks[i].alpha = 0;
    this.streakShown = sc;
  }

  private renderFissureAndImpact(): void {
    const tMs = this.clk[0];
    const vMs = this.clk[3];
    const post = this.clk[4];
    const postRel = this.clk[5] > 0 ? this.clk[5] : 0;
    // Freeze impact-relative visual clock at 0 during hit-stop [impactMs, releaseMs), then advance post-release.
    const vPost = post >= 0 ? (vMs - this.impactMs) : post;
    const vSpan = Math.max(1, this.durationMs - this.impactMs - this.hitStopMs);

    // Directional lava fissure (Slot 0: GROUND_DECAL)
    if (post >= 0 && tMs < this.durationMs) {
      let gb = (vPost + postRel) / 100;
      gb = (gb < 0 ? 0 : gb > 1 ? 1 : gb) - 1;
      const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
      const remain = 1 - vPost / vSpan;
      const fade = remain < 0.28 ? remain / 0.28 : 1;
      const s = (0.48 + grow * 0.44) * this.fissureScale;
      this.fissureWrap.position.set(
        QP[(((this.ix - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((this.iy + 4 * this.k - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      this.fissureWrap.scale.set(
        QS[((s * QS_RES + 0.5) | 0) & QS_MASK],
        QS[((s * this.squash * QS_RES + 0.5) | 0) & QS_MASK],
      );
      this.fissureWrap.alpha = QA[((Math.max(0, fade) * QA_RES + 0.5) | 0) & QA_MASK];
      const rotBox = QR[((this.worldHeading * QR_RES + 0.5) | 0) & QR_MASK];
      this.fissureSprite.rotation = rotBox;
      this.fissureSprite.alpha = QA[((0.98 * QA_RES + 0.5) | 0) & QA_MASK];
      const magmaPulse = (0.42 + 0.30 * Math.exp(-postRel / 240)) * (0.9 + 0.1 * Math.sin(vMs * 0.028));
      this.fissureGlowSprite.rotation = rotBox;
      this.fissureGlowSprite.alpha = QA[((magmaPulse * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.fissureWrap.alpha = 0;
    }

    // Depth-layered volcanic slabs (REAR_VFX vs FRONT_VFX)
    const P = this.fissureSlabs.params;
    P[0] = this.ix; P[1] = this.iy; P[2] = this.worldHeading; P[3] = this.squash;
    P[4] = vPost; P[5] = postRel; P[6] = 600;
    P[7] = this.fissureLengthPx; P[8] = this.eruptionHeightPx; P[9] = this.seed;
    this.fissureSlabs.evaluate(this.slabCount);

    const sd = this.fissureSlabs.slabData;
    const sc = this.fissureSlabs.slabCount;
    for (let i = 0; i < sc; i++) {
      const o = i * XV_SLAB_FLOATS;
      const px = QP[(((sd[o] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const py = QP[(((sd[o + 1] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK];
      const rr = QR[((sd[o + 2] * QR_RES + 0.5) | 0) & QR_MASK];
      const sx = QS[((sd[o + 3] * this.k * QS_RES + 0.5) | 0) & QS_MASK];
      const sy = QS[((sd[o + 4] * this.k * QS_RES + 0.5) | 0) & QS_MASK];
      const al = QA[((sd[o + 5] * QA_RES + 0.5) | 0) & QA_MASK];
      if (sd[o + 6] === 0) {
        const rs = this.rearSlabs[i];
        rs.position.set(px, py); rs.rotation = rr; rs.scale.set(sx, sy); rs.alpha = al;
        this.frontSlabs[i].alpha = 0;
      } else {
        const fs = this.frontSlabs[i];
        fs.position.set(px, py); fs.rotation = rr; fs.scale.set(sx, sy); fs.alpha = al;
        this.rearSlabs[i].alpha = 0;
      }
    }
    for (let i = sc; i < this.slabShown; i++) {
      this.rearSlabs[i].alpha = 0;
      this.frontSlabs[i].alpha = 0;
    }
    this.slabShown = sc;

    // Baked impact slot (Slot 2: FRONT_VFX)
    const burstDur = 360;
    if (post >= 0 && vPost < burstDur) {
      const u = vPost / burstDur;
      const scB = (0.7 + 1.15 * Math.sqrt(u)) * this.k;
      const aB = this.frozen ? 1 : Math.max(0, 1 - u * u);
      const sp = this.impactBurstSprite;
      sp.position.set(
        QP[(((this.ix - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((this.iy - 36 * this.k - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      sp.scale.set(QS[((scB * QS_RES + 0.5) | 0) & QS_MASK], QS[((scB * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((aB * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.impactBurstSprite.alpha = 0;
    }
  }

  private renderBodyResidual(): void {
    const tMs = this.clk[0];
    const vMs = this.clk[3];
    const post = this.clk[4];
    if (post >= 0 && tMs < this.durationMs) {
      const vPost = vMs - this.impactMs;
      const vSpan = Math.max(1, this.durationMs - this.impactMs - this.hitStopMs);
      const u = vPost / vSpan;
      const a = (1 - u) * (0.68 + 0.22 * Math.sin(vMs * 0.042));
      const sc = (0.55 + 0.25 * (1 - u)) * this.k;
      const sp = this.bodyResidualSprite;
      sp.position.set(
        QP[(((this.ix - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((this.iy - 44 * this.k - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      sp.scale.set(QS[((sc * QS_RES + 0.5) | 0) & QS_MASK], QS[((sc * QS_RES + 0.5) | 0) & QS_MASK]);
      sp.alpha = QA[((Math.max(0, a) * QA_RES + 0.5) | 0) & QA_MASK];
    } else {
      this.bodyResidualSprite.alpha = 0;
    }
  }

  private renderDebris(): void {
    if (!this.debrisEnabled || this.debrisCount <= 0) return;
    const post = this.clk[4];
    if (post >= 0 && !this.debrisTriggered) {
      this.debrisTriggered = true;
      this.debris.restoreBurst();
    }
    if (this.debrisTriggered && !this.frozen) {
      this.debris.clock[0] = this.clk[2];
      this.debris.stepClock();
    }
    const n = this.debris.activeCount;
    const sx = this.debris.screenX, sy = this.debris.screenY, rot = this.debris.rot;
    const sc = this.debris.scale, al = this.debris.alpha;
    for (let i = 0; i < n; i++) {
      const sp = this.debrisSprites[i];
      sp.position.set(
        QP[(((sx[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
        QP[(((sy[i] - QP_MIN) * QP_RES + 0.5) | 0) & QP_MASK],
      );
      sp.rotation = QR[((rot[i] * QR_RES + 0.5) | 0) & QR_MASK];
      const s = QS[((sc[i] * this.k * QS_RES + 0.5) | 0) & QS_MASK];
      sp.scale.set(s, s);
      sp.alpha = QA[((al[i] * QA_RES + 0.5) | 0) & QA_MASK];
    }
    for (let i = n; i < this.debrisShown; i++) this.debrisSprites[i].alpha = 0;
    this.debrisShown = n;
  }

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    this.finished = true;
    this.shake[0] = 0;
    this.shake[1] = 0;
    this.plasmaMesh?.destroy?.();
    for (let r = 0; r < this.layerContainers.length; r++) {
      this.layerContainers[r].destroy({ children: true });
    }
    this.implosionEmbers.length = 0;
    this.implosionCharcoal.length = 0;
    this.pinBarbs.length = 0;
    this.dashStreaks.length = 0;
    this.rearSlabs.length = 0;
    this.frontSlabs.length = 0;
    this.debrisSprites.length = 0;
  }
}

/**
 * Computes the canonical A15 WebKit audio trigger schedule for Xích Viêm Đoạt Mệnh using sfx-pool's
 * `triggerAudioTimestampMs(impactVisualMs, syncAnchorMs, submitAfterOutputMs)` (default 19.44 ms).
 */
export function xichViemSfxEvents(
  skill: Pick<XichViemDoatMenh, 'impactMs' | 'audioSyncAnchorMs' | 'audioCueId'>,
  submitAfterOutputMs = INK_A15_SUBMIT_AFTER_OUTPUT_MS,
): XichViemSfxSchedule {
  return {
    impactVisualMs: skill.impactMs,
    syncAnchorMs: skill.audioSyncAnchorMs,
    syncOffsetMs: submitAfterOutputMs,
    triggerMs: triggerAudioTimestampMs(skill.impactMs, skill.audioSyncAnchorMs, submitAfterOutputMs),
    cueId: skill.audioCueId,
  };
}

/**
 * Loads an existing baked V23 atlas manifest (`<atlas>.atlas.json`, e.g. xich-viem-main-atlas.atlas.json) into
 * textures keyed by frame name. Gracefully returns `{}` if `optional` is true and the fetch fails.
 */
export async function loadXichViemAtlas(url: string, optional = false): Promise<Record<string, Texture>> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      if (optional) return {};
      throw Error(`${url}: HTTP ${res.status}`);
    }
    const manifest = await res.json();
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const sheet: Texture = await (PIXI as any).Assets.load(base + manifest.image);
    const out: Record<string, Texture> = {};
    for (const [name, f] of Object.entries<any>(manifest.frames ?? {})) {
      out[name] = frameTexture(sheet, f.frame.x, f.frame.y, f.frame.w, f.frame.h);
    }
    return out;
  } catch (err) {
    if (optional) return {};
    throw err;
  }
}
