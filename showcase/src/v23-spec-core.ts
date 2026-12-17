// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Generic, Pixi-free, zero-GC V23 SkillSpec v2 runtime evaluators for Showcase staged previews.
// Implements the open V23 contract: IsoDepthSandwichPool, CameraDirector, DynamicLightBuffer, ProceduralDebrisPool.

export type LayerSlot = 'GROUND_DECAL' | 'REAR_VFX' | 'FRONT_VFX' | 'BODY_RESIDUAL' | 'DEBRIS_OVERLAY';
export type StandardSocketName = 'socket_cast_hand' | 'socket_caster_root' | 'socket_target_impact' | 'socket_ground_zero';
export type EasingName = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeInCubic' | 'easeOutCubic' | 'easeOutBack' | 'steps';
export type LightDecayCurve = 'linear' | 'quadratic' | 'exponential' | 'pulse';

export interface TimelinePhase {
  name: string;
  startMs: number;
  durationMs: number;
  holdMs?: number;
  easing?: EasingName;
}

export interface EmitterSpec {
  id: string;
  layer: string;
  layerSlot?: LayerSlot;
  anchor?: string;
  maxParticles: number;
}

export interface MeshSliceSpec {
  id: string;
  layer: string;
  layerSlot?: LayerSlot;
  slices: number;
}

export interface DepthSandwichSlotSpec {
  id: string;
  slot: LayerSlot;
  socket: StandardSocketName;
  residualDurationMs?: number;
}

export interface CameraProfile {
  fov_zoom_timeline?: { timeMs: number; zoomPct: number; easing?: EasingName }[];
  shake_vector?: {
    pattern: 'vertical' | 'trajectory' | 'multi-directional';
    x: number;
    y: number;
    intensityPx: number;
    durationMs: number;
    frequencyHz?: number;
    decay?: 'linear' | 'quadratic' | 'exponential';
  };
  ambient_dim?: {
    factor: number;
    startMs?: number;
    fadeInMs: number;
    holdMs: number;
    fadeOutMs: number;
  };
  hit_stop_ms?: number;
}

export interface LightEmitterSpec {
  id: string;
  socket: StandardSocketName;
  radiusPx: number;
  intensity: number;
  color: [number, number, number];
  startMs: number;
  durationMs: number;
  decay: LightDecayCurve;
  bufferScale: number;
}

export interface UvTile {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface ProceduralDebrisSpec {
  enabled: boolean;
  microAtlasId: string;
  maxParticles: number;
  kind: 'rock' | 'ice_shard' | 'leaf' | 'ember' | 'custom';
  layerSlot: LayerSlot;
  gravityPxS2: number;
  drag: number;
  restitution: number;
  lifetimeMs: { min: number; max: number };
  uvTiles: UvTile[];
}

export interface OrbitalArrayChoreography {
  kind: 'orbital-barrage-shatter';
  formation: {
    swordCount: number;
    radiusX: number;
    radiusY: number;
    altitudePx: number;
    orbitSpeedRadS: number;
    ribbonSegments: number;
  };
  barrage: {
    projectileCount: number;
    spanPx: number;
    staggerMs: number;
    flightMs: number;
  };
  shatter: {
    spireCount: number;
    spireRadiusPx: number;
    frostMoteCount: number;
    fractureScale: number;
  };
}

export interface ThermobaricDashSlashChoreography {
  kind: 'thermobaric-dash-slash';
  telegraph: {
    implosionCount: number;
    implosionRadiusPx: number;
    scorchLengthScale: number;
    bladeVibrationHz: number;
    pinBarbCount: number;
    overheadRaisePx?: number;
    heatDistortionRadiusPx?: number;
  };
  dashSlash: {
    ribbonSegments: number;
    ribbonWidthPx: number;
    arcCurvePx: number;
    overshootPx: number;
    streakCount: number;
    verticalOverhead?: boolean;
  };
  fissure: {
    slabCount: number;
    fissureLengthPx: number;
    fissureScale: number;
    eruptionHeightPx: number;
  };
}

export type SkillChoreography = { kind: 'single-strike' } | OrbitalArrayChoreography | ThermobaricDashSlashChoreography;

export interface SkillSpecV2 {
  id: string;
  name: string;
  version: string;
  category: string;
  palette: { core: string; main: string; dark: string; scorch: string; accent?: string };
  projection: { kind: string; yCompression: number; pitchDeg: number; yawDeg: number };
  timeline: TimelinePhase[];
  hitStop: { weight: string; durationMs: number; accumulator: boolean };
  emitters: EmitterSpec[];
  meshSlices?: MeshSliceSpec[];
  choreography?: SkillChoreography;
  vram?: { budgetBytes: number; atlases: { id: string; width: number; height: number; format: string; mipmaps: boolean }[] };
  depthSandwich?: {
    isoSort: { tileWidth: number; tileHeight: number; poolCapacity: number };
    slots: DepthSandwichSlotSpec[];
  };
  cameraProfile?: CameraProfile;
  lightEmitters?: LightEmitterSpec[];
  sockets?: Partial<Record<StandardSocketName, string>>;
  proceduralDebris?: ProceduralDebrisSpec;
  lifecycle?: SpecLifecycle;
}

/** Subset of the factory four-phase lifecycle the preview reads: the impact beat and its SFX sync anchor. */
export interface SpecLifecycle {
  fps?: number;
  impact: {
    impactFrame: number;
    impactMs?: number;
    hitStopMs?: number;
    audio?: { syncAnchorMs: number; syncOffsetMs?: number; cueId?: string };
  };
}

/** A15 WebKit audio sync offset (factory FOUR_PHASE_AUDIO_SYNC_OFFSET_MS). */
export const V23_AUDIO_SYNC_OFFSET_MS = 19.44;

/** trigger_audio_timestamp = visual_event_time_ms - sfx.sync_anchor_ms + syncOffsetMs (default 19.44 ms). */
export function computeAudioTriggerMs(spec: SkillSpecV2, fallbackImpactMs: number): number | undefined {
  const impact = spec.lifecycle?.impact;
  const audio = impact?.audio;
  if (!impact || !audio) return undefined;
  const fps = spec.lifecycle?.fps ?? 60;
  const visualMs = impact.impactMs ?? (Number.isFinite(impact.impactFrame) ? (impact.impactFrame * 1000) / fps : fallbackImpactMs);
  return visualMs - audio.syncAnchorMs + (audio.syncOffsetMs ?? V23_AUDIO_SYNC_OFFSET_MS);
}

export interface SpecTiming {
  totalDurationMs: number;
  impactMs: number;
  hitStopMs: number;
  telegraphEndMs: number;
  descentStartMs: number;
  descentDurationMs: number;
  impactDurationMs: number;
  residualStartMs: number;
  residualDurationMs: number;
}

export const V23_ISO_TILE_WIDTH_PX = 64 as const;
export const V23_ISO_TILE_HEIGHT_PX = 32 as const;
export const V23_ISO_GROUND_SQUASH = 0.57735 as const;
export const V23_AMBIENT_LIGHT_BUFFER_SCALE = 0.25 as const;
export const V23_LIGHT_STRIDE_FLOATS = 8 as const;

export const LayerSlotRank = {
  GROUND_DECAL: 0,
  REAR_VFX: 1,
  FRONT_VFX: 2,
  BODY_RESIDUAL: 3,
  DEBRIS_OVERLAY: 4,
} as const;

export function layerSlotToRank(slot: LayerSlot): number {
  switch (slot) {
    case 'GROUND_DECAL': return LayerSlotRank.GROUND_DECAL;
    case 'REAR_VFX': return LayerSlotRank.REAR_VFX;
    case 'FRONT_VFX': return LayerSlotRank.FRONT_VFX;
    case 'BODY_RESIDUAL': return LayerSlotRank.BODY_RESIDUAL;
    case 'DEBRIS_OVERLAY': return LayerSlotRank.DEBRIS_OVERLAY;
  }
}

export function isoDepthSortKey(worldX: number, worldY: number, slotRank: number, tileW: number = V23_ISO_TILE_WIDTH_PX, tileH: number = V23_ISO_TILE_HEIGHT_PX): number {
  if (slotRank === LayerSlotRank.GROUND_DECAL) {
    return -1e9 + Math.floor(worldY / tileH) * 1024 + Math.floor(worldX / tileW);
  }
  const tileY = Math.floor(worldY / tileH);
  const tileX = Math.floor(worldX / tileW);
  return (tileY * 4096 + tileX) * 8 + slotRank;
}

export class IsoDepthSandwichPool {
  readonly capacity: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly posX: Float32Array;
  readonly posY: Float32Array;
  readonly posZ: Float32Array;
  readonly slotRank: Uint8Array;
  readonly alpha: Float32Array;
  readonly sortKey: Float64Array;
  readonly sortedIndices: Uint32Array;
  readonly active: Uint8Array;
  private readonly freeStack: Uint32Array;
  private freeTop: number;
  activeCount = 0;

