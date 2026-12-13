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

export interface SkillSpecV2 {
  id: string;
  name: string;
  version: string;
  category: string;
  palette: { core: string; main: string; dark: string; scorch: string };
  projection: { kind: string; yCompression: number; pitchDeg: number; yawDeg: number };
  timeline: TimelinePhase[];
  hitStop: { weight: string; durationMs: number; accumulator: boolean };
  emitters: EmitterSpec[];
  meshSlices?: MeshSliceSpec[];
  vram?: { budgetBytes: number; atlases: { id: string; width: number; height: number; format: string; mipmaps: boolean }[] };
  depthSandwich?: {
    isoSort: { tileWidth: number; tileHeight: number; poolCapacity: number };
    slots: DepthSandwichSlotSpec[];
  };
  cameraProfile?: CameraProfile;
  lightEmitters?: LightEmitterSpec[];
  sockets?: Partial<Record<StandardSocketName, string>>;
  proceduralDebris?: ProceduralDebrisSpec;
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

  acquire(worldX: number, worldY: number, worldZ: number, slotRank: number): number {
    if (this.freeTop === 0) return -1;
    const idx = this.freeStack[--this.freeTop];
    this.posX[idx] = worldX;
    this.posY[idx] = worldY;
    this.posZ[idx] = worldZ;
    this.slotRank[idx] = slotRank;
    this.alpha[idx] = 1;
    this.active[idx] = 1;
    this.sortKey[idx] = isoDepthSortKey(worldX, worldY, slotRank, this.tileWidth, this.tileHeight);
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

export function applyEasing(t: number, easing: EasingName | undefined): number {
  const u = t <= 0 ? 0 : t >= 1 ? 1 : t;
  switch (easing) {
    case 'easeIn': return u * u;
    case 'easeOut': return 1 - (1 - u) * (1 - u);
    case 'easeInOut': return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
    case 'easeInCubic': return u * u * u;
    case 'easeOutCubic': { const k = 1 - u; return 1 - k * k * k; }
    case 'easeOutBack': { const c1 = 1.70158; const c3 = c1 + 1; const k = u - 1; return 1 + c3 * k * k * k + c1 * k * k; }
    case 'steps': return u < 1 ? 0 : 1;
    default: return u;
  }
}

function evalDecay(u: number, decay: 'linear' | 'quadratic' | 'exponential' | undefined): number {
  const inv = 1 - (u <= 0 ? 0 : u >= 1 ? 1 : u);
  if (decay === 'linear') return inv;
  if (decay === 'exponential') return Math.exp(-4.5 * u) * (u < 1 ? 1 : 0);
  return inv * inv;
}

export function evaluateCameraDirector(
  profile: CameraProfile | undefined,
  elapsedMs: number,
  impactMs: number,
  trajectoryAngleRad: number,
  out: Float32Array,
): Float32Array {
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
  let zoomPct = 100;
  const timeline = profile.fov_zoom_timeline;
  if (timeline && timeline.length > 0) {
    const first = timeline[0];
    const last = timeline[timeline.length - 1];
    if (zoomMs <= first.timeMs) zoomPct = first.zoomPct;
    else if (zoomMs >= last.timeMs) zoomPct = last.zoomPct;
    else {
      for (let i = 0; i < timeline.length - 1; i++) {
        const a = timeline[i], b = timeline[i + 1];
        if (zoomMs >= a.timeMs && zoomMs <= b.timeMs) {
          const span = b.timeMs - a.timeMs;
          const t = span > 0 ? applyEasing((zoomMs - a.timeMs) / span, b.easing) : 1;
          zoomPct = a.zoomPct + (b.zoomPct - a.zoomPct) * t;
          break;
        }
      }
    }
  }
  out[CameraDirectorField.ZoomPct] = zoomPct;

  let shakeX = 0, shakeY = 0;
  const sv = profile.shake_vector;
  if (sv && sv.intensityPx > 0 && sv.durationMs > 0) {
    const shakeElapsed = elapsedMs - (impactMs + hitStopMs);
    if (shakeElapsed >= 0 && shakeElapsed < sv.durationMs) {
      const u = shakeElapsed / sv.durationMs;
      const env = evalDecay(u, sv.decay) * sv.intensityPx;
      const freq = sv.frequencyHz ?? 32;
      const phase = (shakeElapsed * 0.001) * freq * Math.PI * 2;
      if (sv.pattern === 'vertical') {
        shakeX = 0;
        shakeY = Math.sin(phase) * env * (sv.y >= 0 ? 1 : -1);
      } else if (sv.pattern === 'trajectory') {
        const cosA = Math.cos(trajectoryAngleRad), sinA = Math.sin(trajectoryAngleRad);
        const osc = Math.sin(phase) * env;
        const mag = Math.hypot(sv.x, sv.y) || 1;
        const lx = (sv.x / mag) * osc, ly = (sv.y / mag) * osc;
        shakeX = lx * cosA - ly * sinA;
        shakeY = lx * sinA + ly * cosA;
      } else {
        const mag = Math.hypot(sv.x, sv.y) || 1;
        shakeX = Math.sin(phase) * (sv.x / mag) * env;
        shakeY = Math.cos(phase * 1.37) * (sv.y / mag) * env;
      }
    }
  }
  out[CameraDirectorField.ShakeOffsetX] = shakeX;
  out[CameraDirectorField.ShakeOffsetY] = shakeY;

  let dimFactor = 1;
  const dim = profile.ambient_dim;
  if (dim) {
    const t = elapsedMs - (dim.startMs ?? 0);
    if (t >= 0) {
      const endFadeIn = dim.fadeInMs;
      const endHold = endFadeIn + dim.holdMs;
      const endFadeOut = endHold + dim.fadeOutMs;
      if (t < endFadeIn && dim.fadeInMs > 0) dimFactor = 1 + (dim.factor - 1) * (t / dim.fadeInMs);
      else if (t <= endHold) dimFactor = dim.factor;
      else if (t < endFadeOut && dim.fadeOutMs > 0) dimFactor = dim.factor + (1 - dim.factor) * ((t - endHold) / dim.fadeOutMs);
    }
  }
  out[CameraDirectorField.AmbientDimFactor] = dimFactor;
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

function evalLightDecay(u: number, decay: LightDecayCurve): number {
  const clamped = u <= 0 ? 0 : u >= 1 ? 1 : u;
  const inv = 1 - clamped;
  switch (decay) {
    case 'linear': return inv;
    case 'quadratic': return inv * inv;
    case 'exponential': return Math.exp(-4 * clamped) * (clamped < 1 ? 1 : 0);
    case 'pulse': return Math.sin(clamped * Math.PI);
  }
}

export function evaluateLightEmitters(
  lights: readonly LightEmitterSpec[] | undefined,
  socketPositions: Float32Array,
  elapsedMs: number,
  outBuffer: DynamicLightBuffer,
): number {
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
    const intensity = light.intensity * evalLightDecay(u, light.decay);
    if (intensity <= 0) continue;
    const sIdx = socketToIndex(light.socket) * 3;
    const base = count * V23_LIGHT_STRIDE_FLOATS;
    data[base] = socketPositions[sIdx];
    data[base + 1] = socketPositions[sIdx + 1];
    data[base + 2] = socketPositions[sIdx + 2];
    data[base + 3] = light.radiusPx;
    data[base + 4] = light.color[0];
    data[base + 5] = light.color[1];
    data[base + 6] = light.color[2];
    data[base + 7] = intensity;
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
