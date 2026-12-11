// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// SkillState: every per-frame computation of a spawned skill, written into flat tables. No Pixi here: `SkillRuntime`
// (runtime.ts) hands this class the SpriteTable rows and mesh vertex buffers, then flushes them; tests drive it bare.
//
// Zero-GC shape (docs/zero-gc-pixi-helper.md, docs/studio/skill-factory.md):
//  - one TimelinePool slot per live cast; every per-cast value is a column of a typed array indexed by slot;
//  - one pass per module, built once (FramePasses in the runtime); a pass takes no argument but `this` and reads its
//    module index from a field, so no double crosses a call;
//  - easing, noise and envelopes are written out inline (a helper returning a fraction would box it when not inlined);
//  - expensive structure (bolt points) is regenerated in place, only on its flicker epoch (HR-3.6, HR-3.7).
import { COL_ALPHA, COL_ROTATION, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, SPRITE_STRIDE, TimelinePool } from '../zero-gc.js';
import {
  BEAT_HOLD, GROUND_SQUASH, HEADINGS, I_BRANCHES, I_CLOCK_CAST, I_COUNT, I_DIRECTIONAL, I_EASE, I_FRAME0, I_FRAMES, I_GROUND,
  I_LAYER, I_LOOP, I_MESH0, I_MESHES, I_MOTION, I_ON_HIT, I_ROTATE, I_ROW0, I_SCREEN_PLANE, I_SOCKET, I_SOURCE_ORBIT, I_STRIDE, I_TO,
  I_TYPE, I_VERTS, MOD_BOLT, MOD_FLASH, MOD_FLIPBOOK, MOD_PARTICLES, MOD_RIBBON, MOD_RING, P_ALPHA, P_ARC, P_DURATION, P_FADE_IN, P_FADE_OUT,
  P_FLICKER, P_FPS, P_JITTER, P_OFF_ACROSS, P_OFF_ALONG, P_OFF_Z, P_PEAK, P_PHASE, P_R0, P_R1, P_ROUGH, P_S0, P_S1, P_SPIN, P_SPREAD,
  P_STAGGER, P_START, P_STRIDE, P_TH0, P_TH1, P_TURNS, P_W, P_Z0, P_Z1, SOCKET_PATH_HEAD, A15_SUBMIT_AFTER_OUTPUT_MS,
  type CompiledSkill,
} from './recipe.js';

/** `cast()` input columns. Write them, then call `cast()`. */
export const IN_CASTER_X = 0, IN_CASTER_Y = 1, IN_TARGET_X = 2, IN_TARGET_Y = 3, IN_CASTER_H = 4, IN_TARGET_H = 5,
  /** Gameplay contact on the cast clock, ms; NaN = the recipe's nominal contact (preview, replays). */
  IN_CONTACT_MS = 6,
  /** 1 = no admitted contact (whiff, HR-6.15): no hold, no impact modules, no impact cues. */
  IN_WHIFF = 7,
  /** Integer seed (deterministic noise per cast, HR-3.5). */
  IN_SEED = 8;
export const IN_STRIDE = 9;
/** Sockets per slot (recipe SOCKETS order), x and y in the parent's space. */
const SOCKET_COUNT = 7;
/** Chest height as a fraction of the unit height (HR-6.9 body sockets, pack anchors `chest`). */
export const CHEST_FRACTION = 0.55;
/** Duration a slot holds until `setup()` writes the real one (a small integer, see `cast()`). */
const PENDING_MS = 1 << 29;
const NOISE = 1024, NOISE_MASK = NOISE - 1, TAU = Math.PI * 2, SQ = GROUND_SQUASH;
const BACK_C1 = 1.70158, BACK_C3 = BACK_C1 + 1;

export interface SkillStateOptions {
  /** Per layer (ground, body, screen): SpriteTable rows and frame columns to write. Allocated here when absent (tests). */
  rows?: readonly [Float64Array, Float64Array, Float64Array];
  frames?: readonly [Int32Array, Int32Array, Int32Array];
  /** One vertex buffer per mesh (slot-major: mesh `slot * meshesPerCast + k`). Allocated here when absent. */
  vertices?: readonly Float32Array[];
  /** Pixel scale of the whole skill (recipes are authored at scale 1). */
  scale?: number;
  /** Apply the 19.44 ms A15 offset to cue triggers (WebKit's audio clock, `isWebKitAudioClock()`). */
  webkit?: boolean;
  /** Frame index of the flash texture in the layer tables' frame list (the runtime appends a white texture). */
  flashFrame?: number;
}