  constructor(capacity = 256, tileWidth: number = V23_ISO_TILE_WIDTH_PX, tileHeight: number = V23_ISO_TILE_HEIGHT_PX) {
    this.capacity = capacity;
    this.tileWidth = tileWidth;
    this.tileHeight = tileHeight;
    this.posX = new Float32Array(capacity);
    this.posY = new Float32Array(capacity);
    this.posZ = new Float32Array(capacity);
    this.slotRank = new Uint8Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.sortKey = new Float64Array(capacity);
    this.sortedIndices = new Uint32Array(capacity);
    this.active = new Uint8Array(capacity);
    this.freeStack = new Uint32Array(capacity);
    this.freeTop = capacity;
    for (let i = 0; i < capacity; i++) this.freeStack[i] = capacity - 1 - i;
  }

  /** {@link acquire} at the (x, y) pair `positions[offset]`: integer arguments only, so per-frame calls box nothing. */
  acquireAt(positions: Float32Array, offset: number, worldZ: number, slotRank: number): number {
    if (this.freeTop === 0) return -1;
    const worldX = positions[offset], worldY = positions[offset + 1];
    const idx = this.freeStack[--this.freeTop];
    this.posX[idx] = worldX;
    this.posY[idx] = worldY;
    this.posZ[idx] = worldZ;
    this.slotRank[idx] = slotRank;
    this.alpha[idx] = 1;
    this.active[idx] = 1;
    const tileY = Math.floor(worldY / this.tileHeight);
    const tileX = Math.floor(worldX / this.tileWidth);
    this.sortKey[idx] = slotRank === LayerSlotRank.GROUND_DECAL
      ? -1e9 + tileY * 1024 + tileX
      : (tileY * 4096 + tileX) * 8 + slotRank;
    this.sortedIndices[this.activeCount++] = idx;
    return idx;
  }

  acquire(worldX: number, worldY: number, worldZ: number, slotRank: number): number {
    if (this.freeTop === 0) return -1;
    const idx = this.freeStack[--this.freeTop];
    this.posX[idx] = worldX;
    this.posY[idx] = worldY;
    this.posZ[idx] = worldZ;
    this.slotRank[idx] = slotRank;
    this.alpha[idx] = 1;
    this.active[idx] = 1;
    const tileY = Math.floor(worldY / this.tileHeight);
    const tileX = Math.floor(worldX / this.tileWidth);
    this.sortKey[idx] = slotRank === LayerSlotRank.GROUND_DECAL
      ? -1e9 + tileY * 1024 + tileX
      : (tileY * 4096 + tileX) * 8 + slotRank;
    this.sortedIndices[this.activeCount++] = idx;
    return idx;
  }

  update(handle: number, worldX: number, worldY: number, worldZ: number): void {
    if (handle < 0 || handle >= this.capacity || this.active[handle] === 0) return;
    this.posX[handle] = worldX;
    this.posY[handle] = worldY;
    this.posZ[handle] = worldZ;
    this.sortKey[handle] = isoDepthSortKey(worldX, worldY, this.slotRank[handle], this.tileWidth, this.tileHeight);
  }

  release(handle: number): void {
    if (handle < 0 || handle >= this.capacity || this.active[handle] === 0) return;
    this.active[handle] = 0;
    this.alpha[handle] = 0;
    this.freeStack[this.freeTop++] = handle;
    const count = this.activeCount;
    for (let i = 0; i < count; i++) {
      if (this.sortedIndices[i] === handle) {
        this.sortedIndices[i] = this.sortedIndices[count - 1];
        this.activeCount = count - 1;
        break;
      }
    }
  }

  sort(): number {
    const indices = this.sortedIndices;
    const keys = this.sortKey;
    const n = this.activeCount;
    for (let i = 1; i < n; i++) {
      const idx = indices[i];
      const key = keys[idx];
      let j = i - 1;
      while (j >= 0 && keys[indices[j]] > key) {
        indices[j + 1] = indices[j];
        j--;
      }
      indices[j + 1] = idx;
    }
    return n;
  }

  reset(): void {
    this.active.fill(0);
    this.alpha.fill(0);
    this.activeCount = 0;
    this.freeTop = this.capacity;
    for (let i = 0; i < this.capacity; i++) this.freeStack[i] = this.capacity - 1 - i;
  }
}

export const CameraDirectorField = {
  ZoomPct: 0,
  ShakeOffsetX: 1,
  ShakeOffsetY: 2,
  AmbientDimFactor: 3,
  HitStopMs: 4,
  HitStopActive: 5,
} as const;

export const CAMERA_DIRECTOR_STATE_FLOATS = 6 as const;

export function createCameraDirectorState(): Float32Array {
  const out = new Float32Array(CAMERA_DIRECTOR_STATE_FLOATS);
  out[CameraDirectorField.ZoomPct] = 100;
  out[CameraDirectorField.AmbientDimFactor] = 1;
  return out;
}

const easingScratch = new Float64Array(1);

export function applyEasing(t: number, easing: EasingName | undefined): number {
  easingScratch[0] = t;
  applyEasingIo(easingScratch, easing);
  return easingScratch[0];
}

/** {@link applyEasing} in place on io[0]: per-frame callers pass and receive no boxed double. */
export function applyEasingIo(io: Float64Array, easing: EasingName | undefined): void {
  const t = io[0];
  const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
  switch (easing) {
    case 'easeIn': io[0] = u * u; break;
    case 'easeOut': io[0] = 1 - (1 - u) * (1 - u); break;
    case 'easeInOut': io[0] = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u); break;
    case 'easeInCubic': io[0] = u * u * u; break;
    case 'easeOutCubic': { const k = 1 - u; io[0] = 1 - k * k * k; break; }
    case 'easeOutBack': { const c1 = 1.70158; const c3 = c1 + 1; const k = u - 1; io[0] = 1 + c3 * k * k * k + c1 * k * k; break; }
    case 'steps': io[0] = u < 1 ? 0 : 1; break;
    default: io[0] = u;
  }
}

/** Inputs of {@link evaluateCameraDirectorFrame}: [elapsedMs, impactMs, trajectoryAngleRad]. */
export const CAMERA_CLOCK_FLOATS = 3 as const;
const cameraClockScratch = new Float64Array(CAMERA_CLOCK_FLOATS);
const cameraEaseScratch = new Float64Array(1);

export function evaluateCameraDirector(
  profile: CameraProfile | undefined,
  elapsedMs: number,
  impactMs: number,
  trajectoryAngleRad: number,
  out: Float32Array,
): Float32Array {
  cameraClockScratch[0] = elapsedMs;
  cameraClockScratch[1] = impactMs;
  cameraClockScratch[2] = trajectoryAngleRad;
  return evaluateCameraDirectorFrame(profile, cameraClockScratch, out);
}

