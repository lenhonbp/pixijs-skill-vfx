// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Climax Sword Impact (staging/climax-sword-impact): the hybrid split of the Le Nhon Studio Hybrid VFX Architecture Protocol.
// Procedural: the falling sword's triangle-strip ribbon trail, hit-stop timing and the target hit-flash.
// Baked: the climax atlas (weapon A, crater B, dust C, accents D) placed from a heading timeline at the ground impact point.
// Everything a frame touches is preallocated at construction: typed arrays, a fixed sprite pool and one filter per target.
import * as PIXI from 'pixi.js';
import type { Container, Texture } from 'pixi.js';
import { setBlend, v8 } from './compat.js';
import { COL_ALPHA, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, SPRITE_STRIDE, SpriteTable } from './zero-gc.js';

/** Total freeze at the sword impact, ms. The baked hold frames are retimed to fill it; it is never added on top of them. */
export const VK_HIT_STOP_MS = 150;
/** Hit-flash length: one display frame at 60 Hz. */
export const CLIMAX_FLASH_MS = 16;
export const RIBBON_CORE = 0xffffff, RIBBON_RIM = 0xffe08a;
export const CLIMAX_LAYERS = ['A', 'B', 'C', 'D'] as const;
export const CLIMAX_TARGETS = 3;
/** Layer A (weapon) draws over the actors until this frame, then its settling fragments draw under them. */
export const CLIMAX_FRAGMENTS_UNDER_FROM = 123;

export interface ClimaxCellRef { cell: string; x: number; y: number; opacity?: number }
export interface ClimaxHeadingJson {
  directionDeg: number; fps: number; frames: number; frameNumberBase: number; holdFrames: number[];
  timeline: { frame: number; layers: Record<string, ClimaxCellRef[]>; flash: { target: number; opacity: number }[] }[];
  [key: string]: unknown;
}
/** One heading decoded into flat typed arrays (rows of frame f are `offsets[f-1] .. offsets[f]-1`, frames one-based). */
export interface ClimaxHeading {
  direction: number; fps: number; frameCount: number; frameMs: number;
  impactFrame: number; holdFrames: number; descentFrame: number;
  offsets: Uint32Array; cell: Uint16Array; layer: Uint8Array; x: Float32Array; y: Float32Array; alpha: Float32Array;
  /** Per target, the one-based frame of its first flash cue (0 = none). */
  flashFrame: Uint16Array;
  /** Peak rows per frame under / over the actors. */
  peakUnder: number; peakOver: number;
}

const LAYER_ORDER = [1, 2, 0, 3]; // painter order under the actors: crater B, dust C, settled fragments A, accents D
export function decodeClimaxHeading(json: ClimaxHeadingJson, cells: readonly string[]): ClimaxHeading {
  const n = json.timeline.length;
  if (json.frameNumberBase !== 1 || n !== json.frames || !(json.fps > 0)) throw Error('Invalid climax heading timeline');
  const hold = json.holdFrames;
  if (!Array.isArray(hold) || !hold.length || hold.some((f, i) => f !== hold[0] + i)) throw Error('Climax hold frames must be consecutive');
  const index = new Map(cells.map((c, i) => [c, i]));
  let rows = 0;
  for (const f of json.timeline) for (const l of CLIMAX_LAYERS) rows += f.layers[l]?.length ?? 0;
  const offsets = new Uint32Array(n + 1), cell = new Uint16Array(rows), layer = new Uint8Array(rows), x = new Float32Array(rows), y = new Float32Array(rows), alpha = new Float32Array(rows);
  const flashFrame = new Uint16Array(CLIMAX_TARGETS);
  let r = 0, peakUnder = 0, peakOver = 0, minY = Infinity, descentFrame = 0;
  for (let i = 0; i < n; i++) {
    const f = json.timeline[i];
    if (f.frame !== i + 1) throw Error(`Climax timeline frame ${i + 1} is out of order`);
    let under = 0, over = 0;
    for (const li of LAYER_ORDER) for (const ref of f.layers[CLIMAX_LAYERS[li]] ?? []) {
      const c = index.get(ref.cell);
      if (c === undefined) throw Error(`Climax cell ${ref.cell} is not in the atlas`);
      if (!Number.isFinite(ref.x) || !Number.isFinite(ref.y)) throw Error(`Climax cell ${ref.cell} has a non-finite offset`);
      const a = ref.opacity ?? 1;
      if (!(a >= 0 && a <= 1)) throw Error(`Climax cell ${ref.cell} has an opacity outside 0-1`);
      cell[r] = c; layer[r] = li; x[r] = ref.x; y[r] = ref.y; alpha[r] = a; r++;
      if (li === 0 && f.frame < CLIMAX_FRAGMENTS_UNDER_FROM) over++; else under++;
      if (li === 0 && f.frame < hold[0] && ref.y <= minY) { minY = ref.y; descentFrame = f.frame; }
    }
    offsets[i + 1] = r;
    peakUnder = Math.max(peakUnder, under); peakOver = Math.max(peakOver, over);
    for (const cue of f.flash ?? []) if (cue.target >= 0 && cue.target < CLIMAX_TARGETS && !flashFrame[cue.target]) flashFrame[cue.target] = f.frame;
  }
  if (hold[0] < 1 || hold[hold.length - 1] > n) throw Error('Climax hold frames are outside the timeline');
  return { direction: json.directionDeg, fps: json.fps, frameCount: n, frameMs: 1000 / json.fps, impactFrame: hold[0], holdFrames: hold.length,
    descentFrame: descentFrame || hold[0], offsets, cell, layer, x, y, alpha, flashFrame, peakUnder, peakOver };
}