export class SkillState {
  readonly skill: CompiledSkill;
  readonly capacity: number;
  /** `cast()` input (IN_* columns). */
  readonly input = new Float64Array(IN_STRIDE);
  /** `advance()` input: elapsed display ms. Shared with the TimelinePool. */
  readonly dt: Float64Array;
  /** Viewport centre x, y and size w, h in the screen layer's space (flash, `viewport_center`). Written by the caller. */
  readonly viewport = Float64Array.of(480, 360, 960, 720);
  /** Camera offset x, y for this frame: the strongest live cast's shake, never a sum (HR-3.9, HR-3.12). */
  readonly shake = new Float64Array(2);
  /** Live casts currently inside their hit-stop: freeze the actors while > 0 (HR-3.10). */
  frozenCount = 0;
  /**
   * Procedural detail under VRAM pressure (engine-architecture.md section 2, rule 7): particle modules draw one particle in
   * `1 << particleShift` (0: all, 1: every second, 2: every fourth), the others hidden. The ring and fan layouts keep their
   * spacing because the kept particles keep their index. Set between frames (`SkillRuntime.setDetail`), an integer.
   */
  particleShift = 0;
  /**
   * Audio schedule per slot: for cue i of slot s, `cues[(s * cueCount + i) * 2]` is the visual ms and `+ 1` the trigger ms,
   * both from the cast origin (NaN: skipped, a whiff's contact and impact cues). Written by the first `clock()` after
   * `cast()`; the slots set up this frame are `cueSlots[0 .. cueSlotCount)`. Hand them to the audio scheduler then.
   */
  readonly cues: Float64Array;
  readonly cueSlots: Int32Array;
  cueSlotCount = 0;
  /** Copied `input` of casts not set up yet, and the flag per slot. */
  private readonly pending: Float64Array;
  private readonly init: Uint8Array;
  readonly pool: TimelinePool;
  readonly rows: readonly [Float64Array, Float64Array, Float64Array];
  readonly frames: readonly [Int32Array, Int32Array, Int32Array];
  readonly vertices: readonly Float32Array[];
  /** Per mesh: alpha (<= 0 hides), and 1 when its vertices changed this frame. */
  readonly meshAlpha: Float64Array;
  readonly meshDirty: Uint8Array;
  // Per slot columns.
  readonly contact: Float64Array; readonly hold: Float64Array; readonly whiff: Uint8Array; readonly anim: Float64Array;
  readonly heading: Uint8Array; readonly hc: Float64Array; readonly hs: Float64Array; readonly screenAngle: Float64Array;
  readonly seed: Int32Array; readonly sockets: Float64Array;
  /** Release path per slot: P0 (x, y, z) relative to the caster's feet in world px, P1, and the world-to-target vector. */
  private readonly geo: Float64Array;
  /** Ribbon histories: per (ribbon module, slot), `points` samples of x, y; head index and count. */
  private readonly hist: Float64Array[] = [];
  private readonly histHead: Int32Array;
  private readonly histCount: Int32Array;
  /** Bolt points scratch (main strike), and last generated flicker epoch per (module, slot). */
  private readonly boltPts: Float64Array;
  private readonly boltEpoch: Int32Array;
  private readonly noise = new Float64Array(NOISE);
  private readonly k: number;
  private readonly webkit: boolean;
  private readonly flashFrame: number;
  private readonly rowsPerCast: Int32Array;
  private readonly meshesPerCast: number;
  /** Module the current pass draws (set by the runtime's pass before calling the kernel). */
  current = 0;

