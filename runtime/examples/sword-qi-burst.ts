// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Integration sample for ZeroGCPixiHelper (runtime/src/zero-gc.ts, docs/zero-gc-pixi-helper.md): a small procedural skill,
// "Kiếm Khí Bộc Phát" (sword-qi burst), written the way every new skill should be. Not part of the published runtime.
//
//  - TimelinePool: one integer slot per live cast, cast clocks in typed arrays, fixed capacity.
//  - SpriteTable (fold): all sprites of all casts in one table; shards swap between four cells whose pivots differ
//    (tip vs centre), without a single anchor.set.
//  - TypedRing: the lead shard's tip history, pushed from `input`, drawn as fading dots.
//  - FramePasses: the clock, three draw passes, the table flush and slot recycling, each its own compiled function.
//  - Inputs (cast position, heading, frame time) arrive through typed arrays: no double crosses a call.
// The skill's allocation is gated by runtime/test/zero-gc-scenarios/sword-qi.ts (npm run gate:zero-gc -- sword-qi).
import type { Container, Sprite, Texture } from 'pixi.js';
import { COL_ALPHA, COL_ROTATION, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, FramePasses, SLOT_FREE, SPRITE_STRIDE, SpriteTable, TimelinePool, TypedRing } from '../src/zero-gc.js';

/** Iso ground squash, 1 / sqrt(3) (docs/iso-map-contract.md). */
const GROUND_Y = 1 / Math.sqrt(3);
export const QI_SHARDS = 10, QI_TRAIL = 8, QI_DURATION_MS = 900;
/** Sprites per cast: shards, one dust puff, trail dots. */
const PER_CAST = QI_SHARDS + 1 + QI_TRAIL;
const TAU = Math.PI * 2;

export interface SwordQiBurstOptions {
  /** Four shard cells (cycled as the shard spins), one dust cell, one dot cell. */
  shards: readonly [Texture, Texture, Texture, Texture];
  dust: Texture;
  dot: Texture;
  parent: Container;
  /** Concurrent casts (fixed). A cast beyond it is refused (`cast()` returns -1). */
  capacity: number;
  /** Pixel scale of the whole effect. */
  scale?: number;
  Sprite: new (texture?: Texture) => Sprite;
}

export class SwordQiBurst {
  /** `cast()` input: x, y (ground point in the parent's space), heading in radians. */
  readonly input = new Float64Array(3);
  /** `advance()` input: elapsed ms since the last frame. */
  readonly dt: Float64Array;
  readonly table: SpriteTable;
  private readonly clock: TimelinePool;
  private readonly origin: Float64Array;
  private readonly trails: TypedRing[] = [];
  private readonly passes = new FramePasses();
  private readonly k: number;
  private readonly shardFrame0: number;
  private readonly dustFrame: number;
  private readonly dotFrame: number;

  constructor(options: SwordQiBurstOptions) {
    const n = options.capacity;
    this.k = options.scale ?? 1;
    this.clock = new TimelinePool(n);
    this.dt = this.clock.dt;
    this.origin = new Float64Array(n * 3);
    // Frame list and per-frame pivots: shard cells pivot near the tip, the dust and dots at their centre.
    const frames = [...options.shards, options.dust, options.dot];
    this.shardFrame0 = 0; this.dustFrame = 4; this.dotFrame = 5;
    const tip = { x: 0.5, y: 0.92 }, centre = { x: 0.5, y: 0.5 };
    this.table = new SpriteTable({
      frames, parents: options.parent, capacity: n * PER_CAST, Sprite: options.Sprite, anchorMode: 'fold',
      frameAnchors: [tip, { x: 0.5, y: 0.85 }, tip, { x: 0.5, y: 0.8 }, centre, centre],
      init: s => { s.blendMode = 'add' as any; },
    });
    for (let c = 0; c < n; c++) {
      this.trails.push(new TypedRing(QI_TRAIL, 2));
      const base = c * PER_CAST;
      for (let i = 0; i < PER_CAST; i++) this.table.frame[base + i] = i < QI_SHARDS ? this.shardFrame0 : i === QI_SHARDS ? this.dustFrame : this.dotFrame;
    }
    this.passes.add(() => this.clock.advance()).add(() => this.drawShards()).add(() => this.drawDust())
      .add(() => this.drawTrail()).add(() => this.table.flush()).add(() => this.recycle());
  }

  /** Live casts. */
  get live(): number { return this.clock.liveCount; }