/** Presentation clock: the baked hold window [impact, impact + hold frames) is stretched to exactly `hitStopMs`. */
export class ClimaxClock {
  readonly impactMs: number; readonly bakedHoldMs: number; readonly durationMs: number;
  constructor(readonly heading: ClimaxHeading, readonly hitStopMs = VK_HIT_STOP_MS) {
    if (!(hitStopMs >= 0 && hitStopMs <= 250)) throw RangeError('Climax hit-stop must be within 0-250 ms');
    this.impactMs = (heading.impactFrame - 1) * heading.frameMs;
    this.bakedHoldMs = heading.holdFrames * heading.frameMs;
    this.durationMs = heading.frameCount * heading.frameMs - this.bakedHoldMs + hitStopMs;
  }
  /** Cast time read by `frameAtNow` (per-frame callers write it, so no double crosses a call). */
  readonly now = new Float64Array(1);
  /** One-based frame shown at cast time `tMs`; `frameCount + 1` once the cast is over. */
  frameAt(tMs: number): number { this.now[0] = tMs; return this.frameAtNow(); }
  /**
   * `frameAt(now[0])`. The hot path: a call V8 compiled before it was hot is not inlined, and a double argument to a call
   * that is not inlined is boxed every frame; the returned frame is a small integer (a Smi), which is not.
   */
  frameAtNow(): number {
    const h = this.heading, tMs = this.now[0];
    if (tMs < this.impactMs) return Math.max(0, Math.floor(tMs / h.frameMs)) + 1;
    const into = tMs - this.impactMs;
    if (into < this.hitStopMs) return h.impactFrame + Math.min(h.holdFrames - 1, Math.floor(into * h.holdFrames / this.hitStopMs));
    const authored = tMs - this.hitStopMs + this.bakedHoldMs;
    return Math.min(h.frameCount + 1, Math.floor(authored / h.frameMs + 1e-9) + 1);
  }
  /** Cast time at which one-based `frame` first shows. */
  timeOf(frame: number): number {
    const h = this.heading, start = (frame - 1) * h.frameMs;
    if (frame <= h.impactFrame) return start;
    if (frame < h.impactFrame + h.holdFrames) return this.impactMs + (frame - h.impactFrame) * this.hitStopMs / h.holdFrames;
    return start - this.bakedHoldMs + this.hitStopMs;
  }
  /** True while the impact freeze holds: freeze the actors and other gameplay animation. */
  frozen(tMs: number): boolean { return tMs >= this.impactMs && tMs < this.impactMs + this.hitStopMs; }
}