  constructor(skill: CompiledSkill, options: SkillStateOptions = {}) {
    const c = this.capacity = skill.castsCapacity, n = skill.moduleCount;
    this.skill = skill; this.k = options.scale ?? 1; this.webkit = !!options.webkit; this.flashFrame = options.flashFrame ?? 0;
    this.pool = new TimelinePool(c); this.dt = this.pool.dt;
    this.rowsPerCast = skill.rowsPerCast; this.meshesPerCast = skill.meshesPerCast;
    const rpc = skill.rowsPerCast;
    this.rows = options.rows ?? [new Float64Array(c * rpc[0] * SPRITE_STRIDE), new Float64Array(c * rpc[1] * SPRITE_STRIDE), new Float64Array(c * rpc[2] * SPRITE_STRIDE)];
    this.frames = options.frames ?? [new Int32Array(c * rpc[0]), new Int32Array(c * rpc[1]), new Int32Array(c * rpc[2])];
    for (let l = 0; l < 3; l++) if (this.rows[l].length !== c * rpc[l] * SPRITE_STRIDE || this.frames[l].length !== c * rpc[l]) throw RangeError(`SkillState: layer ${l} tables do not match the recipe`);
    const meshVerts = new Int32Array(skill.meshesPerCast);
    for (let m = 0; m < n; m++) { const I = m * I_STRIDE; for (let j = 0; j < skill.ints[I + I_MESHES]; j++) meshVerts[skill.ints[I + I_MESH0] + j] = skill.ints[I + I_VERTS]; }
    const verts: Float32Array[] = [];
    for (let s = 0; s < c; s++) for (let j = 0; j < skill.meshesPerCast; j++) verts.push(options.vertices?.[s * skill.meshesPerCast + j] ?? new Float32Array(meshVerts[j] * 2));
    for (let i = 0; i < verts.length; i++) if (verts[i].length < meshVerts[i % skill.meshesPerCast] * 2) throw RangeError('SkillState: a mesh vertex buffer is too small');
    this.vertices = verts;
    this.meshAlpha = new Float64Array(verts.length); this.meshDirty = new Uint8Array(verts.length);
    this.contact = new Float64Array(c); this.hold = new Float64Array(c); this.whiff = new Uint8Array(c); this.anim = new Float64Array(c);
    this.heading = new Uint8Array(c); this.hc = new Float64Array(c); this.hs = new Float64Array(c); this.screenAngle = new Float64Array(c);
    this.seed = new Int32Array(c); this.sockets = new Float64Array(c * SOCKET_COUNT * 2); this.geo = new Float64Array(c * 8);
    let maxPts = 2;
    for (let m = 0; m < n; m++) {
      const I = m * I_STRIDE, type = skill.ints[I + I_TYPE];
      if (type === MOD_RIBBON) this.hist.push(new Float64Array(c * skill.ints[I + I_COUNT] * 2)); else this.hist.push(new Float64Array(0));
      if (type === MOD_BOLT) maxPts = Math.max(maxPts, skill.ints[I + I_COUNT]);
    }
    this.histHead = new Int32Array(n * c); this.histCount = new Int32Array(n * c);
    this.boltPts = new Float64Array(maxPts * 2); this.boltEpoch = new Int32Array(n * c).fill(-1);
    // Deterministic noise table (mulberry32 seeded by an FNV-1a hash of the skill id).
    let h = 2166136261;
    for (let i = 0; i < skill.id.length; i++) { h ^= skill.id.charCodeAt(i); h = Math.imul(h, 16777619); }
    let st = h >>> 0;
    for (let i = 0; i < NOISE; i++) {
      st = (st + 0x6d2b79f5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      this.noise[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    this.cues = new Float64Array(c * skill.cueIds.length * 2); this.cueSlots = new Int32Array(c);
    this.pending = new Float64Array(c * IN_STRIDE); this.init = new Uint8Array(c);
    for (let l = 0; l < 3; l++) { const v = this.rows[l]; for (let i = COL_ALPHA; i < v.length; i += SPRITE_STRIDE) v[i] = -1; }
  }

  get live(): number { return this.pool.liveCount; }

  /**
   * Starts a cast from `input`; returns its slot, or -1 when every slot is live (HR-3.14: the caller drops it or ends the
   * oldest). Only copies `input` (one typed-array copy, no double arithmetic): a cast is rare, so this function runs
   * unoptimized, where every double it computed would be a heap number. The setup (heading, sockets, path, beats, cue
   * schedule) runs in the next `clock()`, which is hot and optimized. Read the cue schedule after that `advance()`.
   */
  cast(): number {
    // begin(), not spawn(): spawn() reads its duration and speed back out of a Float64Array, and a rare path runs in the
    // interpreter, where each such read can be a heap number (48 B per cast, gate --chromium-like). PENDING_MS is a small
    // integer constant; setup() writes the real duration from optimized code.
    const slot = this.pool.begin(PENDING_MS);
    if (slot < 0) return -1;
    this.pending.set(this.input, slot * IN_STRIDE);
    this.init[slot] = 1;
    return slot;
  }

  /** Setup of casts started since the last frame (part of `clock()`): all double math happens here, optimized. */
  private setup(): void {
    /* zero-gc:begin SkillState.setup */
    const pool = this.pool, s = this.skill, b = s.recipe.beats, k = this.k, src = this.pending, sk = this.sockets, g = this.geo;
    const nc = s.cueIds.length, cue = s.cues, out = this.cues, off = this.webkit ? A15_SUBMIT_AFTER_OUTPUT_MS : 0;
    this.cueSlotCount = 0;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j];
      if (this.init[slot] !== 1) continue;
      this.init[slot] = 0;
      const o = slot * IN_STRIDE, whiff = src[o + IN_WHIFF] > 0;
      // Contact: gameplay's time if given (never before the release starts), else the nominal one (HR-6.5).
      let contact = src[o + IN_CONTACT_MS];
      if (!(contact === contact)) contact = s.contactMs;
      if (contact < b.telegraph) contact = b.telegraph;
      const hold = whiff ? 0 : s.hitStopMs, end = contact + hold + b.impact + b.dissipate;
      pool.duration[slot] = end;
      this.contact[slot] = contact; this.hold[slot] = hold; this.whiff[slot] = whiff ? 1 : 0; this.anim[slot] = 0;
      this.seed[slot] = src[o + IN_SEED] | 0;
      const cx = src[o + IN_CASTER_X], cy = src[o + IN_CASTER_Y], tx = src[o + IN_TARGET_X], ty = src[o + IN_TARGET_Y];
      const ch = src[o + IN_CASTER_H] > 0 ? src[o + IN_CASTER_H] : 100 * k, th = src[o + IN_TARGET_H] > 0 ? src[o + IN_TARGET_H] : 100 * k;
      // Heading in the unsquashed ground plane; the screen angle is the same direction after the iso squash.
      const wx = tx - cx, wy = (ty - cy) / SQ, len = Math.sqrt(wx * wx + wy * wy);
      const hcv = len > 1e-6 ? wx / len : 1, hsv = len > 1e-6 ? wy / len : 0;
      this.hc[slot] = hcv; this.hs[slot] = hsv; this.screenAngle[slot] = Math.atan2(hsv * SQ, hcv);
      // Heading bucket 0..7 (0 = +x, 90 = toward the camera): which directional bake to show.
      let deg = Math.atan2(hsv, hcv) * 180 / Math.PI; if (deg < 0) deg += 360;
      this.heading[slot] = ((deg / 45 + 0.5) | 0) % HEADINGS;
      const so = slot * SOCKET_COUNT * 2;
      sk[so] = cx; sk[so + 1] = cy; sk[so + 2] = cx; sk[so + 3] = cy - ch * CHEST_FRACTION;
      sk[so + 4] = tx; sk[so + 5] = ty; sk[so + 6] = tx; sk[so + 7] = ty - th * CHEST_FRACTION;
      sk[so + 8] = this.viewport[0]; sk[so + 9] = this.viewport[1];
      sk[so + 10] = cx; sk[so + 11] = cy - ch * CHEST_FRACTION;
      sk[so + 12] = tx; sk[so + 13] = ty - s.skyPx * k;
      const go = slot * 8;
      g[go] = 0; g[go + 1] = 0; g[go + 2] = ch * CHEST_FRACTION + s.path[4] * k; // P0: caster chest (+ launch height)
      g[go + 3] = wx; g[go + 4] = wy; g[go + 5] = th * CHEST_FRACTION;          // P1: target chest
      g[go + 6] = len;
      for (let m = 0; m < s.moduleCount; m++) { this.histCount[m * this.capacity + slot] = 0; this.boltEpoch[m * this.capacity + slot] = -1; }
      // Audio (HR-6.11): visual time of each cue's event and its trigger, from the cast origin. Same math as scheduleCues.
      const co = slot * nc * 2;
      for (let i = 0; i < nc; i++) {
        const ev = cue[i * 3];
        if (whiff && (ev === 2 || ev === 3)) { out[co + i * 2] = NaN; out[co + i * 2 + 1] = NaN; continue; }
        const at = ev === 0 ? 0 : ev === 1 ? b.telegraph : ev === 2 ? contact : ev === 3 ? contact + hold
          : ev === 4 ? contact + hold + b.impact : end;
        const visual = at + cue[i * 3 + 1];
        out[co + i * 2] = visual; out[co + i * 2 + 1] = visual - cue[i * 3 + 2] + off;
      }
      this.cueSlots[this.cueSlotCount++] = slot;
    }
    /* zero-gc:end */
  }

  /** Clock pass: cast time, animation time (hit-stop and release stretch), the path head and the camera shake. */
  clock(): void {
    this.recycle();
    this.setup();
    this.pool.advance();
    /* zero-gc:begin SkillState.clock */
    const pool = this.pool, t = pool.time, s = this.skill, b = s.recipe.beats, k = this.k, sh = s.shake;
    const T = b.telegraph, R = b.release, contact = this.contact, hold = this.hold, anim = this.anim;
    const sk = this.sockets, g = this.geo, pk = s.pathKind, apex = s.path[0] * k, bend = s.path[1] * k, orbitR = s.path[2] * k, turns = s.path[3];
    let frozen = 0, best = 0, bx = 0, by = 0;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], tc = t[slot], ct = contact[slot], hd = hold[slot];
      let a: number;
      if (tc < T) a = tc;
      else if (tc < ct) a = T + (ct > T ? (tc - T) * R / (ct - T) : 0);
      else if (tc < ct + hd) { a = T + R; frozen++; }
      else a = tc - hd - (ct - T - R);
      anim[slot] = a;
      // Path head (socket path_head): P0 before the release, the path during it, the contact point after it.
      let u = R > 0 ? (a - T) / R : (a >= T ? 1 : 0);
      if (u < 0) u = 0; else if (u > 1) u = 1;
      const go = slot * 8, x0 = g[go], y0 = g[go + 1], z0 = g[go + 2], x1 = g[go + 3], y1 = g[go + 4], z1 = g[go + 5], len = g[go + 6];
      const hc = this.hc[slot], hs = this.hs[slot];
      let x = x1, y = y1, z = z1;
      if (pk === 1 && u < 1) { // homing-bezier: lifted, bent sideways (Kim flying swords), arrives at the live target
        const w = 1 - u, b0 = w * w * w, b1 = 3 * w * w * u, b2 = 3 * w * u * u, b3 = u * u * u;
        const c1x = x0 + hc * len * 0.25 - hs * bend, c1y = y0 + hs * len * 0.25 + hc * bend, c1z = z0 + apex;
        const c2x = x0 + hc * len * 0.75 + hs * bend * 0.5, c2y = y0 + hs * len * 0.75 - hc * bend * 0.5, c2z = z1 + apex * 0.6;
        x = b0 * x0 + b1 * c1x + b2 * c2x + b3 * x1; y = b0 * y0 + b1 * c1y + b2 * c2y + b3 * y1; z = b0 * z0 + b1 * c1z + b2 * c2z + b3 * z1;
      } else if (pk === 2 && u < 1) { // ballistic: chord + 4·apex·u(1-u) (HR-5.3)
        x = x0 + (x1 - x0) * u; y = y0 + (y1 - y0) * u; z = z0 + (z1 - z0) * u + 4 * apex * u * (1 - u);
      } else if (pk === 3 && u < 1) { // orbital: circle the caster, then the last quarter closes on the target
        const ang = Math.atan2(hs, hc) + turns * TAU * u, ox = Math.cos(ang) * orbitR, oy = Math.sin(ang) * orbitR, oz = z0 + (z1 - z0) * u;
        const v = u < 0.75 ? 0 : (u - 0.75) / 0.25, e = v * v * (3 - 2 * v);
        x = ox + (x1 - ox) * e; y = oy + (y1 - oy) * e; z = oz + (z1 - oz) * e;
      } else if (pk === 0 && u <= 0 && a < T) { x = x0; y = y0; z = z0; } // instant-beam: at the caster until the strike
      else if (a < T) { x = x0; y = y0; z = z0; }
      const so = slot * SOCKET_COUNT * 2;
      sk[so + 10] = sk[so] + x; sk[so + 11] = sk[so + 1] + y * SQ - z;
      sk[so + 8] = this.viewport[0]; sk[so + 9] = this.viewport[1];
      // Shake: from the freeze release, easeOutQuad / easeOutCubic decay; the strongest live cast wins (no stacking).
      if (hd > 0) {
        const q = tc - ct - hd, dec = sh[1];
        if (q >= 0 && q < dec) {
          const w = 1 - q / dec, amp = sh[0] * k * (sh[2] > 0 ? w * w * w : w * w);
          if (amp > best) { best = amp; bx = amp * Math.sin(q * sh[3]); by = amp * sh[5] * Math.cos(q * sh[4]); }
        }
      }
    }
    this.frozenCount = frozen; this.shake[0] = bx; this.shake[1] = by;
    /* zero-gc:end */
  }

  /** Draws module `current` for every live cast. The runtime calls it from one pass per module. */
  draw(): void {
    const type = this.skill.ints[this.current * I_STRIDE + I_TYPE];
    if (type === MOD_PARTICLES) this.drawParticles();
    else if (type === MOD_FLIPBOOK) this.drawFlipbook();
    else if (type === MOD_FLASH) this.drawFlash();
    else if (type === MOD_RIBBON) this.drawRibbon();
    else if (type === MOD_BOLT) this.drawBolt();
    else if (type === MOD_RING) this.drawRing();
  }

  drawParticles(): void {
    /* zero-gc:begin SkillState.drawParticles */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params, k = this.k;
    const layer = ints[I + I_LAYER], v = this.rows[layer], fr = this.frames[layer], rpc = this.rowsPerCast[layer];
    const count = ints[I + I_COUNT], row0 = ints[I + I_ROW0], motion = ints[I + I_MOTION], ek = ints[I + I_EASE], rot = ints[I + I_ROTATE];
    const f0 = ints[I + I_FRAME0], nfr = ints[I + I_FRAMES], nf = s.frameNames.length, ground = ints[I + I_GROUND] === 1;
    const start = p[P + P_START], dur = p[P + P_DURATION], fi = p[P + P_FADE_IN], fo = p[P + P_FADE_OUT], peak = p[P + P_ALPHA];
    const r0 = p[P + P_R0] * k, r1 = p[P + P_R1] * k, z0 = p[P + P_Z0] * k, z1 = p[P + P_Z1] * k, s0 = p[P + P_S0] * k, s1 = p[P + P_S1] * k;
    const spread = p[P + P_SPREAD], turns = p[P + P_TURNS], arc = p[P + P_ARC] * k, stagger = p[P + P_STAGGER], jitter = p[P + P_JITTER];
    const fps = p[P + P_FPS], spin = p[P + P_SPIN], full = spread >= TAU - 1e-6, noise = this.noise;
    const pool = this.pool, castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1;
    const skip = count > 1 ? (1 << this.particleShift) - 1 : 0; // never hide a module's only particle
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], base = (slot * rpc + row0), tm = (castClock ? pool.time[slot] : this.anim[slot]) - start;
      const u = tm / dur, hidden = u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1);
      if (hidden) { for (let i = 0; i < count; i++) v[(base + i) * SPRITE_STRIDE + COL_ALPHA] = -1; continue; }
      const so = slot * SOCKET_COUNT * 2 + ints[I + I_SOCKET] * 2, hc = this.hc[slot], hs = this.hs[slot];
      const ox = this.sockets[so] + p[P + P_OFF_ALONG] * k * hc - p[P + P_OFF_ACROSS] * k * hs;
      const oy = this.sockets[so + 1] + (p[P + P_OFF_ALONG] * k * hs + p[P + P_OFF_ACROSS] * k * hc) * SQ - p[P + P_OFF_Z] * k;
      const head = Math.atan2(hs, hc), sd = this.seed[slot], ft = fps > 0 ? (tm * fps / 1000) | 0 : 0, hb = this.heading[slot] * nf;
      for (let i = 0; i < count; i++) {
        if ((i & skip) !== 0) { v[(base + i) * SPRITE_STRIDE + COL_ALPHA] = -1; continue; } // degraded detail: hidden
        const o = (base + i) * SPRITE_STRIDE, n1 = noise[(sd + i * 7 + m * 131) & NOISE_MASK], n2 = noise[(sd + i * 13 + m * 71 + 512) & NOISE_MASK];
        const d = count > 1 ? stagger * i / (count - 1) : 0;
        let w = d < 1 ? (u - d) / (1 - d) : 0;
        if (w < 0) { v[o + COL_ALPHA] = -1; continue; }
        if (w > 1) w = 1;
        // Ease written out (linear, outQuad, outCubic, outBack): no helper returns a double.
        const iw = 1 - w, e = ek === 0 ? w : ek === 1 ? 1 - iw * iw : ek === 2 ? 1 - iw * iw * iw : 1 + BACK_C3 * (w - 1) * (w - 1) * (w - 1) + BACK_C1 * (w - 1) * (w - 1);
        let ang = full ? head + TAU * i / count : head + spread * (count > 1 ? i / (count - 1) - 0.5 : 0);
        ang += jitter * (n1 - 0.5);
        let r = r0 + (r1 - r0) * e, z = z0 + (z1 - z0) * e;
        if (motion === 1) { ang += turns * TAU * e; }                           // orbit
        else if (motion === 2) { r = r0 + (r1 - r0) * w * (0.6 + 0.4 * n2); }   // rise: height leads, radius drifts
        else if (motion === 3) { z = z0 + (z1 - z0) * w * w; }                  // fall: accelerate down
        else if (motion === 4) { r = r0; z = z0; }                              // fixed
        z += arc * Math.sin(Math.PI * w);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        v[o + COL_X] = ox + ca * r; v[o + COL_Y] = oy + sa * r * SQ - z;
        const radial = Math.atan2(sa * SQ, ca);
        v[o + COL_ROTATION] = rot === 0 ? 0 : rot === 1 ? this.screenAngle[slot] : rot === 2 ? radial
          : rot === 3 ? spin * w + n2 * TAU : radial + (motion === 1 ? Math.PI / 2 : 0);
        const sc = s0 + (s1 - s0) * e;
        v[o + COL_SCALE_X] = sc; v[o + COL_SCALE_Y] = ground ? sc * SQ : sc;
        const env = w < fi ? w / fi : w > 1 - fo ? (1 - w) / fo : 1;
        v[o + COL_ALPHA] = peak * env;
        fr[base + i] = s.frameTable[hb + f0 + (fps > 0 ? (ft + i) % nfr : i % nfr)];
      }
    }
    /* zero-gc:end */
  }

  drawFlipbook(): void {
    /* zero-gc:begin SkillState.drawFlipbook */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params, k = this.k;
    const layer = ints[I + I_LAYER], v = this.rows[layer], fr = this.frames[layer], rpc = this.rowsPerCast[layer], row0 = ints[I + I_ROW0];
    const f0 = ints[I + I_FRAME0], nfr = ints[I + I_FRAMES], nf = s.frameNames.length, loop = ints[I + I_LOOP] === 1, rotate = ints[I + I_ROTATE] === 1;
    const start = p[P + P_START], dur = p[P + P_DURATION], fi = p[P + P_FADE_IN], fo = p[P + P_FADE_OUT], peak = p[P + P_ALPHA], fps = p[P + P_FPS];
    const sc = p[P + P_S0] * k, pool = this.pool, castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1;
    const directional = ints[I + I_DIRECTIONAL] === 1;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], o = (slot * rpc + row0) * SPRITE_STRIDE, tm = (castClock ? pool.time[slot] : this.anim[slot]) - start, u = tm / dur;
      if (u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1)) { v[o + COL_ALPHA] = -1; continue; }
      const so = slot * SOCKET_COUNT * 2 + ints[I + I_SOCKET] * 2, hc = this.hc[slot], hs = this.hs[slot];
      v[o + COL_X] = this.sockets[so] + p[P + P_OFF_ALONG] * k * hc - p[P + P_OFF_ACROSS] * k * hs;
      v[o + COL_Y] = this.sockets[so + 1] + (p[P + P_OFF_ALONG] * k * hs + p[P + P_OFF_ACROSS] * k * hc) * SQ - p[P + P_OFF_Z] * k;
      // A directional bake already faces the heading; only a non-directional one may rotate to it.
      v[o + COL_ROTATION] = rotate && !directional ? this.screenAngle[slot] : 0;
      v[o + COL_SCALE_X] = sc; v[o + COL_SCALE_Y] = sc;
      v[o + COL_ALPHA] = peak * (u < fi ? u / fi : u > 1 - fo ? (1 - u) / fo : 1);
      let f = (tm * fps / 1000) | 0;
      f = loop ? f % nfr : f < nfr ? f : nfr - 1;
      fr[slot * rpc + row0] = s.frameTable[this.heading[slot] * nf + f0 + f];
    }
    /* zero-gc:end */
  }

  drawFlash(): void {
    /* zero-gc:begin SkillState.drawFlash */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params;
    const layer = ints[I + I_LAYER], v = this.rows[layer], fr = this.frames[layer], rpc = this.rowsPerCast[layer], row0 = ints[I + I_ROW0];
    const start = p[P + P_START], dur = p[P + P_DURATION], peak = p[P + P_PEAK], fi = p[P + P_FADE_IN], vp = this.viewport, pool = this.pool;
    const castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], o = (slot * rpc + row0) * SPRITE_STRIDE, tm = (castClock ? pool.time[slot] : this.anim[slot]) - start, u = tm / dur;
      if (u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1)) { v[o + COL_ALPHA] = -1; continue; }
      const w = 1 - u;
      v[o + COL_X] = vp[0]; v[o + COL_Y] = vp[1]; v[o + COL_ROTATION] = 0; v[o + COL_SCALE_X] = vp[2]; v[o + COL_SCALE_Y] = vp[3];
      v[o + COL_ALPHA] = peak * (u < fi ? u / fi : w * w);
      fr[slot * rpc + row0] = this.flashFrame;
    }
    /* zero-gc:end */
  }

  drawRibbon(): void {
    /* zero-gc:begin SkillState.drawRibbon */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params, k = this.k, cap = this.capacity;
    const pts = ints[I + I_COUNT], mesh0 = ints[I + I_MESH0], orbit = ints[I + I_SOURCE_ORBIT] === 1, hist = this.hist[m];
    const start = p[P + P_START], dur = p[P + P_DURATION], fi = p[P + P_FADE_IN], fo = p[P + P_FADE_OUT], peak = p[P + P_ALPHA];
    const half = p[P + P_W] * k * 0.5, radius = p[P + P_R0] * k, turns = p[P + P_TURNS], z0 = p[P + P_Z0] * k, z1 = p[P + P_Z1] * k, phase = p[P + P_PHASE];
    const pool = this.pool, castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1, mpc = this.meshesPerCast;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], mi = slot * mpc + mesh0, hi = m * cap + slot, tm = (castClock ? pool.time[slot] : this.anim[slot]) - start, u = tm / dur;
      if (u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1)) { this.meshAlpha[mi] = 0; this.histCount[hi] = 0; continue; }
      // Head sample: the release path's head, or the ribbon's own orbit around its socket.
      const so = slot * SOCKET_COUNT * 2, sock = orbit ? ints[I + I_SOCKET] * 2 : SOCKET_PATH_HEAD * 2;
      let x = this.sockets[so + sock], y = this.sockets[so + sock + 1];
      if (orbit) {
        const ang = Math.atan2(this.hs[slot], this.hc[slot]) + phase + turns * TAU * u;
        x += Math.cos(ang) * radius; y += Math.sin(ang) * radius * SQ - (z0 + (z1 - z0) * u);
      }
      const h = hist, hb = slot * pts * 2;
      let head = this.histHead[hi], count = this.histCount[hi];
      if (count === 0 || h[hb + head * 2] !== x || h[hb + head * 2 + 1] !== y) {
        head = head + 1 === pts ? 0 : head + 1; h[hb + head * 2] = x; h[hb + head * 2 + 1] = y;
        if (count < pts) count++;
        this.histHead[hi] = head; this.histCount[hi] = count;
      }
      // Triangle strip, head first: two vertices per sample, tapering to a quarter width at the tail (HR-3.4).
      const vt = this.vertices[slot * mpc + mesh0];
      for (let i = 0; i < pts; i++) {
        const kk = i < count ? i : count - 1, ka = kk > 0 ? kk - 1 : 0, kb = kk + 1 < count ? kk + 1 : count - 1;
        let ia = head - ka; if (ia < 0) ia += pts;
        let ib = head - kb; if (ib < 0) ib += pts;
        let ik = head - kk; if (ik < 0) ik += pts;
        let dx = h[hb + ia * 2] - h[hb + ib * 2], dy = h[hb + ia * 2 + 1] - h[hb + ib * 2 + 1];
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 0; dy = 1; }
        const w = half * (1 - 0.75 * kk / (pts > 1 ? pts - 1 : 1)), px = h[hb + ik * 2], py = h[hb + ik * 2 + 1];
        vt[i * 4] = px - dy * w; vt[i * 4 + 1] = py + dx * w; vt[i * 4 + 2] = px + dy * w; vt[i * 4 + 3] = py - dx * w;
      }
      this.meshDirty[mi] = 1;
      this.meshAlpha[mi] = count > 1 ? peak * (u < fi ? u / fi : u > 1 - fo ? (1 - u) / fo : 1) : 0;
    }
    /* zero-gc:end */
  }

  drawBolt(): void {
    /* zero-gc:begin SkillState.drawBolt */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params, k = this.k, cap = this.capacity;
    const n = ints[I + I_COUNT], branches = ints[I + I_BRANCHES], mesh0 = ints[I + I_MESH0], mpc = this.meshesPerCast;
    const start = p[P + P_START], dur = p[P + P_DURATION], fi = p[P + P_FADE_IN], fo = p[P + P_FADE_OUT], peak = p[P + P_ALPHA];
    const half = p[P + P_W] * k * 0.5, rough = p[P + P_ROUGH] * k, flicker = p[P + P_FLICKER], noise = this.noise, pt = this.boltPts;
    const pool = this.pool, castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], tm = (castClock ? pool.time[slot] : this.anim[slot]) - start, u = tm / dur, ei = m * cap + slot;
      if (u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1)) {
        for (let b = 0; b <= branches; b++) this.meshAlpha[slot * mpc + mesh0 + b] = 0;
        continue;
      }
      const epoch = (tm / flicker) | 0, sd = this.seed[slot] + epoch * 977 + m * 389;
      const env = peak * (u < fi ? u / fi : u > 1 - fo ? (1 - u) / fo : 1) * (0.7 + 0.3 * noise[(sd + 17) & NOISE_MASK]);
      for (let b = 0; b <= branches; b++) this.meshAlpha[slot * mpc + mesh0 + b] = b === 0 ? env : env * 0.6;
      if (epoch === this.boltEpoch[ei]) continue; // same flicker epoch: the strike keeps its shape (HR-3.6)
      this.boltEpoch[ei] = epoch;
      const so = slot * SOCKET_COUNT * 2, a = so + ints[I + I_SOCKET] * 2, z = so + ints[I + I_TO] * 2;
      const ax = this.sockets[a], ay = this.sockets[a + 1], bx = this.sockets[z] + p[P + P_OFF_ALONG] * k, by = this.sockets[z + 1] - p[P + P_OFF_Z] * k;
      for (let b = 0; b <= branches; b++) {
        // Endpoints: the main strike runs socket -> `to`; a branch forks from a point of the main strike, shorter and rougher.
        let sx = ax, sy = ay, ex = bx, ey = by, rg = rough;
        if (b > 0) {
          const at = (((0.25 + 0.5 * noise[(sd + b * 31) & NOISE_MASK]) * (n - 1)) | 0) * 2, mv = this.vertices[slot * mpc + mesh0];
          sx = (mv[at * 2] + mv[at * 2 + 2]) * 0.5; sy = (mv[at * 2 + 1] + mv[at * 2 + 3]) * 0.5;
          const dx = bx - ax, dy = by - ay, turn = (noise[(sd + b * 53) & NOISE_MASK] < 0.5 ? -1 : 1) * (0.45 + 0.5 * noise[(sd + b * 59) & NOISE_MASK]);
          const c = Math.cos(turn), sn = Math.sin(turn), l = 0.25 + 0.2 * noise[(sd + b * 61) & NOISE_MASK];
          ex = sx + (c * dx - sn * dy) * l; ey = sy + (sn * dx + c * dy) * l; rg = rough * 0.6;
        }
        // Midpoint displacement in place: depth levels, offset halving per level, written into one scratch array (HR-3.7).
        pt[0] = sx; pt[1] = sy; pt[(n - 1) * 2] = ex; pt[(n - 1) * 2 + 1] = ey;
        let lx = ex - sx, ly = ey - sy;
        const ll = Math.sqrt(lx * lx + ly * ly) || 1; lx /= ll; ly /= ll;
        let amp = rg;
        for (let step = n - 1; step >= 2; step >>= 1) {
          const hstep = step >> 1;
          for (let i = hstep; i < n - 1; i += step) {
            const off = (noise[(sd + b * 211 + i * 17 + step) & NOISE_MASK] - 0.5) * 2 * amp;
            pt[i * 2] = (pt[(i - hstep) * 2] + pt[(i + hstep) * 2]) * 0.5 - ly * off;
            pt[i * 2 + 1] = (pt[(i - hstep) * 2 + 1] + pt[(i + hstep) * 2 + 1]) * 0.5 + lx * off;
          }
          amp *= 0.5;
        }
        const vt = this.vertices[slot * mpc + mesh0 + b], hw = b === 0 ? half : half * 0.55;
        for (let i = 0; i < n; i++) {
          const ia = i > 0 ? i - 1 : 0, ib = i < n - 1 ? i + 1 : n - 1;
          let dx = pt[ib * 2] - pt[ia * 2], dy = pt[ib * 2 + 1] - pt[ia * 2 + 1];
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 1; dy = 0; }
          const w = hw * (1 - 0.7 * i / (n - 1));
          vt[i * 4] = pt[i * 2] - dy * w; vt[i * 4 + 1] = pt[i * 2 + 1] + dx * w; vt[i * 4 + 2] = pt[i * 2] + dy * w; vt[i * 4 + 3] = pt[i * 2 + 1] - dx * w;
        }
        this.meshDirty[slot * mpc + mesh0 + b] = 1;
      }
    }
    /* zero-gc:end */
  }

  drawRing(): void {
    /* zero-gc:begin SkillState.drawRing */
    const m = this.current, s = this.skill, I = m * I_STRIDE, P = m * P_STRIDE, ints = s.ints, p = s.params, k = this.k;
    const seg = ints[I + I_COUNT], ek = ints[I + I_EASE], mesh0 = ints[I + I_MESH0], mpc = this.meshesPerCast, screen = ints[I + I_SCREEN_PLANE] === 1;
    const start = p[P + P_START], dur = p[P + P_DURATION], fi = p[P + P_FADE_IN], fo = p[P + P_FADE_OUT], peak = p[P + P_ALPHA];
    const r0 = p[P + P_R0] * k, r1 = p[P + P_R1] * k, t0 = p[P + P_TH0] * k, t1 = p[P + P_TH1] * k, sq = screen ? 1 : SQ;
    const pool = this.pool, castClock = ints[I + I_CLOCK_CAST] === 1, onHit = ints[I + I_ON_HIT] === 1;
    for (let j = 0; j < pool.liveCount; j++) {
      const slot = pool.live[j], mi = slot * mpc + mesh0, tm = (castClock ? pool.time[slot] : this.anim[slot]) - start, u = tm / dur;
      if (u < 0 || u >= 1 || (onHit && this.whiff[slot] === 1)) { this.meshAlpha[mi] = 0; continue; }
      const iu = 1 - u, e = ek === 0 ? u : ek === 1 ? 1 - iu * iu : ek === 2 ? 1 - iu * iu * iu : 1 + BACK_C3 * (u - 1) * (u - 1) * (u - 1) + BACK_C1 * (u - 1) * (u - 1);
      const r = r0 + (r1 - r0) * e, th = t0 + (t1 - t0) * e, ri = r - th * 0.5 > 0 ? r - th * 0.5 : 0, ro = r + th * 0.5;
      const so = slot * SOCKET_COUNT * 2 + ints[I + I_SOCKET] * 2, cx = this.sockets[so], cy = this.sockets[so + 1] - p[P + P_OFF_Z] * k;
      const vt = this.vertices[mi];
      for (let i = 0; i <= seg; i++) {
        const a = TAU * i / seg, c = Math.cos(a), sn = Math.sin(a);
        vt[i * 4] = cx + c * ro; vt[i * 4 + 1] = cy + sn * ro * sq; vt[i * 4 + 2] = cx + c * ri; vt[i * 4 + 3] = cy + sn * ri * sq;
      }
      this.meshDirty[mi] = 1;
      this.meshAlpha[mi] = peak * (u < fi ? u / fi : u > 1 - fo ? (1 - u) / fo : 1);
    }
    /* zero-gc:end */
  }

  /**
   * Releases the casts that ended on the last frame (that frame drew them hidden: every module is past its window).
   * `clock()` calls it first, so a frame needs no separate recycle pass.
   */
  recycle(): void {
    this.pool.releaseEnded(); // one per-frame call, never a per-cast `release(slot)`: see TimelinePool.releaseEnded
  }

  /** Clock and every module: the whole frame without a renderer (tests, headless replays). */
  step(): void {
    this.clock();
    for (let m = 0; m < this.skill.moduleCount; m++) { this.current = m; this.draw(); }
  }
}

/** Beat index of a cast at cast time `tMs` (for tests, tools and debug overlays; not per frame). */
export function beatAt(state: SkillState, slot: number): number {
  const s = state.skill, t = state.pool.time[slot], c = state.contact[slot], h = state.hold[slot], b = s.recipe.beats;
  if (t < b.telegraph) return 0;
  if (t < c) return 1;
  if (t < c + h) return BEAT_HOLD;
  if (t < c + h + b.impact) return 3;
  return 4;
}