/**
 * Per-frame form of {@link evaluateCameraDirector}: its doubles arrive in a typed array, so a caller's optimized code
 * passes no boxed number across the (not inlined) call.
 */
export function evaluateCameraDirectorFrame(profile: CameraProfile | undefined, clock: Float64Array, out: Float32Array): Float32Array {
  const elapsedMs = clock[0], impactMs = clock[1], trajectoryAngleRad = clock[2];
  if (!profile) {
    out[CameraDirectorField.ZoomPct] = 100;
    out[CameraDirectorField.ShakeOffsetX] = 0;
    out[CameraDirectorField.ShakeOffsetY] = 0;
    out[CameraDirectorField.AmbientDimFactor] = 1;
    out[CameraDirectorField.HitStopMs] = 0;
    out[CameraDirectorField.HitStopActive] = 0;
    return out;
  }
  const hitStopMs = profile.hit_stop_ms ?? 0;
  const hitStopActive = hitStopMs > 0 && elapsedMs >= impactMs && elapsedMs < impactMs + hitStopMs ? 1 : 0;
  out[CameraDirectorField.HitStopMs] = hitStopMs;
  out[CameraDirectorField.HitStopActive] = hitStopActive;

  const zoomMs = hitStopActive ? impactMs : elapsedMs;
  out[CameraDirectorField.ZoomPct] = 100; // each branch writes the slot: a merged local would box the eased value
  const timeline = profile.fov_zoom_timeline;
  if (timeline && timeline.length > 0) {
    const first = timeline[0];
    const last = timeline[timeline.length - 1];
    if (zoomMs <= first.timeMs) out[CameraDirectorField.ZoomPct] = first.zoomPct;
    else if (zoomMs >= last.timeMs) out[CameraDirectorField.ZoomPct] = last.zoomPct;
    else {
      for (let i = 0; i < timeline.length - 1; i++) {
        const a = timeline[i], b = timeline[i + 1];
        if (zoomMs >= a.timeMs && zoomMs <= b.timeMs) {
          const span = b.timeMs - a.timeMs;
          if (span > 0) {
            cameraEaseScratch[0] = (zoomMs - a.timeMs) / span;
            applyEasingIo(cameraEaseScratch, b.easing);
            out[CameraDirectorField.ZoomPct] = a.zoomPct + (b.zoomPct - a.zoomPct) * cameraEaseScratch[0];
          } else {
            out[CameraDirectorField.ZoomPct] = b.zoomPct;
          }
          break;
        }
      }
    }
  }

  out[CameraDirectorField.ShakeOffsetX] = 0;
  out[CameraDirectorField.ShakeOffsetY] = 0;
  const sv = profile.shake_vector;
  if (sv && sv.intensityPx > 0 && sv.durationMs > 0) {
    const shakeElapsed = elapsedMs - (impactMs + hitStopMs);
    if (shakeElapsed >= 0 && shakeElapsed < sv.durationMs) {
      const u = shakeElapsed / sv.durationMs;
      const inv = 1 - (u <= 0 ? 0 : u >= 1 ? 1 : u);
      const decay = sv.decay === 'linear' ? inv : sv.decay === 'exponential' ? Math.exp(-4.5 * u) * (u < 1 ? 1 : 0) : inv * inv;
      const env = decay * sv.intensityPx;
      const freq = sv.frequencyHz ?? 32;
      const phase = (shakeElapsed * 0.001) * freq * Math.PI * 2;
      if (sv.pattern === 'vertical') {
        out[CameraDirectorField.ShakeOffsetY] = Math.sin(phase) * env * (sv.y >= 0 ? 1 : -1);
      } else if (sv.pattern === 'trajectory') {
        const cosA = Math.cos(trajectoryAngleRad), sinA = Math.sin(trajectoryAngleRad);
        const osc = Math.sin(phase) * env;
        const mag = Math.sqrt(sv.x * sv.x + sv.y * sv.y) || 1;
        const lx = (sv.x / mag) * osc, ly = (sv.y / mag) * osc;
        out[CameraDirectorField.ShakeOffsetX] = lx * cosA - ly * sinA;
        out[CameraDirectorField.ShakeOffsetY] = lx * sinA + ly * cosA;
      } else {
        const mag = Math.sqrt(sv.x * sv.x + sv.y * sv.y) || 1;
        out[CameraDirectorField.ShakeOffsetX] = Math.sin(phase) * (sv.x / mag) * env;
        out[CameraDirectorField.ShakeOffsetY] = Math.cos(phase * 1.37) * (sv.y / mag) * env;
      }
    }
  }

  out[CameraDirectorField.AmbientDimFactor] = 1;
  const dim = profile.ambient_dim;
  if (dim) {
    const t = elapsedMs - (dim.startMs ?? 0);
    if (t >= 0) {
      const endFadeIn = dim.fadeInMs;
      const endHold = endFadeIn + dim.holdMs;
      const endFadeOut = endHold + dim.fadeOutMs;
      if (t < endFadeIn && dim.fadeInMs > 0) out[CameraDirectorField.AmbientDimFactor] = 1 + (dim.factor - 1) * (t / dim.fadeInMs);
      else if (t <= endHold) out[CameraDirectorField.AmbientDimFactor] = dim.factor;
      else if (t < endFadeOut && dim.fadeOutMs > 0) out[CameraDirectorField.AmbientDimFactor] = dim.factor + (1 - dim.factor) * ((t - endHold) / dim.fadeOutMs);
    }
  }
  return out;
}

export const SocketIndex = {
  socket_cast_hand: 0,
  socket_caster_root: 1,
  socket_target_impact: 2,
  socket_ground_zero: 3,
} as const;

export function socketToIndex(socket: StandardSocketName): number {
  switch (socket) {
    case 'socket_cast_hand': return SocketIndex.socket_cast_hand;
    case 'socket_caster_root': return SocketIndex.socket_caster_root;
    case 'socket_target_impact': return SocketIndex.socket_target_impact;
    case 'socket_ground_zero': return SocketIndex.socket_ground_zero;
  }
}

export class DynamicLightBuffer {
  readonly capacity: number;
  readonly bufferScale = V23_AMBIENT_LIGHT_BUFFER_SCALE;
  readonly data: Float32Array;
  activeCount = 0;

  constructor(capacity = 32) {
    this.capacity = capacity;
    this.data = new Float32Array(capacity * V23_LIGHT_STRIDE_FLOATS);
  }

  clear(): void {
    this.activeCount = 0;
  }
}

const lightClockScratch = new Float64Array(1);

export function evaluateLightEmitters(
  lights: readonly LightEmitterSpec[] | undefined,
  socketPositions: Float32Array,
  elapsedMs: number,
  outBuffer: DynamicLightBuffer,
): number {
  lightClockScratch[0] = elapsedMs;
  return evaluateLightEmittersFrame(lights, socketPositions, lightClockScratch, outBuffer);
}