  /** Starts a cast at `input` (x, y, heading). Returns its slot, or -1 at capacity. Allocates nothing. */
  cast(): number {
    const tl = this.clock;
    tl.input[0] = QI_DURATION_MS; tl.input[1] = 1;
    const slot = tl.spawn();
    if (slot < 0) return -1;
    const o = slot * 3, src = this.input;
    this.origin[o] = src[0]; this.origin[o + 1] = src[1]; this.origin[o + 2] = src[2];
    this.trails[slot].clear();
    return slot;
  }

  /** Advances every live cast by `dt[0]` ms and draws it. */
  advance(): void { this.passes.run(); }

  private drawShards(): void {
    /* zero-gc:begin SwordQiBurst.drawShards */
    const tl = this.clock, v = this.table.rows, fr = this.table.frame, k = this.k, origin = this.origin;
    for (let j = 0; j < tl.liveCount; j++) {
      const c = tl.live[j], t = tl.time[c], u = t / QI_DURATION_MS, o = c * 3;
      const ox = origin[o], oy = origin[o + 1], heading = origin[o + 2];
      const reach = (1 - (1 - u) * (1 - u)) * 150 * k, fade = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85;
      for (let i = 0; i < QI_SHARDS; i++) {
        const a = heading + (i - (QI_SHARDS - 1) / 2) * 0.28, r = reach * (0.7 + 0.06 * i);
        const x = ox + Math.cos(a) * r, y = oy + Math.sin(a) * r * GROUND_Y - 30 * k * Math.sin(Math.PI * u);
        const row = (c * PER_CAST + i) * SPRITE_STRIDE;
        v[row + COL_X] = x; v[row + COL_Y] = y;
        v[row + COL_ROTATION] = a + Math.PI / 2 + u * TAU * 0.5;
        v[row + COL_SCALE_X] = v[row + COL_SCALE_Y] = (0.32 + 0.1 * Math.sin(u * Math.PI)) * k;
        v[row + COL_ALPHA] = fade * (0.55 + 0.045 * i);
        fr[c * PER_CAST + i] = this.shardFrame0 + ((i + (t / 70 | 0)) & 3); // texture swap with a different pivot
        if (i === QI_SHARDS >> 1) { const ring = this.trails[c]; ring.input[0] = x; ring.input[1] = y; ring.commit(); }
      }
    }
    /* zero-gc:end */
  }

  private drawDust(): void {
    /* zero-gc:begin SwordQiBurst.drawDust */
    const tl = this.clock, v = this.table.rows, k = this.k, origin = this.origin;
    for (let j = 0; j < tl.liveCount; j++) {
      const c = tl.live[j], u = tl.time[c] / QI_DURATION_MS, row = (c * PER_CAST + QI_SHARDS) * SPRITE_STRIDE;
      v[row + COL_X] = origin[c * 3]; v[row + COL_Y] = origin[c * 3 + 1];
      v[row + COL_ROTATION] = 0;
      v[row + COL_SCALE_X] = (0.25 + 0.5 * u) * k; v[row + COL_SCALE_Y] = (0.25 + 0.5 * u) * k * GROUND_Y;
      v[row + COL_ALPHA] = 0.6 * (1 - u);
    }
    /* zero-gc:end */
  }

  private drawTrail(): void {
    /* zero-gc:begin SwordQiBurst.drawTrail */
    const tl = this.clock, v = this.table.rows, k = this.k;
    for (let j = 0; j < tl.liveCount; j++) {
      const c = tl.live[j], ring = this.trails[c], d = ring.data, fade = 1 - tl.time[c] / QI_DURATION_MS;
      for (let i = 0; i < QI_TRAIL; i++) {
        const row = (c * PER_CAST + QI_SHARDS + 1 + i) * SPRITE_STRIDE;
        if (i >= ring.count) { v[row + COL_ALPHA] = -1; continue; }
        const at = ring.offset(i);
        v[row + COL_X] = d[at]; v[row + COL_Y] = d[at + 1]; v[row + COL_ROTATION] = 0;
        v[row + COL_SCALE_X] = v[row + COL_SCALE_Y] = (0.12 - 0.012 * i) * k;
        v[row + COL_ALPHA] = fade * (1 - i / QI_TRAIL);
      }
    }
    /* zero-gc:end */
  }

  /** Releases casts that ended this frame (their last frame was drawn at full duration, alpha 0) and hides their rows. */
  private recycle(): void {
    const tl = this.clock, v = this.table.rows;
    for (let e = 0; e < tl.endedCount; e++) {
      const c = tl.ended[e];
      for (let i = 0; i < PER_CAST; i++) v[(c * PER_CAST + i) * SPRITE_STRIDE + COL_ALPHA] = -1;
      if (tl.state[c] !== SLOT_FREE) tl.release(c);
    }
    tl.endedCount = 0;
  }

  destroy(): void { this.table.destroy(); }
}
