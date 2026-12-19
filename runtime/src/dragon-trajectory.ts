// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// 2-beat serpentine flight trajectory, Verlet-lagged spine ribbon, isometric head tilt/squash-stretch,
// and Zero-GC procedural ember/spark shedding for Hoa Long Pha Thien.
import { Container, Mesh, MeshGeometry, Texture } from 'pixi.js';

export const DRAGON_ISO_SQUASH = 1 / Math.sqrt(3);
export const DRAGON_BEAT1_END_FRAME = 35;
export const DRAGON_BEAT2_END_FRAME = 64;
export const DRAGON_IMPACT_FRAME = 65;
export const DRAGON_AFTER_FADE_END_FRAME = 84;

/** Layout of `DragonSpineGeometry.headTransform` (10 floats, preallocated). */
export const DRAGON_HEAD_TRANSFORM = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  STRETCH_ALONG: 4,
  SQUASH_PERP: 5,
  BANK_RAD: 6,
  PITCH_SHEAR: 7,
  VEL_X: 8,
  VEL_Y: 9,
  STRIDE: 10,
} as const;

const TWO_PI = Math.PI * 2;
const STRIDE = 6; // [screenX, screenY, altitudeZ, lateralDisp, waveDx, waveDy]

// Heading-dependent 3D isometric wave orientation for 8 screen-CW headings (0, 45, 90, 135, 180, 225, 270, 315).
// Layout per heading: [polarity, archGain, lateralGain, helixZGain, phaseRad]
// Top-down headings (N/NE/NW: 225, 270, 315) accentuate upward arch depth; bottom-up headings (S/SE/SW: 45, 90, 135)
// accentuate foreshortened lateral spiral diving toward the camera.
const HEADING_PROFILES = new Float32Array([
  /* 000 E  */  1, 1.00, 1.00, 0.90,  0.00,
  /* 045 SE */  1, 0.92, 1.12, 1.05,  0.35,
  /* 090 S  */  1, 0.86, 1.24, 1.15,  0.55,
  /* 135 SW */ -1, 0.92, 1.12, 1.05,  0.35,
  /* 180 W  */ -1, 1.00, 1.00, 0.90,  0.00,
  /* 225 NW */ -1, 1.16, 0.96, 0.85, -0.35,
  /* 270 N  */ -1, 1.22, 0.84, 0.78, -0.55,
  /* 315 NE */  1, 1.16, 0.96, 0.85, -0.35,
]);

// Indices into DragonSpineGeometry.state (Float64Array to prevent V8 HeapNumber boxing).
const ST_LAST_FRAME = 0;
const ST_CASTER_X = 1;
const ST_CASTER_Y = 2;
const ST_TARGET_X = 3;
const ST_TARGET_Y = 4;
const ST_HEADING = 5;
const ST_LAST_HEAD_Z = 6;
const ST_HEAD_VX = 7;
const ST_HEAD_VY = 8;
const ST_HEAD_VZ = 9;
const ST_SMOOTH_BANK = 10;
const ST_SMOOTH_PITCH = 11;

export function headingSlot(headingDeg: number): number {
  const norm = ((headingDeg % 360) + 360) % 360;
  return Math.round(norm / 45) & 7;
}

/**
 * Evaluates Hoa Long Pha Thien's 2-beat serpentine curve in isometric space (Zero-GC).
 * Beat 1 (F000-F035): coil/arch upward to gather momentum with slight lateral wave displacement.
 * Beat 2 (F036-F064): spiraling dive acceleration converging into Impact at F065.
 * Writes 6 floats at `out[outOffset..]`: [screenX, screenY, altitudeZ, lateralDisp, waveDx, waveDy].
 */