/** Per-frame form of {@link evaluateLightEmitters} with elapsedMs in clock[0] (no boxed argument). */
export function evaluateLightEmittersFrame(
  lights: readonly LightEmitterSpec[] | undefined,
  socketPositions: Float32Array,
  clock: Float64Array,
  outBuffer: DynamicLightBuffer,
): number {
  const elapsedMs = clock[0];
  if (!lights || lights.length === 0) {
    outBuffer.activeCount = 0;
    return 0;
  }
  const data = outBuffer.data;
  const cap = outBuffer.capacity;
  let count = 0;
  for (let i = 0; i < lights.length && count < cap; i++) {
    const light = lights[i];
    const localMs = elapsedMs - light.startMs;
    if (localMs < 0 || localMs >= light.durationMs) continue;
    const u = localMs / light.durationMs;
    const c = u <= 0 ? 0 : u >= 1 ? 1 : u;
    const base = count * V23_LIGHT_STRIDE_FLOATS;
    // The decay curve is written straight into the slot (a decay helper call would box its argument and result).
    switch (light.decay) {
      case 'linear': data[base + 7] = light.intensity * (1 - c); break;
      case 'quadratic': data[base + 7] = light.intensity * (1 - c) * (1 - c); break;
      case 'exponential': data[base + 7] = c < 1 ? light.intensity * Math.exp(-4 * c) : 0; break;
      case 'pulse': data[base + 7] = light.intensity * Math.sin(c * Math.PI); break;
      default: data[base + 7] = 0;
    }
    if (!(data[base + 7] > 0)) continue;
    const sIdx = socketToIndex(light.socket) * 3;
    data[base] = socketPositions[sIdx];
    data[base + 1] = socketPositions[sIdx + 1];
    data[base + 2] = socketPositions[sIdx + 2];
    data[base + 3] = light.radiusPx;
    data[base + 4] = light.color[0];
    data[base + 5] = light.color[1];
    data[base + 6] = light.color[2];
    count++;
  }
  outBuffer.activeCount = count;
  return count;
}

export class ProceduralDebrisPool {
  readonly capacity: number;
  readonly microAtlasId: string;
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
  readonly uvTileIndex: Uint16Array;
  readonly uvTileCount: number;
  activeCount = 0;
  /** dtMs for {@link stepClock}: a typed slot, so the per-frame call passes no boxed double. */
  readonly clock = new Float64Array(1);
  private readonly fields: Float32Array[];
  private burst: Float32Array[] = [];
  private burstTiles?: Uint16Array;
  private burstCount = 0;

  constructor(spec: ProceduralDebrisSpec, yCompression: number = V23_ISO_GROUND_SQUASH) {
    const cap = spec.maxParticles;
    this.capacity = cap;
    this.microAtlasId = spec.microAtlasId;
    this.gravityPxS2 = spec.gravityPxS2;
    this.drag = spec.drag;
    this.restitution = spec.restitution;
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
    this.uvTileIndex = new Uint16Array(cap);
    this.uvTileCount = Math.max(1, spec.uvTiles.length);
    this.fields = [this.posX, this.posY, this.posZ, this.velX, this.velY, this.velZ, this.rot, this.angVel, this.scale,
      this.ageMs, this.lifeMs, this.alpha, this.screenX, this.screenY];
  }

  /** Snapshots the live particles as the burst template {@link restoreBurst} replays (call at load, off the hot path). */
  captureBurst(): void {
    this.burst = this.fields.map(f => f.slice());
    this.burstTiles = this.uvTileIndex.slice();
    this.burstCount = this.activeCount;
  }

  /**
   * Respawns the captured burst with builtin typed-array copies: a deterministic burst spawned per cast would run as
   * cold code, which boxes every double it moves.
   */
  restoreBurst(): number {
    if (!this.burstTiles) return 0;
    for (let k = 0; k < this.fields.length; k++) this.fields[k].set(this.burst[k]);
    this.uvTileIndex.set(this.burstTiles);
    this.activeCount = this.burstCount;
    return this.activeCount;
  }

  /** {@link step} with dtMs read from {@link clock}[0]. */
  stepClock(): number {
    return this.step(this.clock[0]);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, rot: number, angVel: number, scale: number, lifeMs: number, uvTileIndex: number): number {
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
    this.screenY[i] = y * this.yCompression - z;
    this.uvTileIndex[i] = uvTileIndex % this.uvTileCount;
    return i;
  }

  step(dtMs: number): number {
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
          this.uvTileIndex[i] = this.uvTileIndex[last];
        }
        this.alpha[last] = 0;
        continue;
      }
      this.ageMs[i] = age;
      const vx = this.velX[i] * damp;
      const vy = this.velY[i] * damp;
      let vz = this.velZ[i] - grav * dt;
      const px = this.posX[i] + vx * dt;
      const py = this.posY[i] + vy * dt;
      let pz = this.posZ[i] + vz * dt;
      if (pz < 0) {
        pz = 0;
        vz = -vz * rest;
        if (Math.abs(vz) < 8) vz = 0;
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
      this.screenY[i] = py * squash - pz;
      i++;
    }
    return this.activeCount;
  }

  reset(): void {
    this.activeCount = 0;
    this.alpha.fill(0);
  }
}

/** Derive cast timing milestones generically from any V23 SkillSpec v2 timeline and hit-stop config. */
export function computeSpecTiming(spec: SkillSpecV2): SpecTiming {
  const phases = spec.timeline;
  const hitStopMs = spec.cameraProfile?.hit_stop_ms ?? spec.hitStop?.durationMs ?? 0;
  let totalDurationMs = 0;
  for (const phase of phases) {
    const end = phase.startMs + phase.durationMs + (phase.holdMs ?? 0);
    if (end > totalDurationMs) totalDurationMs = end;
  }
  for (const light of spec.lightEmitters ?? []) {
    const end = light.startMs + light.durationMs;
    if (end > totalDurationMs) totalDurationMs = end;
  }
  const impactIdx = phases.findIndex(p => (p.holdMs ?? 0) > 0);
  const resolvedImpactIdx = impactIdx >= 0 ? impactIdx : Math.min(phases.length - 1, Math.max(0, Math.floor(phases.length / 2)));
  const impactPhase = phases[resolvedImpactIdx];
  const impactMs = impactPhase ? impactPhase.startMs : totalDurationMs * 0.5;
  const impactDurationMs = impactPhase ? impactPhase.durationMs : 240;
  const descentPhase = resolvedImpactIdx > 0 ? phases[resolvedImpactIdx - 1] : undefined;
  const descentStartMs = descentPhase ? descentPhase.startMs : Math.max(0, impactMs - 300);
  const descentDurationMs = descentPhase ? descentPhase.durationMs : Math.max(1, impactMs - descentStartMs);
  const telegraphEndMs = phases[0] ? phases[0].startMs + phases[0].durationMs : descentStartMs;
  const residualSlot = spec.depthSandwich?.slots.find(s => s.slot === 'BODY_RESIDUAL');
  const residualPhase = resolvedImpactIdx + 1 < phases.length ? phases[resolvedImpactIdx + 1] : undefined;
  const residualStartMs = residualPhase ? residualPhase.startMs : impactMs + hitStopMs;
  const residualDurationMs = residualPhase?.durationMs ?? residualSlot?.residualDurationMs ?? Math.max(0, totalDurationMs - residualStartMs);

  return {
    totalDurationMs: Math.max(1, totalDurationMs),
    impactMs,
    hitStopMs,
    telegraphEndMs,
    descentStartMs,
    descentDurationMs,
    impactDurationMs,
    residualStartMs,
    residualDurationMs,
  };
}

// --- Branching lightning arcs (zero-GC) ---------------------------------------------------------------------------
// Deterministic jagged bolts with breadth-first branching, written into a preallocated segment buffer that sprite pools
// read back. No arrays, closures or recursion per call: branches go through a fixed typed-array job queue.
export const V23_ARC_SEGMENT_FLOATS = 6 as const; // x0, y0, x1, y1, width, alpha
const ARC_JOB_FLOATS = 11; // x0, y0, x1, y1, slices, amp, width, alpha, depth, seed, freeEnd