const ribbonTextures = new Map<number, Texture>();
/**
 * 32 x 8 gradient: rim (#ffe08a) - core (#ffffff) - rim across the ribbon (v), full alpha at the head fading to the tail (u)
 * as (1 - u) ^ `tailPower`: 1 is linear, higher fades the tail faster.
 */
export function ribbonGradient(tailPower = 1): Texture {
  const cached = ribbonTextures.get(tailPower);
  if (cached) return cached;
  const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 8;
  const ctx = canvas.getContext('2d')!, img = ctx.createImageData(32, 8), rim = [RIBBON_RIM >> 16 & 255, RIBBON_RIM >> 8 & 255, RIBBON_RIM & 255];
  for (let v = 0; v < 8; v++) {
    const across = Math.abs((v + 0.5) / 8 - 0.5) * 2, core = across < 0.35 ? 1 : Math.max(0, 1 - (across - 0.35) / 0.4);
    for (let u = 0; u < 32; u++) {
      const i = (v * 32 + u) * 4, fade = Math.pow(1 - u / 31, tailPower);
      for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(rim[k] + (255 - rim[k]) * core);
      img.data[i + 3] = Math.round(255 * fade * (across < 0.95 ? 1 : 0.5));
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = PIXI.Texture.from(canvas as any);
  ribbonTextures.set(tailPower, texture);
  return texture;
}

export interface ClimaxRibbonOptions {
  points?: number; width?: number; texture?: Texture;
  /** Mesh alpha (default 1). */
  alpha?: number;
}
/** Procedural triangle-strip ribbon: `points` history samples, 2 vertices each, written in place into one Float32Array. */
export class ClimaxRibbon {
  readonly mesh: PIXI.Container;
  readonly vertices: Float32Array;
  readonly history: Float32Array;
  readonly points: number;
  protected count = 0;
  private buffer: { data: Float32Array; update(): void };
  constructor(options: ClimaxRibbonOptions = {}) {
    const n = this.points = Math.max(2, options.points ?? 16), width = options.width ?? 18, texture = options.texture ?? ribbonGradient();
    this.vertices = new Float32Array(n * 4); this.history = new Float32Array(n * 2);
    const uvs = new Float32Array(n * 4), indices = new Uint32Array(n * 2);
    for (let i = 0; i < n; i++) { const u = i / (n - 1); uvs.set([u, 0, u, 1], i * 4); indices[i * 2] = i * 2; indices[i * 2 + 1] = i * 2 + 1; }
    this.halfWidth = width / 2;
    // Static member reads (not an escaped namespace) keep pixi.js tree-shakable for the bundles that import this file.
    const mesh = v8 ? new (PIXI as any).MeshSimple({ texture, vertices: this.vertices, uvs, indices, topology: 'triangle-strip' })
      : new (PIXI as any).SimpleMesh(texture, this.vertices, uvs, indices, (PIXI as any).DRAW_MODES.TRIANGLE_STRIP);
    if (v8) mesh.autoUpdate = false;
    this.buffer = mesh.geometry.getBuffer(v8 ? 'aPosition' : 'aVertexPosition');
    this.vertices = this.buffer.data;
    mesh.blendMode = (v8 ? 'add' : 1) as any;
    mesh.alpha = options.alpha ?? 1;
    mesh.visible = false;
    this.mesh = mesh;
  }
  private halfWidth: number;
  get length(): number { return this.count; }
  /** Forgets every sample and hides the mesh; the next two pushes start a fresh trail. */
  reset(): void {
    const h = this.history;
    for (let i = 0; i < h.length; i++) h[i] = 0;
    this.count = 0; this.mesh.visible = false;
  }
  /** Head sample for `pushHead()`: write x, y here so the hot path passes no double through a call. */
  readonly head = new Float64Array(2);
  /** New head sample; the history shifts one step to the tail. */
  push(x: number, y: number): void { this.head[0] = x; this.head[1] = y; this.pushHead(); }
  /** `push` of the sample held in `head`; per-frame callers use this (a non-inlined `push(x, y)` boxes both doubles). */
  pushHead(): void {
    const h = this.history, x = this.head[0], y = this.head[1];
    if (this.count && h[0] === x && h[1] === y) return;
    for (let i = h.length - 1; i >= 2; i--) h[i] = h[i - 2]; // copyWithin(2, 0, length - 2) with no builtin call: TurboFan boxed its length argument
    h[0] = x; h[1] = y;
    if (this.count < this.points) this.count++;
    this.build();
  }
  protected build(): void {
    const h = this.history, v = this.vertices, n = this.points, c = this.count;
    for (let i = 0; i < n; i++) {
      const k = i < c ? i : c - 1, a = Math.max(0, k - 1), b = Math.min(c - 1, k + 1);
      let dx = h[a * 2] - h[b * 2], dy = h[a * 2 + 1] - h[b * 2 + 1];
      const len = Math.sqrt(dx * dx + dy * dy); // not Math.hypot: V8's builtin allocates its argument list
      if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 0; dy = 1; }
      const w = this.halfWidth * (1 - 0.75 * k / Math.max(1, n - 1)), x = h[k * 2], y = h[k * 2 + 1];
      v[i * 4] = x - dy * w; v[i * 4 + 1] = y + dx * w; v[i * 4 + 2] = x + dy * w; v[i * 4 + 3] = y - dx * w;
    }
    this.buffer.update();
    this.mesh.visible = c > 1;
  }
  destroy(): void { this.mesh.destroy(); }
}

export interface ClimaxTrailOptions extends ClimaxRibbonOptions {
  /** Drop samples older than this many ms of `now[0]`. */
  maxAgeMs: number;
}
/**
 * Ribbon whose samples expire: write the cast time into `now[0]` before each `push` or `pushHead`. A separate class so the
 * Climax descent ribbon's `pushHead` stays small enough to inline into `ClimaxPlayback.advance` (no boxed doubles).
 */
export class ClimaxTrail extends ClimaxRibbon {
  readonly now = new Float64Array(1);
  /** Sample times, head first. */
  readonly times: Float64Array;
  private readonly maxAgeMs: number;
  constructor(options: ClimaxTrailOptions) {
    super(options);
    this.times = new Float64Array(this.points);
    this.maxAgeMs = options.maxAgeMs;
  }
  reset(): void {
    const tm = this.times;
    for (let i = 0; i < tm.length; i++) tm[i] = 0;
    super.reset();
  }
  pushHead(): void {
    const h = this.history, tm = this.times, now = this.now[0], x = this.head[0], y = this.head[1];
    if (this.count && now < tm[0]) this.count = 0; // the clock went back (restart, scrub): no stale stamps
    if (this.count && h[0] === x && h[1] === y) tm[0] = now;
    else {
      for (let i = h.length - 1; i >= 2; i--) h[i] = h[i - 2]; // copyWithin with no builtin call (its length argument boxes)
      for (let i = tm.length - 1; i >= 1; i--) tm[i] = tm[i - 1];
      h[0] = x; h[1] = y; tm[0] = now;
      if (this.count < this.points) this.count++;
    }
    const max = this.maxAgeMs;
    let c = 1;
    while (c < this.count && now - tm[c] <= max) c++;
    this.count = c;
    this.build();
  }
}

/** One object reused for every event of a cast: read it in the handler; do not keep it or write to it (x, y are set once). */
export interface ClimaxEvent { type: 'impact' | 'release' | 'flash' | 'end'; tMs: number; x: number; y: number; target: number }
export interface ClimaxPlayOptions {
  /** Cell name -> texture: merge `atlas.textures` and every `atlas.linkedSheets[i].textures`. */
  textures: Record<string, Texture>;
  heading: ClimaxHeading;
  /** Locked ground impact point, in the parent containers' space. */
  impact: { x: number; y: number };
  under: Container; over?: Container; scale?: number; hitStopMs?: number;
  /** Up to three target silhouettes; each flashes pure white for one display frame at its first flash cue. */
  targets?: (Container | null)[];
  /** Pixi's ColorMatrixFilter class, for the white silhouette (as `VfxPlayer`'s `colorMatrixFilter`). */
  colorMatrixFilter?: new () => any;
  /** Optional cast-time flash profiles; absent entries retain the authored one-display-frame cue. */
  targetFlashes?: readonly { atMs: number; ms: number; strength: number }[];
  ribbon?: ClimaxRibbonOptions | false;
  onEvent?: (event: ClimaxEvent) => void;
}

const WHITE = [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0];
/** Plays one climax cast: call `update(tMs)` every display frame with the cast clock (ms since cast start). */
export class ClimaxPlayback {
  readonly clock: ClimaxClock;
  readonly ribbon: ClimaxRibbon | null;
  readonly event: ClimaxEvent = { type: 'impact', tMs: 0, x: 0, y: 0, target: -1 };
  frame = 0;
  /** Composite skills can fade in the airborne weapon without changing any ground rows. */
  airborneWeaponAlpha = 1;
  private readonly frames: Texture[];
  /** Row sprites: `nUnder` under the actors, then `nOver` over them (0 when `over` is `under`). Draw code writes the
   * table; `SpriteTable.flush` is the one place that touches these sprites (ZeroGCPixiHelper, docs/zero-gc-pixi-helper.md). */
  private readonly table: SpriteTable;
  private readonly nUnder: number;
  private readonly nOver: number;
  private readonly flashFilters: any[] = [];
  private readonly flashTargets: (Container | null)[] = [];
  private readonly flashTimes = new Float64Array(CLIMAX_TARGETS);
  private readonly flashCueMs = new Float64Array(CLIMAX_TARGETS);
  private readonly flashDurationMs = new Float64Array(CLIMAX_TARGETS);
  private readonly flashUntil = new Float64Array(CLIMAX_TARGETS);
  /** 0 idle, 1 showing this display frame, 2 done. */
  private readonly flashState = new Uint8Array(CLIMAX_TARGETS);
  private readonly ix: number; private readonly iy: number; private readonly k: number;
  private readonly tipY: Float32Array;
  private phase = 0; // 0 before impact, 1 hit-stop, 2 released, 3 ended, 4 destroyed
  constructor(options: ClimaxPlayOptions) {
    const h = options.heading, cells = Object.keys(options.textures);
    this.clock = new ClimaxClock(h, options.hitStopMs ?? VK_HIT_STOP_MS);
    this.frames = new Array(cells.length);
    this.tipY = new Float32Array(cells.length);
    const missing = Object.entries(options.textures).filter(([, t]) => !t);
    if (missing.length) throw Error(`Missing climax texture ${missing[0][0]}`);
    cells.forEach((c, i) => { this.frames[i] = options.textures[c]; this.tipY[i] = options.textures[c].frame.height / 2; });
    this.ix = options.impact.x; this.iy = options.impact.y; this.k = options.scale ?? 1;
    // The impact point never changes, so the event carries it from the start: emit() copies no double. A rarely called
    // function stays in V8's interpreter for a long time, and there every double it reads from a field is a new HeapNumber.
    this.event.x = this.ix; this.event.y = this.iy;
    const over = options.over ?? options.under;
    this.nUnder = h.peakUnder + (over === options.under ? h.peakOver : 0);
    this.nOver = over !== options.under ? h.peakOver : 0;
    const parents: Container[] = [];
    for (let i = 0; i < this.nUnder; i++) parents.push(options.under);
    for (let i = 0; i < this.nOver; i++) parents.push(over);
    // Anchor 0.5 for every cell (fixed); alpha -1 hides an unused row by `visible` while a drawn row at alpha 0 stays visible,
    // exactly as before the migration.
    this.table = new SpriteTable({ frames: this.frames, parents, Sprite: PIXI.Sprite, hideAlpha: -1, hide: 'visible', init: s => setBlend(s, false) });
    const rows = this.table.rows;
    for (let i = 0; i < parents.length; i++) { rows[i * SPRITE_STRIDE + COL_SCALE_X] = this.k; rows[i * SPRITE_STRIDE + COL_SCALE_Y] = this.k; }
    this.ribbon = options.ribbon === false ? null : new ClimaxRibbon(options.ribbon);
    if (this.ribbon) over.addChild(this.ribbon.mesh);
    for (let t = 0; t < CLIMAX_TARGETS; t++) {
      const profile = options.targetFlashes?.[t];
      this.flashCueMs[t] = profile?.atMs ?? (h.flashFrame[t] ? this.clock.timeOf(h.flashFrame[t]) : Infinity);
      this.flashDurationMs[t] = profile?.ms ?? 0;
      const target = options.targets?.[t], Filter = options.colorMatrixFilter;
      this.flashTargets.push(target ?? null);
      if (!target || !Filter) { this.flashFilters.push(null); continue; }
      const f = new Filter(); f.matrix = WHITE.slice(); f.enabled = false;
      if (profile) f.alpha = Math.max(0, Math.min(1, profile.strength));
      target.filters = target.filters ? [...(Array.isArray(target.filters) ? target.filters : [target.filters]), f] : [f];
      this.flashFilters.push(f);
    }
    this.onEvent = options.onEvent;
    this.restart();
  }
  private onEvent?: (event: ClimaxEvent) => void;
  get durationMs(): number { return this.clock.durationMs; }
  /** True during the 150 ms impact freeze. */
  get frozen(): boolean { return this.phase === 1; }
  /** Flashes target `t` pure white on the next display frame (for game collision times instead of the staged cues). */
  hitFlash(t: number): void { if (t >= 0 && t < CLIMAX_TARGETS && this.flashState[t] !== 1) { this.flashTimes[t] = -1; this.flashState[t] = 0; } }
  // Callers write event.tMs first: passing a double to a call that is not inlined boxes it.
  private emit(type: ClimaxEvent['type'], target: number): void {
    const e = this.event; e.type = type; e.target = target; // x, y: the impact point, set once in the constructor
    this.onEvent?.(e);
  }
  /** Rewinds to cast time 0 for another cast with the same pool, filters and impact point. */
  restart(): void {
    this.phase = 0; this.frame = 0; this.ribbon?.reset();
    this.flashUntil.fill(0);
    this.flashTimes.set(this.flashCueMs); // a builtin copy: a cold loop would box every double it moves
    for (let t = 0; t < CLIMAX_TARGETS; t++) {
      this.flashState[t] = 0;
      if (this.flashFilters[t]) this.flashFilters[t].enabled = false;
    }
  }
  /** Cast clock read by `advance()`; composite effects write it instead of passing a double through a non-inlined call. */
  readonly now = new Float64Array(1);
  /** Draws cast time `tMs`; returns false once the cast has ended. */
  update(tMs: number): boolean { this.now[0] = tMs; return this.advance(); }
  /** Draws cast time `now[0]`. */
  advance(): boolean {
    const tMs = this.now[0];
    if (this.phase >= 3) return false;
    const c = this.clock, h = c.heading;
    c.now[0] = tMs;
    const frame = this.frame = c.frameAtNow();
    if (this.phase === 0 && tMs >= c.impactMs) { this.phase = 1; this.ribbon?.reset(); this.event.tMs = c.impactMs; this.emit('impact', -1); }
    if (this.phase === 1 && tMs >= c.impactMs + c.hitStopMs) { this.phase = 2; this.event.tMs = c.impactMs + c.hitStopMs; this.emit('release', -1); }
    for (let t = 0; t < CLIMAX_TARGETS; t++) {
      const f = this.flashFilters[t];
      if (this.flashState[t] === 1 && tMs >= this.flashUntil[t]) { this.flashState[t] = 2; if (f) f.enabled = false; }
      else if (this.flashState[t] === 0 && tMs >= this.flashTimes[t]) {
        const start = this.flashTimes[t], duration = this.flashDurationMs[t];
        const until = (start < 0 ? tMs : start) + duration;
        // Never light up an overdue timed cue after a tab was suspended.
        if (duration > 0 && tMs >= until) { this.flashState[t] = 2; continue; }
        this.flashUntil[t] = until;
        this.flashState[t] = 1; if (f) f.enabled = true; this.event.tMs = tMs; this.emit('flash', t);
      }
    }
    if (this.phase === 4) return false; // an event handler destroyed the cast
    /* zero-gc:begin ClimaxPlayback.advance rows */
    const table = this.table, v = table.rows, cellOf = table.frame, nUnder = this.nUnder, split = this.nOver > 0, k = this.k;
    let under = 0, over = 0;
    if (frame <= h.frameCount) {
      for (let r = h.offsets[frame - 1], end = h.offsets[frame]; r < end; r++) {
        const isOver = h.layer[r] === 0 && frame < CLIMAX_FRAGMENTS_UNDER_FROM;
        const slot = isOver && split ? nUnder + over++ : under++, o = slot * SPRITE_STRIDE;
        const x = this.ix + h.x[r] * k, y = this.iy + h.y[r] * k;
        cellOf[slot] = h.cell[r]; v[o + COL_X] = x; v[o + COL_Y] = y;
        v[o + COL_ALPHA] = isOver && this.phase === 0 ? h.alpha[r] * this.airborneWeaponAlpha : h.alpha[r];
        // The ribbon follows the sword tip (bottom of the trimmed weapon cell) from the top of the descent to contact.
        if (this.ribbon && h.layer[r] === 0 && this.phase === 0 && frame >= h.descentFrame) {
          const head = this.ribbon.head;
          head[0] = x; head[1] = y + this.tipY[h.cell[r]] * k;
          this.ribbon.pushHead();
        }
      }
    }
    // Rows not drawn this frame are hidden (alpha -1); the table's flush is the one Pixi write site for the pool.
    for (let i = under; i < nUnder; i++) v[i * SPRITE_STRIDE + COL_ALPHA] = -1;
    for (let i = nUnder + over; i < nUnder + this.nOver; i++) v[i * SPRITE_STRIDE + COL_ALPHA] = -1;
    /* zero-gc:end */
    table.flush();
    if (frame > h.frameCount) { this.phase = 3; this.ribbon?.reset(); this.event.tMs = tMs; this.emit('end', -1); return false; }
    return true;
  }
  destroy(): void {
    this.table.destroy();
    this.ribbon?.destroy();
    // Detach the flash filters so repeated casts on the same targets do not grow their filter lists.
    this.flashFilters.forEach((f, t) => {
      const target = this.flashTargets[t] as any;
      if (!f || !target) return;
      const list = Array.isArray(target.filters) ? target.filters.filter((x: unknown) => x !== f) : target.filters === f ? [] : target.filters;
      target.filters = list && list.length ? list : null;
      f.destroy?.();
    });
    this.flashFilters.length = this.flashTargets.length = 0;
    this.flashState.fill(2);
    this.phase = 4;
  }
}

/** Loads the atlas entry (Pixi 8 `Assets` follows `related_multi_packs`) and merges every sheet's textures. */
export async function loadClimaxAtlas(url: string): Promise<Record<string, Texture>> {
  const atlas: any = await (PIXI as any).Assets.load(url);
  return Object.assign({}, atlas.textures, ...(atlas.linkedSheets ?? []).map((s: any) => s.textures));
}
/** Heading for a ground direction in degrees, nearest of the eight baked ones. */
export function climaxHeadingFile(direction: number): string {
  const d = ((Math.round(((direction % 360) + 360) % 360 / 45) * 45) % 360);
  return `heading-${String(d).padStart(3, '0')}.json`;
}

/** Visual event (cast ms) of each Climax SFX cue: buildup as the sword appears, telegraph at the top of the descent,
 * impact and hold at contact (hold fills the 150 ms freeze), embers at the hit-stop release. */
export function climaxSfxEvents(clock: ClimaxClock): Record<'buildup' | 'telegraph' | 'impact' | 'hold' | 'embers', number> {
  const h = clock.heading;
  let first = h.descentFrame;
  for (let f = 1; f <= h.frameCount && first === h.descentFrame; f++)
    for (let r = h.offsets[f - 1]; r < h.offsets[f]; r++) if (h.layer[r] === 0) { first = f; break; }
  return { buildup: clock.timeOf(first), telegraph: clock.timeOf(h.descentFrame), impact: clock.impactMs, hold: clock.impactMs, embers: clock.impactMs + clock.hitStopMs };
}