export function evaluateDragonPoint(
  out: Float32Array,
  outOffset: number,
  frame: number,
  casterX: number,
  casterY: number,
  targetX: number,
  targetY: number,
  headingDeg: number,
  squash = DRAGON_ISO_SQUASH,
): void {
  const f = frame < 0 ? 0 : frame > DRAGON_IMPACT_FRAME ? DRAGON_IMPACT_FRAME : frame;
  const dx = targetX - casterX;
  const dy = targetY - casterY;
  const invSquash = squash > 1e-6 ? 1 / squash : 1;
  const gx = dx;
  const gy = dy * invSquash;
  const groundDist = Math.sqrt(gx * gx + gy * gy);
  const invDist = groundDist > 1e-6 ? 1 / groundDist : 0;
  const fx = invDist ? gx * invDist : 1;
  const fy = invDist ? gy * invDist : 0;
  const px = -fy;
  const py = fx;

  const slot = headingSlot(headingDeg) * 5;
  const polarity = HEADING_PROFILES[slot];
  const archGain = HEADING_PROFILES[slot + 1];
  const lateralGain = HEADING_PROFILES[slot + 2];
  const helixZGain = HEADING_PROFILES[slot + 3];
  const phase = HEADING_PROFILES[slot + 4];

  const span = groundDist > 1e-6 ? groundDist : 360;
  const archHeight = Math.min(138, Math.max(62, span * 0.28)) * archGain;
  const coilLateral = Math.min(54, Math.max(22, span * 0.11)) * lateralGain * polarity;
  const diveLateral = Math.min(92, Math.max(38, span * 0.20)) * lateralGain * polarity;
  const diveHelixZ = Math.min(46, Math.max(18, span * 0.10)) * helixZGain;

  let progress: number;
  let lateral: number;
  let altitudeZ: number;

  if (f <= DRAGON_BEAT1_END_FRAME) {
    const u = f / DRAGON_BEAT1_END_FRAME;
    const smooth = u * u * (3 - 2 * u);
    progress = 0.14 * smooth - 0.055 * Math.sin(Math.PI * u);
    const rise = Math.sin(Math.PI * 0.5 * u);
    altitudeZ = archHeight * Math.pow(rise, 1.25);
    lateral = coilLateral * Math.sin(TWO_PI * u) * u;
  } else {
    const v = (f - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
    const accel = Math.pow(v, 1.65);
    progress = 0.14 + 0.86 * accel;
    const envelope = Math.pow(1 - v, 0.85);
    const spiralAngle = Math.PI * 3 * v;
    lateral = diveLateral * (Math.sin(spiralAngle) + 0.32 * Math.sin(phase) * Math.sin(TWO_PI * v)) * envelope;
    altitudeZ = archHeight * (1 - Math.pow(v, 1.45)) + diveHelixZ * Math.cos(spiralAngle + phase) * envelope * Math.sin(Math.PI * v);
    if (altitudeZ < 0) altitudeZ = 0;
  }

  const curveGx = gx * progress + px * lateral;
  const curveGy = gy * progress + py * lateral;
  const screenX = casterX + curveGx;
  const screenY = casterY + curveGy * squash - altitudeZ;

  // Linear baseline at the same frame for computing serpentine offset delta (0 at F000 and F065).
  const linearT = f / DRAGON_IMPACT_FRAME;
  const linearX = casterX + dx * linearT;
  const linearY = casterY + dy * linearT;

  out[outOffset] = screenX;
  out[outOffset + 1] = screenY;
  out[outOffset + 2] = altitudeZ;
  out[outOffset + 3] = lateral;
  out[outOffset + 4] = screenX - linearX;
  out[outOffset + 5] = screenY - linearY;
}

export interface DragonSpineOptions {
  segments?: number;
  maxHalfWidth?: number;
  trailSpanFrames?: number;
  emberCount?: number;
}

/**
 * Zero-GC procedural triangle-strip ribbon geometry builder backed by damped Verlet chain dynamics
 * and recycled Float32Array buffers. Computes per-frame dynamic squash/stretch and isometric
 * head banking/pitch tilt/shear matrix in `headTransform`.
 */
export class DragonSpineGeometry {
  readonly segments: number;
  readonly maxHalfWidth: number;
  readonly trailSpanFrames: number;
  readonly spine: Float32Array;
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly headSample = new Float32Array(STRIDE);
  readonly headTransform = new Float32Array(DRAGON_HEAD_TRANSFORM.STRIDE);
  /** Zero-GC input/output registers for `step()` (avoids V8 float-arg and float-return boxing). */
  readonly params = new Float64Array(7); // [frame, casterX, casterY, targetX, targetY, headingDeg, squash]
  readonly alphaBuf = new Float32Array(1);

  // Preallocated Verlet chain & scalar float state (0 B/frame runtime allocations).
  private readonly currX: Float32Array;
  private readonly currY: Float32Array;
  private readonly prevX: Float32Array;
  private readonly prevY: Float32Array;
  private readonly state = new Float64Array(12);
  private initialized = 0;

  constructor(options: DragonSpineOptions = {}) {
    const segments = Math.max(4, options.segments ?? 24);
    this.segments = segments;
    this.maxHalfWidth = options.maxHalfWidth ?? 28;
    this.trailSpanFrames = options.trailSpanFrames ?? 18;
    this.spine = new Float32Array(segments * STRIDE);
    this.positions = new Float32Array(segments * 4);
    this.uvs = new Float32Array(segments * 4);
    this.indices = new Uint32Array((segments - 1) * 6);

    this.currX = new Float32Array(segments);
    this.currY = new Float32Array(segments);
    this.prevX = new Float32Array(segments);
    this.prevY = new Float32Array(segments);
    this.state[ST_LAST_FRAME] = -1;
    this.resetHeadTransform();

    const invSeg = 1 / (segments - 1);
    for (let i = 0; i < segments; i++) {
      const u = i * invSeg;
      const vi = i * 4;
      this.uvs[vi] = u;
      this.uvs[vi + 1] = 0;
      this.uvs[vi + 2] = u;
      this.uvs[vi + 3] = 1;
    }
    for (let i = 0; i < segments - 1; i++) {
      const ii = i * 6;
      const v0 = i * 2;
      this.indices[ii] = v0;
      this.indices[ii + 1] = v0 + 1;
      this.indices[ii + 2] = v0 + 2;
      this.indices[ii + 3] = v0 + 1;
      this.indices[ii + 4] = v0 + 3;
      this.indices[ii + 5] = v0 + 2;
    }
  }

  private resetHeadTransform(): void {
    const ht = this.headTransform;
    ht[0] = 1; ht[1] = 0; ht[2] = 0; ht[3] = 1;
    ht[4] = 1; ht[5] = 1; ht[6] = 0; ht[7] = 0;
    ht[8] = 0; ht[9] = 0;
  }

  /** Resets the Verlet simulation state so a new cast or direction starts cleanly without velocity spikes. */
  reset(): void {
    this.initialized = 0;
    this.state.fill(0);
    this.state[ST_LAST_FRAME] = -1;
    this.resetHeadTransform();
  }

  /**
   * Recomputes the Verlet-simulated triangle-strip ribbon vertices and `headTransform` in-place from `this.params`.
   * Writes ribbon alpha (0..1) into `this.alphaBuf[0]`. Zero float arguments or return values -> 0 B/frame.
   */
  step(): void {
    const p = this.params;
    const frame = p[0];
    const casterX = p[1];
    const casterY = p[2];
    const targetX = p[3];
    const targetY = p[4];
    const headingDeg = p[5];
    const squash = p[6];
    const segments = this.segments;
    const invSeg = 1 / (segments - 1);
    const spine = this.spine;
    const positions = this.positions;
    const currX = this.currX;
    const currY = this.currY;
    const prevX = this.prevX;
    const prevY = this.prevY;
    const st = this.state;
    const ht = this.headTransform;
    const headFrame = frame < 0 ? 0 : frame > DRAGON_IMPACT_FRAME ? DRAGON_IMPACT_FRAME : frame;

    // Precompute isometric frame & heading profile once per update (no per-segment helper calls).
    const dx = targetX - casterX;
    const dy = targetY - casterY;
    const invSquash = squash > 1e-6 ? 1 / squash : 1;
    const gx = dx;
    const gy = dy * invSquash;
    const groundDist = Math.sqrt(gx * gx + gy * gy);
    const invDist = groundDist > 1e-6 ? 1 / groundDist : 0;
    const fx = invDist ? gx * invDist : 1;
    const fy = invDist ? gy * invDist : 0;
    const px = -fy;
    const py = fx;

    const slot = (Math.round((((headingDeg % 360) + 360) % 360) / 45) & 7) * 5;
    const polarity = HEADING_PROFILES[slot];
    const archGain = HEADING_PROFILES[slot + 1];
    const lateralGain = HEADING_PROFILES[slot + 2];
    const helixZGain = HEADING_PROFILES[slot + 3];
    const phase = HEADING_PROFILES[slot + 4];
    const sinPhase32 = 0.32 * Math.sin(phase);

    const span = groundDist > 1e-6 ? groundDist : 360;
    const archHeight = Math.min(138, Math.max(62, span * 0.28)) * archGain;
    const coilLateral = Math.min(54, Math.max(22, span * 0.11)) * lateralGain * polarity;
    const diveLateral = Math.min(92, Math.max(38, span * 0.20)) * lateralGain * polarity;
    const diveHelixZ = Math.min(46, Math.max(18, span * 0.10)) * helixZGain;
    const baseArcLen = Math.min(276, Math.max(118, span * 0.56));

    const screenDist = Math.sqrt(dx * dx + dy * dy);
    const baseDirX = screenDist > 1e-5 ? dx / screenDist : 1;
    const baseDirY = screenDist > 1e-5 ? dy / screenDist : 0;

    const configChanged = this.initialized === 0
      || casterX !== st[ST_CASTER_X]
      || casterY !== st[ST_CASTER_Y]
      || targetX !== st[ST_TARGET_X]
      || targetY !== st[ST_TARGET_Y]
      || headingDeg !== st[ST_HEADING];

    const dtFrames = configChanged ? -1 : frame - st[ST_LAST_FRAME];

    let simStartFrame = st[ST_LAST_FRAME];
    let simSteps = 0;
    let simSubDt = 0;

    if (configChanged || frame <= 0 || dtFrames < -0.5 || dtFrames > 6) {
      const seedStart = headFrame > 0.5 ? Math.max(0, headFrame - this.trailSpanFrames) : 0;
      let sProg: number;
      let sLat: number;
      let sAlt: number;
      if (seedStart <= DRAGON_BEAT1_END_FRAME) {
        const u = seedStart / DRAGON_BEAT1_END_FRAME;
        sProg = 0.14 * (u * u * (3 - 2 * u)) - 0.055 * Math.sin(Math.PI * u);
        sAlt = archHeight * Math.pow(Math.sin(Math.PI * 0.5 * u), 1.25);
        sLat = coilLateral * Math.sin(TWO_PI * u) * u;
      } else {
        const v = (seedStart - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
        sProg = 0.14 + 0.86 * Math.pow(v, 1.65);
        const env = Math.pow(1 - v, 0.85);
        const sp = Math.PI * 3 * v;
        sLat = diveLateral * (Math.sin(sp) + sinPhase32 * Math.sin(TWO_PI * v)) * env;
        sAlt = archHeight * (1 - Math.pow(v, 1.45)) + diveHelixZ * Math.cos(sp + phase) * env * Math.sin(Math.PI * v);
        if (sAlt < 0) sAlt = 0;
      }
      const sx0 = casterX + gx * sProg + px * sLat;
      const sy0 = casterY + (gy * sProg + py * sLat) * squash - sAlt;
      for (let i = 0; i < segments; i++) {
        currX[i] = sx0;
        currY[i] = sy0;
        prevX[i] = sx0;
        prevY[i] = sy0;
      }
      st[ST_LAST_HEAD_Z] = sAlt;
      st[ST_HEAD_VX] = 0;
      st[ST_HEAD_VY] = 0;
      st[ST_HEAD_VZ] = 0;
      st[ST_SMOOTH_BANK] = 0;
      st[ST_SMOOTH_PITCH] = 0;
      ht[0] = 1; ht[1] = 0; ht[2] = 0; ht[3] = 1;
      ht[4] = 1; ht[5] = 1; ht[6] = 0; ht[7] = 0;
      ht[8] = 0; ht[9] = 0;
      this.initialized = 1;

      if (frame > 0.5) {
        const totalSeek = frame - seedStart;
        simSteps = totalSeek > 24 ? 24 : totalSeek > 1 ? Math.ceil(totalSeek) : 1;
        simSubDt = totalSeek / simSteps;
        simStartFrame = seedStart;
      }
    } else if (dtFrames > 0) {
      simSteps = dtFrames > 1.5 ? (dtFrames > 4 ? 4 : Math.ceil(dtFrames)) : 1;
      simSubDt = dtFrames / simSteps;
      simStartFrame = st[ST_LAST_FRAME];
    }
    // When dtFrames === 0 (e.g. hit-stop freeze at F065), simSteps === 0 so Verlet state stays frozen.

    for (let s = 1; s <= simSteps; s++) {
      const subFrame = simStartFrame + s * simSubDt;
      const subHeadF = subFrame < 0 ? 0 : subFrame > DRAGON_IMPACT_FRAME ? DRAGON_IMPACT_FRAME : subFrame;
      let hProg: number;
      let hLat: number;
      let hz: number;
      if (subHeadF <= DRAGON_BEAT1_END_FRAME) {
        const u = subHeadF / DRAGON_BEAT1_END_FRAME;
        hProg = 0.14 * (u * u * (3 - 2 * u)) - 0.055 * Math.sin(Math.PI * u);
        hz = archHeight * Math.pow(Math.sin(Math.PI * 0.5 * u), 1.25);
        hLat = coilLateral * Math.sin(TWO_PI * u) * u;
      } else {
        const v = (subHeadF - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
        hProg = 0.14 + 0.86 * Math.pow(v, 1.65);
        const env = Math.pow(1 - v, 0.85);
        const sp = Math.PI * 3 * v;
        hLat = diveLateral * (Math.sin(sp) + sinPhase32 * Math.sin(TWO_PI * v)) * env;
        hz = archHeight * (1 - Math.pow(v, 1.45)) + diveHelixZ * Math.cos(sp + phase) * env * Math.sin(Math.PI * v);
        if (hz < 0) hz = 0;
      }
      const hx = casterX + gx * hProg + px * hLat;
      const hy = casterY + (gy * hProg + py * hLat) * squash - hz;

      const invDt = simSubDt > 1e-4 ? 1 / simSubDt : 1;
      const hvx = (hx - currX[0]) * invDt;
      const hvy = (hy - currY[0]) * invDt;
      const hvz = (hz - st[ST_LAST_HEAD_Z]) * invDt;
      const hax = hvx - st[ST_HEAD_VX];
      const hay = hvy - st[ST_HEAD_VY];
      st[ST_HEAD_VX] = hvx;
      st[ST_HEAD_VY] = hvy;
      st[ST_HEAD_VZ] = hvz;
      st[ST_LAST_HEAD_Z] = hz;

      const speed = Math.sqrt(hvx * hvx + hvy * hvy);
      let tx = baseDirX;
      let ty = baseDirY;
      if (speed > 0.25) {
        const invS = 1 / speed;
        tx = hvx * invS;
        ty = hvy * invS;
      }
      const nx = -ty;
      const ny = tx;
      const aLat = hax * nx + hay * ny;

      prevX[0] = hx - hvx * simSubDt;
      prevY[0] = hy - hvy * simSubDt;
      currX[0] = hx;
      currY[0] = hy;

      // Dynamic squash/stretch: Beat 1 (F000-035) squash along travel + expand perp; Beat 2 (F036-064) stretch along velocity.
      let stretchAlong = 1;
      let squashPerp = 1;
      let motionEnv = 0;
      if (subHeadF > 0 && subHeadF <= DRAGON_BEAT1_END_FRAME) {
        const u = subHeadF / DRAGON_BEAT1_END_FRAME;
        const coilEnv = Math.sin(Math.PI * u);
        motionEnv = coilEnv;
        stretchAlong = 1 - 0.12 * coilEnv;
        squashPerp = 1 + 0.14 * coilEnv;
      } else if (subHeadF > DRAGON_BEAT1_END_FRAME && subHeadF < DRAGON_IMPACT_FRAME) {
        const v = (subHeadF - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
        const diveEnv = Math.sin(Math.PI * v);
        motionEnv = diveEnv;
        const speedNorm = speed > 20 ? 1 : speed * 0.05;
        stretchAlong = 1 + 0.22 * diveEnv * (0.45 + 0.55 * speedNorm);
        squashPerp = 1 / Math.sqrt(stretchAlong);
      }

      const tailAdv = subFrame > DRAGON_IMPACT_FRAME
        ? Math.min(this.trailSpanFrames, (subFrame - DRAGON_IMPACT_FRAME) * 1.15)
        : 0;
      const actSpan = Math.max(0.5, Math.min(subHeadF > 1 ? subHeadF : 1, this.trailSpanFrames - tailAdv));
      const targetArcLen = Math.max(2, (actSpan / this.trailSpanFrames) * baseArcLen * stretchAlong);
      const segLen = targetArcLen * invSeg;

      // 1) Verlet inertia + centrifugal drag + soft isometric altitude guide.
      for (let i = 1; i < segments; i++) {
        const u = i * invSeg;
        const damp = Math.pow(0.87 - 0.05 * u, simSubDt);
        const vx = (currX[i] - prevX[i]) * damp;
        const vy = (currY[i] - prevY[i]) * damp;
        prevX[i] = currX[i];
        prevY[i] = currY[i];

        const whipWeight = (1 - u * 0.4) * Math.sin(Math.PI * (u < 0.8 ? u * 1.25 : 1));
        let centMag = -aLat * whipWeight * 0.44 * simSubDt;
        if (centMag < -10) centMag = -10;
        else if (centMag > 10) centMag = 10;

        const guideF = subHeadF - u * actSpan;
        const gf = guideF > 0 ? guideF : 0;
        let gProg: number;
        let gLat: number;
        let gAlt: number;
        if (gf <= DRAGON_BEAT1_END_FRAME) {
          const gu = gf / DRAGON_BEAT1_END_FRAME;
          gProg = 0.14 * (gu * gu * (3 - 2 * gu)) - 0.055 * Math.sin(Math.PI * gu);
          gAlt = archHeight * Math.pow(Math.sin(Math.PI * 0.5 * gu), 1.25);
          gLat = coilLateral * Math.sin(TWO_PI * gu) * gu;
        } else {
          const gv = (gf - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
          gProg = 0.14 + 0.86 * Math.pow(gv, 1.65);
          const genv = Math.pow(1 - gv, 0.85);
          const gsp = Math.PI * 3 * gv;
          gLat = diveLateral * (Math.sin(gsp) + sinPhase32 * Math.sin(TWO_PI * gv)) * genv;
          gAlt = archHeight * (1 - Math.pow(gv, 1.45)) + diveHelixZ * Math.cos(gsp + phase) * genv * Math.sin(Math.PI * gv);
          if (gAlt < 0) gAlt = 0;
        }
        const guideX = casterX + gx * gProg + px * gLat;
        const guideY = casterY + (gy * gProg + py * gLat) * squash - gAlt;
        const kGuide = (0.042 - 0.028 * u) * simSubDt;

        currX[i] = currX[i] + vx + nx * centMag + (guideX - currX[i]) * kGuide;
        currY[i] = currY[i] + vy + ny * centMag + (guideY - currY[i]) * kGuide;
      }

      // 2) Verlet distance/follow constraints (2 relaxation passes).
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 1; i < segments; i++) {
          const cdx = currX[i] - currX[i - 1];
          const cdy = currY[i] - currY[i - 1];
          const dist = Math.sqrt(cdx * cdx + cdy * cdy);
          if (dist > 1e-5) {
            const diff = ((dist - segLen) / dist) * 0.82;
            currX[i] -= cdx * diff;
            currY[i] -= cdy * diff;
          } else {
            currX[i] = currX[i - 1] - fx * segLen * 0.1;
            currY[i] = currY[i - 1] - fy * squash * segLen * 0.1;
          }
        }
      }

      // 3) Isometric head banking/tilt & pitch shear relative to isometric ellipse ratio (~0.577).
      const vLat = hvx * (-baseDirY) + hvy * baseDirX;
      let rawBank = ((vLat / 18) * 0.42 + (aLat / 12) * 0.18) * squash;
      if (rawBank < -0.26) rawBank = -0.26;
      else if (rawBank > 0.26) rawBank = 0.26;
      const targetBank = rawBank * motionEnv;

      let rawPitch = (-hvz / 12) * squash * 0.36;
      if (rawPitch < -0.22) rawPitch = -0.22;
      else if (rawPitch > 0.22) rawPitch = 0.22;
      const targetPitch = rawPitch * motionEnv;

      const smoothLerp = 1 - Math.pow(0.70, simSubDt);
      st[ST_SMOOTH_BANK] += (targetBank - st[ST_SMOOTH_BANK]) * smoothLerp;
      st[ST_SMOOTH_PITCH] += (targetPitch - st[ST_SMOOTH_PITCH]) * smoothLerp;

      const bank = subFrame >= DRAGON_IMPACT_FRAME ? 0 : st[ST_SMOOTH_BANK];
      const pitch = subFrame >= DRAGON_IMPACT_FRAME ? 0 : st[ST_SMOOTH_PITCH];

      const sa = stretchAlong * tx * tx + squashPerp * ty * ty;
      const sb = (stretchAlong - squashPerp) * tx * ty;
      const sd = stretchAlong * ty * ty + squashPerp * tx * tx;

      const cosB = Math.cos(bank);
      const sinB = Math.sin(bank);
      const ka = cosB;
      const kb = sinB * squash + pitch * 0.55;
      const kc = -sinB * squash + bank * 0.25;
      const kd = cosB;

      ht[0] = ka * sa + kc * sb;
      ht[1] = kb * sa + kd * sb;
      ht[2] = ka * sb + kc * sd;
      ht[3] = kb * sb + kd * sd;
      ht[4] = stretchAlong;
      ht[5] = squashPerp;
      ht[6] = bank;
      ht[7] = pitch;
      ht[8] = hvx;
      ht[9] = hvy;
    }

    st[ST_LAST_FRAME] = frame;
    st[ST_CASTER_X] = casterX;
    st[ST_CASTER_Y] = casterY;
    st[ST_TARGET_X] = targetX;
    st[ST_TARGET_Y] = targetY;
    st[ST_HEADING] = headingDeg;

    // Exact headSample for head sprite anchor offset (inlined, 0 B/frame).
    let hp: number;
    let hl: number;
    let ha: number;
    if (headFrame <= DRAGON_BEAT1_END_FRAME) {
      const u = headFrame / DRAGON_BEAT1_END_FRAME;
      hp = 0.14 * (u * u * (3 - 2 * u)) - 0.055 * Math.sin(Math.PI * u);
      ha = archHeight * Math.pow(Math.sin(Math.PI * 0.5 * u), 1.25);
      hl = coilLateral * Math.sin(TWO_PI * u) * u;
    } else {
      const v = (headFrame - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME);
      hp = 0.14 + 0.86 * Math.pow(v, 1.65);
      const env = Math.pow(1 - v, 0.85);
      const sp = Math.PI * 3 * v;
      hl = diveLateral * (Math.sin(sp) + sinPhase32 * Math.sin(TWO_PI * v)) * env;
      ha = archHeight * (1 - Math.pow(v, 1.45)) + diveHelixZ * Math.cos(sp + phase) * env * Math.sin(Math.PI * v);
      if (ha < 0) ha = 0;
    }
    const headScreenX = casterX + gx * hp + px * hl;
    const headScreenY = casterY + (gy * hp + py * hl) * squash - ha;
    const headLinT = headFrame / DRAGON_IMPACT_FRAME;
    const hs = this.headSample;
    hs[0] = headScreenX;
    hs[1] = headScreenY;
    hs[2] = ha;
    hs[3] = hl;
    hs[4] = headScreenX - (casterX + dx * headLinT);
    hs[5] = headScreenY - (casterY + dy * headLinT);

    spine[0] = hs[0];
    spine[1] = hs[1];
    spine[2] = hs[2];
    spine[3] = hs[3];
    spine[4] = hs[4];
    spine[5] = hs[5];

    const tailAdvance = frame > DRAGON_IMPACT_FRAME
      ? Math.min(this.trailSpanFrames, (frame - DRAGON_IMPACT_FRAME) * 1.15)
      : 0;
    const activeSpan = Math.max(0.5, Math.min(headFrame, this.trailSpanFrames - tailAdvance));

    for (let i = 1; i < segments; i++) {
      const outOffset = i * STRIDE;
      const sx = currX[i];
      const sy = currY[i];
      const f = headFrame - i * invSeg * activeSpan;
      const linearT = (f > 0 ? f : 0) / DRAGON_IMPACT_FRAME;
      spine[outOffset] = sx;
      spine[outOffset + 1] = sy;
      spine[outOffset + 2] = ha * (1 - i * invSeg);
      spine[outOffset + 3] = hl * (1 - i * invSeg);
      spine[outOffset + 4] = sx - (casterX + dx * linearT);
      spine[outOffset + 5] = sy - (casterY + dy * linearT);
    }

    let alpha = 1;
    if (frame <= 0) {
      alpha = 0;
    } else if (frame < 5) {
      alpha = frame / 5;
    } else if (frame > DRAGON_IMPACT_FRAME) {
      const fade = (frame - DRAGON_IMPACT_FRAME) / (DRAGON_AFTER_FADE_END_FRAME - DRAGON_IMPACT_FRAME);
      alpha = fade >= 1 ? 0 : (1 - fade) * (1 - fade);
    }

    const beatBoost = headFrame > DRAGON_BEAT1_END_FRAME
      ? 1 + 0.25 * ((headFrame - DRAGON_BEAT1_END_FRAME) / (DRAGON_IMPACT_FRAME - DRAGON_BEAT1_END_FRAME))
      : 0.72 + 0.28 * (headFrame / DRAGON_BEAT1_END_FRAME);
    const perpScale = ht[DRAGON_HEAD_TRANSFORM.SQUASH_PERP];

    for (let i = 0; i < segments; i++) {
      const curr = i * STRIDE;
      const prev = (i > 0 ? i - 1 : 0) * STRIDE;
      const next = (i < segments - 1 ? i + 1 : segments - 1) * STRIDE;
      const cx = spine[curr];
      const cy = spine[curr + 1];
      const stx = spine[prev] - spine[next];
      const sty = spine[prev + 1] - spine[next + 1];
      const len = Math.sqrt(stx * stx + sty * sty);
      let snx = 0;
      let sny = -1;
      if (len > 1e-5) {
        const inv = 1 / len;
        snx = -sty * inv;
        sny = stx * inv;
      }

      const u = i * invSeg; // 0 = head, 1 = tail
      // Rounded snout near head (u=0..0.12), full fiery body (0.12..0.45), long serpentine taper to tail (1.0).
      const headCap = u < 0.12 ? 0.35 + 0.65 * (u / 0.12) : 1;
      const tailTaper = Math.pow(1 - u, 1.35);
      // Apply dynamic perpendicular squash/stretch expansion strongest in mid-body/neck.
      const bodyPerp = 1 + (perpScale - 1) * (1 - u * 0.55);
      const halfW = this.maxHalfWidth * beatBoost * headCap * tailTaper * bodyPerp;

      const vi = i * 4;
      positions[vi] = cx + snx * halfW;
      positions[vi + 1] = cy + sny * halfW;
      positions[vi + 2] = cx - snx * halfW;
      positions[vi + 3] = cy - sny * halfW;
    }

    this.alphaBuf[0] = alpha;
  }

  /**
   * Convenience wrapper around `step()` that sets `params` and returns `alphaBuf[0]`.
   */
  update(
    frame: number,
    casterX: number,
    casterY: number,
    targetX: number,
    targetY: number,
    headingDeg: number,
    squash = DRAGON_ISO_SQUASH,
  ): number {
    const p = this.params;
    p[0] = frame;
    p[1] = casterX;
    p[2] = casterY;
    p[3] = targetX;
    p[4] = targetY;
    p[5] = headingDeg;
    p[6] = squash;
    this.step();
    return this.alphaBuf[0];
  }
}

/**
 * Zero-GC procedural ember & spark quad-batch geometry shed from the dragon's neck
 * (to mask the head-to-ribbon seam) and along the Verlet spine.
 */
export class DragonEmberGeometry {
  readonly capacity: number;
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;

  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly kind: Uint8Array;
  private readonly state = new Float64Array(2); // [lastFrame, emitAccum]

  private cursor = 0;
  private rng = 0x9e3779b9;
  activeCount = 0;

  constructor(capacity = 48) {
    const cap = Math.max(8, capacity | 0);
    this.capacity = cap;
    this.positions = new Float32Array(cap * 8);
    this.uvs = new Float32Array(cap * 8);
    this.indices = new Uint32Array(cap * 6);

    this.px = new Float32Array(cap);
    this.py = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.kind = new Uint8Array(cap);
    this.state[0] = -1;

    for (let i = 0; i < cap; i++) {
      const ui = i * 8;
      this.uvs[ui] = 0; this.uvs[ui + 1] = 0;
      this.uvs[ui + 2] = 1; this.uvs[ui + 3] = 0;
      this.uvs[ui + 4] = 1; this.uvs[ui + 5] = 1;
      this.uvs[ui + 6] = 0; this.uvs[ui + 7] = 1;

      const ii = i * 6;
      const v0 = i * 4;
      this.indices[ii] = v0;
      this.indices[ii + 1] = v0 + 1;
      this.indices[ii + 2] = v0 + 2;
      this.indices[ii + 3] = v0;
      this.indices[ii + 4] = v0 + 2;
      this.indices[ii + 5] = v0 + 3;
    }
  }

  reset(): void {
    this.positions.fill(0);
    this.age.fill(0);
    this.life.fill(0);
    this.cursor = 0;
    this.state[0] = -1;
    this.state[1] = 0;
    this.activeCount = 0;
  }

  /**
   * Advances procedural ember/spark shedding using `spineGeom.params[0]` (frame) and `spineGeom.params[6]` (squash)
   * with zero float arguments across the call boundary (0 B/frame).
   */
  step(spineGeom: DragonSpineGeometry): number {
    const frame = spineGeom.params[0];
    const squash = spineGeom.params[6];
    const st = this.state;
    const lastF = st[0];
    if (frame <= 0 || frame < lastF - 0.5) {
      this.reset();
      st[0] = frame;
      return 0;
    }

    const dtRaw = lastF < 0 ? 1 : frame - lastF;
    st[0] = frame;
    if (dtRaw === 0) return this.activeCount; // Frozen during hit-stop.

    const dt = dtRaw > 2.5 ? 2.5 : dtRaw;
    const spine = spineGeom.spine;
    const segments = spineGeom.segments;
    const ht = spineGeom.headTransform;
    const hvx = ht[DRAGON_HEAD_TRANSFORM.VEL_X];
    const hvy = ht[DRAGON_HEAD_TRANSFORM.VEL_Y];
    const cap = this.capacity;

    // Emit neck seam embers + ribbon spine sparks while in flight (F001..F064).
    if (frame > 0.5 && frame < DRAGON_IMPACT_FRAME) {
      const rate = frame > DRAGON_BEAT1_END_FRAME ? 2.6 : 1.7;
      st[1] += dt * rate;
      let toEmit = st[1] | 0;
      if (toEmit > 4) toEmit = 4;
      st[1] -= toEmit;

      let rng = this.rng;
      let cur = this.cursor;
      const invU32 = 2.3283064365386963e-10;

      for (let e = 0; e < toEmit; e++) {
        const idx = cur;
        cur = cur + 1 < cap ? cur + 1 : 0;

        if ((e & 1) === 0) {
          // Neck seam ember: segments 1..3 mask the head-to-ribbon junction.
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r0 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r1 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r2 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r3 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r4 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r5 = rng * invU32;

          const segIdx = 1 + ((r0 * 3) | 0);
          const si = (segIdx < segments ? segIdx : segments - 1) * STRIDE;
          this.px[idx] = spine[si] + (r1 - 0.5) * 14;
          this.py[idx] = spine[si + 1] + (r2 - 0.5) * 14 * squash;
          this.vx[idx] = hvx * 0.28 + (r3 - 0.5) * 3.4;
          this.vy[idx] = hvy * 0.28 + (r4 - 0.5) * 2.6 - 0.8;
          this.age[idx] = 0;
          this.life[idx] = 10 + r5 * 10;
          this.size[idx] = 4.2 + r0 * 3.2;
          this.kind[idx] = 0;
        } else {
          // Spine spark: shed along segments 3..(segments - 4) with outward normal spray.
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r0 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r1 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r2 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r3 = rng * invU32;
          rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
          const r4 = rng * invU32;

          const maxSeg = segments > 7 ? segments - 3 : 4;
          const segIdx = 3 + ((r0 * (maxSeg - 3)) | 0);
          const si = segIdx * STRIDE;
          const prevSi = (segIdx - 1) * STRIDE;
          const tdx = spine[prevSi] - spine[si];
          const tdy = spine[prevSi + 1] - spine[si + 1];
          const tlen = Math.sqrt(tdx * tdx + tdy * tdy);
          const invT = tlen > 1e-4 ? 1 / tlen : 0;
          const nx = invT ? -tdy * invT : 0;
          const ny = invT ? tdx * invT : -1;
          const side = r1 < 0.5 ? -1 : 1;
          const spread = 1.6 + r2 * 2.8;
          const offset = 4 + r3 * 8;
          this.px[idx] = spine[si] + nx * side * offset;
          this.py[idx] = spine[si + 1] + ny * side * offset;
          this.vx[idx] = -tdx * 0.12 + nx * side * spread;
          this.vy[idx] = -tdy * 0.12 + ny * side * spread - 0.65;
          this.age[idx] = 0;
          this.life[idx] = 8 + r4 * 11;
          this.size[idx] = 2.2 + r2 * 2.4;
          this.kind[idx] = 1;
        }
      }
      this.rng = rng;
      this.cursor = cur;
    }

    // Integrate active embers and rebuild quad vertices in-place.
    const pos = this.positions;
    const drag = Math.pow(0.92, dt);
    let alive = 0;

    for (let i = 0; i < cap; i++) {
      const life = this.life[i];
      const pi = i * 8;
      if (life <= 0) {
        pos[pi] = pos[pi + 1] = pos[pi + 2] = pos[pi + 3] = 0;
        pos[pi + 4] = pos[pi + 5] = pos[pi + 6] = pos[pi + 7] = 0;
        continue;
      }
      const nextAge = this.age[i] + dt;
      if (nextAge >= life) {
        this.life[i] = 0;
        pos[pi] = pos[pi + 1] = pos[pi + 2] = pos[pi + 3] = 0;
        pos[pi + 4] = pos[pi + 5] = pos[pi + 6] = pos[pi + 7] = 0;
        continue;
      }
      this.age[i] = nextAge;
      const vx = this.vx[i] * drag;
      const vy = this.vy[i] * drag - 0.16 * dt;
      this.vx[i] = vx;
      this.vy[i] = vy;
      const x = this.px[i] + vx * dt;
      const y = this.py[i] + vy * dt;
      this.px[i] = x;
      this.py[i] = y;

      const t = nextAge / life;
      const fade = (1 - t) * (1 - t);
      const halfW = this.size[i] * (0.35 + 0.65 * fade);
      const isSpark = this.kind[i] === 1;
      const spd = Math.sqrt(vx * vx + vy * vy);
      let ux = 1;
      let uy = 0;
      if (spd > 1e-4) {
        ux = vx / spd;
        uy = vy / spd;
      }
      const wx = -uy;
      const wy = ux;
      const spdBoost = spd * 0.25;
      const halfL = isSpark ? halfW * (1.8 + (spdBoost > 2.2 ? 2.2 : spdBoost)) : halfW * 1.25;

      const lx = ux * halfL;
      const ly = uy * halfL;
      const rx = wx * halfW;
      const ry = wy * halfW;

      pos[pi]     = x - lx - rx; pos[pi + 1] = y - ly - ry;
      pos[pi + 2] = x + lx - rx; pos[pi + 3] = y + ly - ry;
      pos[pi + 4] = x + lx + rx; pos[pi + 5] = y + ly + ry;
      pos[pi + 6] = x - lx + rx; pos[pi + 7] = y - ly + ry;
      alive++;
    }

    this.activeCount = alive;
    return alive;
  }

  /**
   * Convenience wrapper around `step()` that sets `spineGeom.params[0]` and `[6]` if needed.
   */
  update(spineGeom: DragonSpineGeometry, frame: number, squash = DRAGON_ISO_SQUASH): number {
    spineGeom.params[0] = frame;
    spineGeom.params[6] = squash;
    return this.step(spineGeom);
  }
}

let cachedFireRibbonTexture: Texture | null = null;
let cachedEmberTexture: Texture | null = null;

function fireRibbonTexture(): Texture {
  if (cachedFireRibbonTexture) return cachedFireRibbonTexture;
  if (typeof document === 'undefined') return (cachedFireRibbonTexture = Texture.WHITE);
  const w = 64, h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h; // 0..1 across width
    const edge = 1 - Math.abs(v * 2 - 1); // 0 at edges, 1 at spine center
    const core = Math.pow(edge, 1.8);
    const halo = Math.pow(edge, 0.7);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w; // 0 = head, 1 = tail
      const heat = 1 - u * 0.72;
      const wave = 0.88 + 0.12 * Math.sin(u * Math.PI * 6 + v * Math.PI * 2);
      const r = Math.min(255, Math.round((255 * halo * (0.85 + 0.15 * heat)) * wave));
      const g = Math.min(255, Math.round((90 * halo + 165 * core * heat) * wave));
      const b = Math.min(255, Math.round((15 * halo + 190 * Math.pow(core, 2.2) * heat)));
      const a = Math.min(255, Math.round(255 * Math.pow(edge, 1.15) * (1 - u * 0.85)));
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return (cachedFireRibbonTexture = Texture.from(canvas));
}

function emberSparkTexture(): Texture {
  if (cachedEmberTexture) return cachedEmberTexture;
  if (typeof document === 'undefined') return (cachedEmberTexture = Texture.WHITE);
  const s = 16;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const half = s * 0.5;
  for (let y = 0; y < s; y++) {
    const dy = (y + 0.5 - half) / half;
    for (let x = 0; x < s; x++) {
      const dx = (x + 0.5 - half) / half;
      const r2 = dx * dx + dy * dy;
      const radial = r2 >= 1 ? 0 : 1 - Math.sqrt(r2);
      const core = Math.pow(radial, 2.2);
      const halo = Math.pow(radial, 0.9);
      const i = (y * s + x) * 4;
      img.data[i] = Math.min(255, Math.round(255 * halo));
      img.data[i + 1] = Math.min(255, Math.round(135 * halo + 120 * core));
      img.data[i + 2] = Math.min(255, Math.round(25 * halo + 220 * core));
      img.data[i + 3] = Math.min(255, Math.round(255 * Math.pow(radial, 1.3)));
    }
  }
  ctx.putImageData(img, 0, 0);
  return (cachedEmberTexture = Texture.from(canvas));
}

/**
 * PixiJS 8 Mesh wrapper around DragonSpineGeometry + DragonEmberGeometry:
 * additive fire ribbon + additive procedural neck/spine ember shedding, zero per-frame allocations.
 */
export class DragonRibbonMesh {
  readonly spine: DragonSpineGeometry;
  readonly geometry: MeshGeometry;
  readonly mesh: Mesh;
  readonly embers: DragonEmberGeometry;
  readonly emberGeometry: MeshGeometry;
  readonly emberMesh: Mesh;
  readonly container: Container;

  constructor(options: DragonSpineOptions = {}) {
    this.spine = new DragonSpineGeometry(options);
    this.geometry = new MeshGeometry({
      positions: this.spine.positions,
      uvs: this.spine.uvs,
      indices: this.spine.indices,
    });
    this.mesh = new Mesh({ geometry: this.geometry, texture: fireRibbonTexture() });
    this.mesh.blendMode = 'add';
    this.mesh.visible = false;

    this.embers = new DragonEmberGeometry(options.emberCount ?? 48);
    this.emberGeometry = new MeshGeometry({
      positions: this.embers.positions,
      uvs: this.embers.uvs,
      indices: this.embers.indices,
    });
    this.emberMesh = new Mesh({ geometry: this.emberGeometry, texture: emberSparkTexture() });
    this.emberMesh.blendMode = 'add';
    this.emberMesh.visible = false;

    this.container = new Container();
    this.container.addChild(this.mesh, this.emberMesh);
  }

  update(
    frame: number,
    casterX: number,
    casterY: number,
    targetX: number,
    targetY: number,
    headingDeg: number,
    squash = DRAGON_ISO_SQUASH,
  ): void {
    const p = this.spine.params;
    p[0] = frame;
    p[1] = casterX;
    p[2] = casterY;
    p[3] = targetX;
    p[4] = targetY;
    p[5] = headingDeg;
    p[6] = squash;
    this.spine.step();
    const alpha = this.spine.alphaBuf[0];
    this.mesh.alpha = alpha;
    this.mesh.visible = alpha > 0.005;
    if (this.mesh.visible) {
      this.geometry.getBuffer('aPosition').update();
    }

    const activeEmbers = this.embers.step(this.spine);
    this.emberMesh.visible = activeEmbers > 0;
    if (activeEmbers > 0) {
      this.emberGeometry.getBuffer('aPosition').update();
    }
  }

  destroy(): void {
    this.container.removeFromParent();
    this.mesh.destroy();
    this.geometry.destroy();
    this.emberMesh.destroy();
    this.emberGeometry.destroy();
    this.container.destroy();
  }
}