export function arcHash(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Mutable bolt parameters; allocate once per caller and overwrite fields per call. */
export class ArcParams {
  slices = 12;
  /** Max perpendicular displacement in px for the full-length bolt; branches scale it by their relative length. */
  amp = 20;
  width = 6;
  alpha = 1;
  seed = 1;
  /** Probability that a slice of a bolt spawns a branch. */
  branchChance = 0.35;
  /** Levels of sub-branching below the primary bolt. */
  branchDepth = 2;
  /** Branch length as a fraction of the remaining parent length: min + hash * range. */
  branchLenMin = 0.3;
  branchLenRange = 0.45;
  /** Branch deviation from the parent heading in radians: min + hash * range. */
  branchAngleMin = 0.3;
  branchAngleRange = 0.65;
  /** Width / alpha multipliers per branch level. */
  branchWidthScale = 0.55;
  branchAlphaScale = 0.78;
  /** Width taper from root to tip (0 = constant, 1 = tapers to zero). */
  taper = 0.45;
  /** Primary bolt end is free (ground-crawling arcs) instead of pinned to (x1, y1). */
  freeEnd = false;
  /** Vertical scale applied to branch headings (isometric ground squash for ground arcs; 1 for sky bolts). */
  branchSquash = 1;
  /** Bolt endpoints [x0, y0, x1, y1] for {@link LightningArcBuffer.boltFromParams}. */
  readonly ends = new Float64Array(4);
}

export class LightningArcBuffer {
  readonly data: Float32Array;
  readonly capacity: number;
  count = 0;
  private readonly jobs: Float32Array;
  private readonly jobCapacity: number;

  constructor(capacity: number, jobCapacity = 96) {
    this.capacity = capacity;
    this.data = new Float32Array(capacity * V23_ARC_SEGMENT_FLOATS);
    this.jobCapacity = jobCapacity;
    this.jobs = new Float32Array(jobCapacity * ARC_JOB_FLOATS);
  }

  private jobTail = 0;

  reset() { this.count = 0; }

  private enqueue(ax: number, ay: number, bx: number, by: number, slices: number, amp: number, width: number, alpha: number, depth: number, seed: number, freeEnd: number) {
    if (this.jobTail >= this.jobCapacity) return;
    const J = this.jobs;
    const o = this.jobTail++ * ARC_JOB_FLOATS;
    J[o] = ax; J[o + 1] = ay; J[o + 2] = bx; J[o + 3] = by; J[o + 4] = slices; J[o + 5] = amp;
    J[o + 6] = width; J[o + 7] = alpha; J[o + 8] = depth; J[o + 9] = seed; J[o + 10] = freeEnd;
  }

  push(x0: number, y0: number, x1: number, y1: number, width: number, alpha: number): boolean {
    if (this.count >= this.capacity) return false;
    const b = this.count++ * V23_ARC_SEGMENT_FLOATS;
    const d = this.data;
    d[b] = x0; d[b + 1] = y0; d[b + 2] = x1; d[b + 3] = y1; d[b + 4] = width; d[b + 5] = alpha;
    return true;
  }

  /** Appends a branching bolt from (x0, y0) toward (x1, y1). Returns the number of segments written. */
  bolt(x0: number, y0: number, x1: number, y1: number, p: ArcParams): number {
    const e = p.ends;
    e[0] = x0; e[1] = y0; e[2] = x1; e[3] = y1;
    return this.boltFromParams(p);
  }

  /** {@link bolt} with its endpoints read from `p.ends`, so per-frame callers pass no boxed double. */
  boltFromParams(p: ArcParams): number {
    const e = p.ends;
    const x0 = e[0], y0 = e[1], x1 = e[2], y1 = e[3];
    const before = this.count;
    const J = this.jobs, D = this.data;
    const jobCap = this.jobCapacity, segCap = this.capacity;
    let head = 0, tail = 0, count = before;
    const rdx = x1 - x0, rdy = y1 - y0;
    const rootLen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
    const taper = p.taper, branchChance = p.branchChance, branchAngleMin = p.branchAngleMin, branchAngleRange = p.branchAngleRange;
    const branchLenMin = p.branchLenMin, branchLenRange = p.branchLenRange, branchSquash = p.branchSquash;
    const pSlices = p.slices, pAmp = p.amp, branchWidthScale = p.branchWidthScale, branchAlphaScale = p.branchAlphaScale;
    if (tail < jobCap) {
      const o = tail++ * ARC_JOB_FLOATS;
      J[o] = x0; J[o + 1] = y0; J[o + 2] = x1; J[o + 3] = y1;
      J[o + 4] = Math.max(1, pSlices | 0); J[o + 5] = pAmp; J[o + 6] = p.width; J[o + 7] = p.alpha;
      J[o + 8] = p.branchDepth; J[o + 9] = p.seed; J[o + 10] = p.freeEnd ? 1 : 0;
    }
    while (head < tail && count < segCap) {
      const o = head++ * ARC_JOB_FLOATS;
      const ax = J[o], ay = J[o + 1], bx = J[o + 2], by = J[o + 3];
      const slices = J[o + 4], amp = J[o + 5], width = J[o + 6], alpha = J[o + 7], depth = J[o + 8], seed = J[o + 9], free = J[o + 10] === 1;
      const dx = bx - ax, dy = by - ay;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const heading = Math.atan2(dy, dx);
      let px = ax, py = ay;
      for (let s = 1; s <= slices; s++) {
        const f = s / slices;
        const env = free ? Math.sqrt(f) : s === slices ? 0 : Math.sin(f * Math.PI);
        let h = Math.sin((seed * 1.31 + s * 7.17) * 12.9898 + 78.233) * 43758.5453;
        const off = (h - Math.floor(h) - 0.5) * 2 * amp * env;
        const qx = ax + dx * f + nx * off;
        const qy = ay + dy * f + ny * off;
        const w = width * (1 - taper * f);
        if (count >= segCap) break;
        const b = count++ * V23_ARC_SEGMENT_FLOATS;
        D[b] = px; D[b + 1] = py; D[b + 2] = qx; D[b + 3] = qy; D[b + 4] = w; D[b + 5] = alpha * (free ? 1 - 0.6 * f : 1);
        if (depth > 0 && s < slices) {
          h = Math.sin((seed * 2.71 + s * 3.33) * 12.9898 + 78.233) * 43758.5453;
          if (h - Math.floor(h) < branchChance && tail < jobCap) {
            h = Math.sin((seed * 5.13 + s * 1.97) * 12.9898 + 78.233) * 43758.5453;
            const side = h - Math.floor(h) < 0.5 ? -1 : 1;
            h = Math.sin((seed * 3.7 + s * 9.1) * 12.9898 + 78.233) * 43758.5453;
            const ang = heading + side * (branchAngleMin + (h - Math.floor(h)) * branchAngleRange);
            h = Math.sin((seed * 4.3 + s * 2.9) * 12.9898 + 78.233) * 43758.5453;
            const bl = len * (1 - f) * (branchLenMin + (h - Math.floor(h)) * branchLenRange);
            const ex = qx + Math.cos(ang) * bl;
            const ey = qy + Math.sin(ang) * bl * branchSquash;
            const bs = Math.max(2, Math.round(pSlices * (bl / rootLen) + 1));
            const jo = tail++ * ARC_JOB_FLOATS;
            J[jo] = qx; J[jo + 1] = qy; J[jo + 2] = ex; J[jo + 3] = ey;
            J[jo + 4] = bs; J[jo + 5] = pAmp * (bl / rootLen) * 1.4; J[jo + 6] = w * branchWidthScale; J[jo + 7] = alpha * branchAlphaScale;
            J[jo + 8] = depth - 1; J[jo + 9] = seed * 1.618 + s * 13.7; J[jo + 10] = 1;
          }
        }
        px = qx; py = qy;
      }
    }
    this.jobTail = tail;
    this.count = count;
    return count - before;
  }
}

// --- Orbital formation, criss-cross barrage & crystalline shatter buffers (zero-GC) --------------------------------
// Pre-allocated Float32Array SoA buffers for multi-phase orbital/barrage/shatter skills.
// Callers write fractional inputs into each buffer's Float64Array `params` and invoke `evaluate()` with integer counts only.

export const V23_ORBITAL_SWORD_FLOATS = 8 as const; // worldX, worldY, worldZ, screenX, screenY, rotation, scale, alpha
export const V23_RIBBON_SEGMENT_FLOATS = 6 as const; // x0, y0, x1, y1, width, alpha
export const V23_BARRAGE_SWORD_FLOATS = 8 as const; // x, y, rotation, scaleX, scaleY, alpha, progress, lane
export const V23_SHATTER_SPIRE_FLOATS = 6 as const; // x, y, rotation, scaleX, scaleY, alpha

const TWO_PI = Math.PI * 2;

export class OrbitalFormationBuffer {
  readonly swordCapacity: number;
  readonly ribbonCapacity: number;
  readonly swordData: Float32Array;
  readonly ribbonData: Float32Array;
  /** [centerX, centerY, squash, elapsedMs, phaseDurationMs, radiusX, radiusY, altitudePx, orbitSpeedRadS, ribbonArcRad] */
  readonly params = new Float64Array(10);
  swordCount = 0;
  ribbonCount = 0;

  constructor(swordCapacity: number, ribbonCapacity: number) {
    this.swordCapacity = swordCapacity;
    this.ribbonCapacity = ribbonCapacity;
    this.swordData = new Float32Array(swordCapacity * V23_ORBITAL_SWORD_FLOATS);
    this.ribbonData = new Float32Array(ribbonCapacity * V23_RIBBON_SEGMENT_FLOATS);
  }

  reset(): void {
    this.swordCount = 0;
    this.ribbonCount = 0;
  }

  evaluate(count: number, ribbonSegments: number): void {
    const P = this.params;
    const cx = P[0], cy = P[1], squash = P[2];
    const elapsedMs = P[3], phaseDurMs = P[4] > 1 ? P[4] : 1;
    const rx = P[5], ry = P[6], alt = P[7], speed = P[8], ribbonArc = P[9];
    const n = count < this.swordCapacity ? count : this.swordCapacity;
    const segs = ribbonSegments < 1 ? 1 : ribbonSegments;
    const sd = this.swordData;
    const rd = this.ribbonData;
    this.swordCount = 0;
    this.ribbonCount = 0;
    if (elapsedMs < 0 || elapsedMs > phaseDurMs || n <= 0) return;

    const u = elapsedMs / phaseDurMs;
    const enterRaw = u / 0.22;
    const enter = enterRaw > 1 ? 1 : enterRaw;
    const ek = 1 - enter;
    const enterEase = 1 - ek * ek * ek;
    // Slight inward contraction at the end of Phase 1 as the array locks on for Phase 2
    const lockU = u > 0.8 ? (u - 0.8) / 0.2 : 0;
    const radScale = (0.45 + 0.55 * enterEase) * (1 - 0.14 * lockU * lockU);
    const spin = (elapsedMs * 0.001) * speed * (0.72 + 0.52 * u);
    const alphaBase = enterEase * (u > 0.9 ? 1 - (u - 0.9) * 4 : 1);
    const clampedAlpha = alphaBase < 0 ? 0 : alphaBase > 1 ? 1 : alphaBase;
    const arcStep = ribbonArc / segs;

    let rCount = 0;
    const rCap = this.ribbonCapacity;
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * TWO_PI + spin;
      const ca = Math.cos(angle), sa = Math.sin(angle);
      const wx = ca * rx * radScale;
      const wy = sa * ry * radScale;
      const wz = alt * enterEase * (0.78 + 0.22 * Math.sin(angle * 2 + elapsedMs * 0.007));
      const sx = cx + wx;
      const sy = cy + wy * squash - wz;
      // Tangent heading along the isometric orbital ellipse
      const tx = -sa * rx;
      const ty = ca * ry * squash;
      const rot = Math.atan2(ty, tx);
      // Isometric depth scale: swords on the front rim (sa > 0) read slightly larger
      const depthScale = (0.78 + 0.22 * (sa * 0.5 + 0.5)) * (0.65 + 0.35 * enterEase);
      const o = i * V23_ORBITAL_SWORD_FLOATS;
      sd[o] = wx;
      sd[o + 1] = wy;
      sd[o + 2] = wz;
      sd[o + 3] = sx;
      sd[o + 4] = sy;
      sd[o + 5] = rot;
      sd[o + 6] = depthScale;
      sd[o + 7] = clampedAlpha;

      // Ground-sweeping orbital ribbon trail directly beneath each sword's isometric path
      const groundLift = 4;
      for (let s = 0; s < segs && rCount < rCap; s++) {
        const a0 = angle - s * arcStep;
        const a1 = angle - (s + 1) * arcStep;
        const f0 = 1 - s / segs;
        const f1 = 1 - (s + 1) / segs;
        const gRad0 = radScale * (0.94 + 0.06 * f0);
        const gRad1 = radScale * (0.94 + 0.06 * f1);
        const ro = rCount++ * V23_RIBBON_SEGMENT_FLOATS;
        rd[ro] = cx + Math.cos(a0) * rx * gRad0;
        rd[ro + 1] = cy + Math.sin(a0) * ry * gRad0 * squash - groundLift;
        rd[ro + 2] = cx + Math.cos(a1) * rx * gRad1;
        rd[ro + 3] = cy + Math.sin(a1) * ry * gRad1 * squash - groundLift;
        rd[ro + 4] = (3.5 + 11.5 * f0) * enterEase;
        rd[ro + 5] = clampedAlpha * f0 * f0 * 0.88;
      }
    }
    this.swordCount = n;
    this.ribbonCount = rCount;
  }
}

export class BarrageTrajectoryBuffer {
  readonly capacity: number;
  readonly swordData: Float32Array;
  readonly slashData: Float32Array;
  /** [targetX, targetY, squash, elapsedMs, phaseDurationMs, spanPx, staggerMs, flightMs] */
  readonly params = new Float64Array(8);
  swordCount = 0;
  slashCount = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.swordData = new Float32Array(capacity * V23_BARRAGE_SWORD_FLOATS);
    this.slashData = new Float32Array(capacity * V23_RIBBON_SEGMENT_FLOATS);
  }

  reset(): void {
    this.swordCount = 0;
    this.slashCount = 0;
  }

  evaluate(count: number): void {
    const P = this.params;
    const tx = P[0], ty = P[1], squash = P[2];
    const elapsedMs = P[3], phaseDurMs = P[4] > 1 ? P[4] : 1;
    const span = P[5], rawStagger = P[6], rawFlight = P[7] > 1 ? P[7] : 1;
    const n = count < this.capacity ? count : this.capacity;
    const sd = this.swordData;
    const rd = this.slashData;
    this.swordCount = 0;
    this.slashCount = 0;
    if (elapsedMs < 0 || elapsedMs > phaseDurMs + 180 || n <= 0) return;

    // Fit every projectile's flight cleanly before phaseDurMs so no sword is stranded mid-flight when hit-stop starts.
    const flight = rawFlight < phaseDurMs ? rawFlight : phaseDurMs;
    const maxStagger = n > 1 ? (phaseDurMs - flight) / (n - 1) : 0;
    const stagger = rawStagger > maxStagger ? (maxStagger > 0 ? maxStagger : 0) : rawStagger;

    const lingerMs = 175;
    let sw = 0;
    let sl = 0;
    for (let i = 0; i < n; i++) {
      const local = elapsedMs - i * stagger;
      if (local < 0 || local > flight + lingerMs) continue;
      // Criss-cross lattice angles: alternating opposing diagonal pairs + steep cross-slashes
      const pair = i & 3;
      const jitter = (arcHash(i * 7.31 + 1.9) - 0.5) * 0.24;
      let ang: number;
      if (pair === 0) ang = -0.52 + jitter;
      else if (pair === 1) ang = Math.PI + 0.52 + jitter;
      else if (pair === 2) ang = 0.58 + jitter;
      else ang = Math.PI - 0.58 + jitter;

      const lat = (arcHash(i * 11.7 + 3.1) - 0.5) * 96;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang) * (0.68 + 0.32 * squash);
      const dLen = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / dLen, uy = dy / dLen;
      const nx = -uy, ny = ux;
      const cx = tx + nx * lat;
      const cy = ty + ny * lat * 0.65;
      const half = span * (0.46 + 0.14 * arcHash(i * 5.13 + 2.7));
      const x0 = cx - ux * half;
      const y0 = cy - uy * half;
      const x1 = cx + ux * half;
      const y1 = cy + uy * half;

      const uRaw = local / flight;
      const u = uRaw > 1 ? 1 : uRaw;
      const uk = 1 - u;
      const ease = 1 - uk * uk * uk;
      const headX = x0 + (x1 - x0) * ease;
      const headY = y0 + (y1 - y0) * ease;
      const tailU = ease - 0.42;
      const tailClamped = tailU < 0 ? 0 : tailU;
      const tailX = x0 + (x1 - x0) * tailClamped;
      const tailY = y0 + (y1 - y0) * tailClamped;

      if (uRaw < 1) {
        const so = sw++ * V23_BARRAGE_SWORD_FLOATS;
        const aIn = u < 0.15 ? u / 0.15 : 1;
        const aOut = u > 0.8 ? (1 - u) / 0.2 : 1;
        const sa = aIn * (aOut < 0 ? 0 : aOut);
        sd[so] = headX;
        sd[so + 1] = headY;
        sd[so + 2] = Math.atan2(uy, ux);
        sd[so + 3] = 0.95 + 0.35 * (1 - u);
        sd[so + 4] = 0.85;
        sd[so + 5] = sa < 0 ? 0 : sa > 1 ? 1 : sa;
        sd[so + 6] = ease;
        sd[so + 7] = pair;
      }

      const slashFade = local <= flight ? Math.min(1, u * 4) : 1 - (local - flight) / lingerMs;
      if (slashFade > 0.01) {
        const ro = sl++ * V23_RIBBON_SEGMENT_FLOATS;
        rd[ro] = local <= flight ? tailX : x0;
        rd[ro + 1] = local <= flight ? tailY : y0;
        rd[ro + 2] = headX;
        rd[ro + 3] = headY;
        rd[ro + 4] = 5 + 11 * slashFade;
        rd[ro + 5] = slashFade * slashFade * 0.95;
      }
    }
    this.swordCount = sw;
    this.slashCount = sl;
  }
}

export class CrystallineShatterBuffer {
  readonly capacity: number;
  readonly spireData: Float32Array;
  /** [groundX, groundY, squash, postMs, postRelMs, durationMs, radiusPx] */
  readonly params = new Float64Array(7);
  spireCount = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.spireData = new Float32Array(capacity * V23_SHATTER_SPIRE_FLOATS);
  }

  reset(): void {
    this.spireCount = 0;
  }

  evaluate(count: number): void {
    const P = this.params;
    const gx = P[0], gy = P[1], squash = P[2];
    const postMs = P[3], postRelMs = P[4], durMs = P[5] > 1 ? P[5] : 1, rad = P[6];
    const n = count < this.capacity ? count : this.capacity;
    const sd = this.spireData;
    this.spireCount = 0;
    if (postMs < 0 || postRelMs >= durMs || n <= 0) return;

    const growRaw = (postMs + postRelMs) / 95;
    const growClamped = growRaw > 1 ? 1 : growRaw;
    const gb = growClamped - 1;
    const grow = 1 + 2.70158 * gb * gb * gb + 1.70158 * gb * gb;
    const fadeU = postRelMs / durMs;
    const fade = fadeU < 0.55 ? 1 : 1 - (fadeU - 0.55) / 0.45;
    const alpha = fade < 0 ? 0 : fade > 1 ? 1 : fade;

    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TWO_PI + 0.22 + (arcHash(i * 4.7 + 1.3) - 0.5) * 0.28;
      const dist = rad * (0.62 + 0.48 * arcHash(i * 6.1 + 2.9));
      const sx = gx + Math.cos(ang) * dist;
      const sy = gy + Math.sin(ang) * dist * squash;
      // Tilt slightly outward from ground zero
      const tilt = Math.cos(ang) * 0.34;
      const hScale = (0.52 + 0.48 * arcHash(i * 9.3 + 4.1)) * (0.28 + 0.72 * grow);
      const wScale = 0.55 + 0.35 * arcHash(i * 3.7 + 7.1);
      const o = i * V23_SHATTER_SPIRE_FLOATS;
      sd[o] = sx;
      sd[o + 1] = sy;
      sd[o + 2] = tilt;
      sd[o + 3] = wScale;
      sd[o + 4] = hScale;
      sd[o + 5] = alpha;
    }
    this.spireCount = n;
  }
}

// --- Thermobaric dash-slash typed buffers (zero-GC) --------------------------------------------------------------
// Pre-allocated Float32Array SoA / mesh-vertex buffers for directional telegraph implosion, plasma mesh ribbon
// dash-slash, and depth-layered lava fissure rock slabs. All fractional inputs pass through Float64Array `params`.

export const V23_IMPLOSION_PARTICLE_FLOATS = 7 as const; // x, y, rotation, scaleX, scaleY, alpha, kind (0=ember, 1=charcoal)
export const V23_PIN_BARB_FLOATS = 6 as const; // x, y, rotation, scaleX, scaleY, alpha
export const V23_FISSURE_SLAB_FLOATS = 7 as const; // x, y, rotation, scaleX, scaleY, alpha, depthLayer (0=rear, 1=front)

export class ImplosionParticleBuffer {
  readonly particleCapacity: number;
  readonly barbCapacity: number;
  readonly particleData: Float32Array;
  readonly barbData: Float32Array;
  /** [bladeX, bladeY, targetX, targetY, squash, elapsedMs, phaseDurationMs, radiusPx] */
  readonly params = new Float64Array(8);
  particleCount = 0;
  barbCount = 0;

  constructor(particleCapacity: number, barbCapacity = 8) {
    this.particleCapacity = particleCapacity;
    this.barbCapacity = barbCapacity;
    this.particleData = new Float32Array(particleCapacity * V23_IMPLOSION_PARTICLE_FLOATS);
    this.barbData = new Float32Array(barbCapacity * V23_PIN_BARB_FLOATS);
  }

  reset(): void {
    this.particleCount = 0;
    this.barbCount = 0;
  }

  evaluate(particleCount: number, barbCount: number): void {
    const P = this.params;
    const bx = P[0], by = P[1], tx = P[2], ty = P[3], squash = P[4];
    const elapsedMs = P[5], durMs = P[6] > 1 ? P[6] : 1, rad = P[7];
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

    // Embers and carbonized charcoal pulled backward along implosion vectors into the superheated blade
    let pc = 0;
    for (let i = 0; i < n; i++) {
      const cycleOffset = arcHash(i * 5.17 + 1.3);
      const speedMul = 0.85 + 0.55 * arcHash(i * 9.41 + 2.7);
      const local = (u * 1.65 * speedMul + cycleOffset) % 1;
      const pull = local * local * local; // accelerating suction into blade
      const remain = 1 - pull;
      // Bias starting positions forward/around the blade so particles visibly pull BACKWARD into the weapon
      const spread = (arcHash(i * 7.83 + 0.9) - 0.5) * Math.PI * 1.45;
      const startAng = baseAng + spread;
      const startDist = rad * (0.42 + 0.72 * arcHash(i * 3.91 + 4.1));
      const sx = bx + Math.cos(startAng) * startDist;
      const sy = by + Math.sin(startAng) * startDist * (0.55 + 0.45 * squash);
      // Slight lateral swirl that tightens to zero at the blade
      const swirl = Math.sin(local * Math.PI) * (i % 2 === 0 ? 16 : -16) * remain;
      const px = sx + (bx - sx) * pull - Math.sin(startAng) * swirl;
      const py = sy + (by - sy) * pull + Math.cos(startAng) * swirl * squash;
      const vx = bx - px, vy = by - py;
      const rot = Math.atan2(vy, vx);
      const isCharcoal = (i % 3 === 0) ? 1 : 0;
      const aIn = local < 0.16 ? local / 0.16 : 1;
      const aOut = local > 0.86 ? (1 - local) / 0.14 : 1;
      const alpha = aIn * (aOut < 0 ? 0 : aOut) * (0.35 + 0.65 * u) * tailFade;
      const stretch = isCharcoal ? (0.45 + 0.35 * remain) : (0.55 + 1.25 * pull);
      const thick = isCharcoal ? (0.42 + 0.28 * remain) : (0.34 + 0.25 * (1 - pull * 0.4));
      const o = pc++ * V23_IMPLOSION_PARTICLE_FLOATS;
      pd[o] = px;
      pd[o + 1] = py;
      pd[o + 2] = rot;
      pd[o + 3] = stretch;
      pd[o + 4] = thick;
      pd[o + 5] = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
      pd[o + 6] = isCharcoal;
    }
    this.particleCount = pc;

    // Directional thermal pinning barbs converging on target aligned with the attack vector (never a ground circle)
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
        const o = bc++ * V23_PIN_BARB_FLOATS;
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

export class PlasmaRibbonBuffer {
  readonly segments: number;
  readonly streakCapacity: number;
  readonly vertices: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly streakData: Float32Array;
  /** [x, y, rotation, scaleX, scaleY, alpha] for the dashing/cleaving superheated blade tip */
  readonly bladeState = new Float32Array(6);
  /** [startX, startY, targetX, targetY, squash, elapsedMs, phaseDurationMs, ribbonWidthPx, arcCurvePx, overshootPx, verticalMode] */
  readonly params = new Float64Array(11);
  ribbonAlpha = 0;
  streakCount = 0;

  constructor(segments: number, streakCapacity: number) {
    this.segments = segments < 4 ? 4 : segments;
    this.streakCapacity = streakCapacity;
    const verts = (this.segments + 1) * 2;
    this.vertices = new Float32Array(verts * 2);
    this.uvs = new Float32Array(verts * 2);
    this.indices = new Uint32Array(this.segments * 6);
    this.streakData = new Float32Array(streakCapacity * V23_RIBBON_SEGMENT_FLOATS);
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

  /** Maps the quad-strip UVs once to an atlas sub-frame [u0..u1, v0..v1]. */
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
      // Active overhead vertical downward crescent arc: sweeps high over apex then slams straight into ground strike point.
      // Guarantee a lateral bow on straight-up/straight-down casts (tx ≈ x0) so the Bezier never folds back on itself.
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
      // Explosive overhead snap accelerating fiercely downward into ground impact at uRaw = 1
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
      // Vertical crescent profile: broad blazing cleave belly tapering sharply into ground-piercing tip
      const taper = Math.sin(s * Math.PI);
      const crescentBias = verticalMode ? (0.68 + 0.46 * s) : 1;
      const halfW = widthPx * 0.5 * (0.14 + 0.86 * Math.pow(taper, 0.58)) * crescentBias * (0.55 + 0.45 * fadeU);
      const vo = i * 4;
      verts[vo] = px + pnx * halfW;
      verts[vo + 1] = py + pny * halfW;
      verts[vo + 2] = px - pnx * halfW;
      verts[vo + 3] = py - pny * halfW;
    }

    this.ribbonAlpha = (uRaw < 0.08 ? uRaw / 0.08 : 1) * (fadeU < 0 ? 0 : fadeU > 1 ? 1 : fadeU);

    // Superheated blade tip riding the leading edge of the downward slash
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

    // Parallel high-speed plasma air-cleaving wake streaks
    const sn = streakCount < this.streakCapacity ? streakCount : this.streakCapacity;
    const sd = this.streakData;
    let sc = 0;
    for (let i = 0; i < sn; i++) {
      const f = (i + 0.5) / sn;
      const tEnd = headT - (1 - f) * 0.18;
      if (tEnd <= 0.05) continue;
      const tStart = tEnd - (0.26 + 0.18 * arcHash(i * 4.7 + 1.1));
      const ts = tStart < 0 ? 0 : tStart;
      const te = tEnd > 1 ? 1 : tEnd;
      const lat = (arcHash(i * 8.3 + 2.5) - 0.5) * widthPx * (verticalMode ? 0.95 : 1.15);
      const mt0 = 1 - ts, mt1 = 1 - te;
      const sx0 = mt0 * mt0 * x0 + 2 * mt0 * ts * cx + ts * ts * ex + nx * lat;
      const sy0 = mt0 * mt0 * y0 + 2 * mt0 * ts * cy + ts * ts * ey + ny * lat * (verticalMode ? 1 : squash);
      const sx1 = mt1 * mt1 * x0 + 2 * mt1 * te * cx + te * te * ex + nx * lat * 0.7;
      const sy1 = mt1 * mt1 * y0 + 2 * mt1 * te * cy + te * te * ey + ny * lat * 0.7 * (verticalMode ? 1 : squash);
      const sa = fadeU * fadeU * (0.55 + 0.45 * arcHash(i * 3.1 + 6.2));
      if (sa <= 0.01) continue;
      const so = sc++ * V23_RIBBON_SEGMENT_FLOATS;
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

export class LavaFissureSlabsBuffer {
  readonly capacity: number;
  readonly slabData: Float32Array;
  /** [groundX, groundY, headingRad, squash, postMs, postRelMs, durationMs, fissureLenPx, eruptionHeightPx] */
  readonly params = new Float64Array(9);
  slabCount = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.slabData = new Float32Array(capacity * V23_FISSURE_SLAB_FLOATS);
  }

  reset(): void {
    this.slabCount = 0;
  }

  evaluate(count: number): void {
    const P = this.params;
    const gx = P[0], gy = P[1], heading = P[2], squash = P[3];
    const postMs = P[4], postRelMs = P[5], durMs = P[6] > 1 ? P[6] : 1, len = P[7], maxLift = P[8];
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

    for (let i = 0; i < n; i++) {
      const u = (i / Math.max(1, n - 1)) - 0.5;
      const side = (i & 1) === 0 ? -1 : 1;
      const along = u * len * (0.78 + 0.22 * arcHash(i * 4.3 + 1.1));
      const lateral = side * (22 + 30 * arcHash(i * 6.7 + 2.3));
      const worldX = ux * along + nx * lateral;
      const worldY = uy * along + ny * lateral;
      // Depth layer: slabs behind target ground Y go into REAR_VFX (0), slabs in front go into FRONT_VFX (1)
      const depthLayer = worldY < 0 ? 0 : 1;
      const liftPhase = postRelMs / 340;
      const liftC = liftPhase > 1 ? 1 : liftPhase;
      const arcZ = maxLift * (0.35 + 0.65 * arcHash(i * 9.1 + 3.7)) * Math.sin(liftC * Math.PI) * 0.42;
      const sx = gx + worldX;
      const sy = gy + worldY * squash - arcZ;
      const tilt = side * (0.18 + 0.36 * arcHash(i * 5.9 + 0.8)) * (0.5 + 0.5 * grow);
      const wScale = 0.42 + 0.36 * arcHash(i * 3.1 + 4.9);
      const hScale = (0.46 + 0.44 * arcHash(i * 7.7 + 1.7)) * (0.25 + 0.75 * grow);
      const o = i * V23_FISSURE_SLAB_FLOATS;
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
