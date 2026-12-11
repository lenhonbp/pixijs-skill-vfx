// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// ZeroGCPixiHelper: the studio's shared building blocks for per-frame VFX code on PixiJS 7/8 that allocates nothing.
// See docs/zero-gc-pixi-helper.md for the architecture, the rules each block enforces and how a skill is gated.
//
// The allocation sources these blocks remove were all measured in this repository (benchmarks/, van-kiem audit):
//  1. A fractional number passed to, or returned from, a call V8 does not inline is boxed into a new HeapNumber
//     (anchor.set on a pose change, ribbon.push(x, y), getters returning floats). Blocks take doubles through typed-array
//     inputs and return only small integers.
//  2. Pixi setters (position.set, scale.set, rotation, alpha, anchor.set) fall out of TurboFan's inlining budget and
//     become boxed calls, depending on what else the function inlined and on the process's history (the gate measured
//     Van Kiem's flushSwords at 0 B/frame on a first cast and 145-1160 B/frame after one teardown). Draw code writes
//     tables; SpriteTable.flush is the one write site and, on Pixi 8, calls no setter with a double at all.
//  3. A texture swap that also needs a new anchor calls anchor.set at a low, irregular frequency, the worst case for the
//     inliner. SpriteTable caches each frame's anchor as a pixel offset and folds it into the position: no anchor setter.
//  4. Builtins that allocate or box in hot code: copyWithin (length argument), Math.hypot (argument list), closures,
//     array/object literals, spread, for-of. TypedRing replaces the shift-by-copy histories.
//  5. Pools that grow or shrink in steady state. Every block has a fixed capacity chosen at construction.
// What a helper cannot do: prove that the code a skill writes around it allocates nothing. The allocation gate
// (runtime/test/zero-gc-gate.mjs) and the hot-region lint (scripts/lint-zero-gc.mjs) do that, per skill, in CI.
import type { Container, Sprite, Texture } from 'pixi.js';

/** Studio gate: bytes allocated by a skill's runtime source per frame, averaged over the measured window, must stay below this. */
export const ZERO_GC_BUDGET_BYTES_PER_FRAME = 0.5;
/** Alpha at or below this is treated as hidden (the sprite is not drawn), as `show()` in van-kiem.ts. */
export const ALPHA_EPSILON = 0.004;

// SpriteTable row layout: one Float64Array row per sprite.
/** Column offsets of a SpriteTable row. */
export const COL_X = 0, COL_Y = 1, COL_ROTATION = 2, COL_SCALE_X = 3, COL_SCALE_Y = 4, COL_ALPHA = 5;
/** Doubles per SpriteTable row. */
export const SPRITE_STRIDE = 6;
/** Frame column value that leaves the sprite's texture as it is. */
export const KEEP_FRAME = -1;

export interface SpriteTableOptions {
  /** Frames this table can show; `frame[i]` indexes this list. Registered once, never per frame. Optional with `adopt`. */
  frames?: readonly Texture[];
  /** One parent per sprite, or one parent for all. Sprites are created, parented and never re-parented. */
  parents?: Container | readonly Container[];
  /**
   * Existing sprites to drive instead of creating new ones (incremental migration of a skill): their anchor, parent and
   * texture stay as they are; `anchorMode` must be `'fixed'` and `anchor` is ignored.
   */
  adopt?: readonly Sprite[];
  /** Number of sprites (fixed). Defaults to `parents.length` when `parents` is a list. */
  capacity?: number;
  /**
   * How a frame's anchor reaches the sprite.
   * - `'fixed'` (default): every sprite keeps the anchor `anchor` (default 0.5, 0.5) for life; frames' own anchors are ignored.
   * - `'fold'`: the sprite anchor is 0,0 and each frame's anchor (`frameAnchors`, else the texture's `defaultAnchor`, else 0.5)
   *   is cached as a pixel offset and folded into the position at flush, rotated and scaled with the sprite. A texture swap
   *   then never calls `anchor.set`. Vertices are identical to an anchored sprite with no skew and no pivot.
   */
  anchorMode?: 'fixed' | 'fold';
  anchor?: { x: number; y: number };
  /** Per-frame anchors for `'fold'` (overrides `defaultAnchor`). */
  frameAnchors?: readonly ({ x: number; y: number } | undefined)[];
  /**
   * A sprite whose row alpha is at or below this is hidden and gets no other write (its transform stays as it was).
   * Default `ALPHA_EPSILON`. Pass -1 to keep a sprite with alpha 0 drawn, as a pool that hides unused rows with -1.
   */
  hideAlpha?: number;
  /**
   * How a hidden sprite is hidden. `'alpha'` (default): alpha 0, `visible` is never written per frame. In Pixi 8 a
   * `visible` write marks the render group's structure dirty and rebuilds its instruction list on the next render, so a
   * pool whose sprites come and go every frame should hide by alpha. `'visible'`: toggle `visible` (no draw cost for
   * hidden sprites; use for large pools that stay hidden for long spans).
   */
  hide?: 'alpha' | 'visible';
  /** Called once per created sprite (blend mode, label, tint). Not called per frame. */
  init?: (sprite: Sprite, index: number) => void;
  /**
   * Default true: on Pixi 8, `flush` writes the container fields the setters write (see `SpriteTable.flush`). False forces
   * the public setters, for a parity check or a Pixi build whose fields are known to differ.
   */
  pixiFields?: boolean;
  /** Sprite constructor (pass `Sprite` from 'pixi.js'; a parameter so this module stays tree-shakable and testable). Not needed with `adopt`. */
  Sprite?: new (texture?: Texture) => Sprite;
}

/** The Pixi 8 container fields `SpriteTable.flush` writes (pixi.js 8.23.0, scene/container/Container.mjs). */
interface PixiPointFields { _x: number; _y: number }
interface PixiFields {
  _position: PixiPointFields; _scale: PixiPointFields; _skew: PixiPointFields;
  _rotation: number; localAlpha: number; _updateFlags: number;
  _onUpdate(point?: PixiPointFields): void;
}
function hasPixi8Fields(s: Sprite): boolean {
  const q = s as unknown as Partial<PixiFields>;
  const point = (p: unknown): boolean => !!p && typeof (p as PixiPointFields)._x === 'number' && typeof (p as PixiPointFields)._y === 'number';
  return point(q._position) && point(q._scale) && point(q._skew) && typeof q._rotation === 'number' && typeof q.localAlpha === 'number'
    && typeof q._updateFlags === 'number' && typeof q._onUpdate === 'function' && q._scale !== q._position;
}
/**
 * True when `c` has the Pixi 8 container fields `SpriteTable.flush` writes, so draw code may write `localAlpha` /
 * `_updateFlags` / `_onUpdate()` directly instead of calling the alpha setter with a double. Setup only (it builds a closure).
 */
export function hasPixiFields(c: Container): boolean { void c.scale; return hasPixi8Fields(c as unknown as Sprite); }
/** Pixi 8 `set alpha` without the setter call (UPDATE_COLOR is 1 in Container.mjs). */
function writeAlpha(q: PixiFields, alpha: number): void {
  if (q.localAlpha !== alpha) { q.localAlpha = alpha; q._updateFlags |= 1; q._onUpdate(); }
}

/**
 * A fixed set of sprites driven from flat tables. Draw code writes numbers into `rows` (x, y, rotation, scale x, scale y,
 * alpha) and `frame` (texture index, `KEEP_FRAME` to keep) and calls no Pixi API; `flush()` is the only place that touches
 * the sprites. A rotation of NaN leaves the sprite's rotation as it is. Alpha at or below `ALPHA_EPSILON` hides the sprite
 * and skips its other writes.
 *
 * Call `flush()` once per frame per table, from a small function of its own (see `FramePasses`), after all draw code ran.
 */
export class SpriteTable {
  readonly sprites: Sprite[] = [];
  /** SPRITE_STRIDE doubles per sprite: x, y, rotation (NaN: keep), scale x, scale y, alpha. */
  readonly rows: Float64Array;
  /** Texture index into `frames` per sprite, `KEEP_FRAME` to keep the current one. */
  readonly frame: Int32Array;
  readonly frames: readonly Texture[];
  readonly capacity: number;
  readonly fold: boolean;
  readonly hideAlpha: number;
  readonly byVisible: boolean;
  /** False for adopted sprites: `destroy()` leaves them to their owner. */
  private readonly owns: boolean;
  /** Per frame (fold mode): pixel offset of the anchor, -anchor.x * orig.width and -anchor.y * orig.height. */
  private readonly anchorOffset: Float64Array;
  /** Per sprite (fold mode): index of the frame it shows, so a KEEP_FRAME row still folds the right anchor. */
  private readonly shown: Int32Array;
  /**
   * True when every sprite has Pixi 8's container fields (see `flush`): the flush then writes them and calls no setter with
   * a double. False on Pixi 7 or an unknown Pixi; the flush uses the public setters.
   */
  readonly direct: boolean;

  constructor(options: SpriteTableOptions) {
    const adopt = options.adopt, parents = options.parents, list = Array.isArray(parents) ? parents as readonly Container[] : null;
    const n = this.capacity = adopt ? adopt.length : options.capacity ?? (list ? list.length : 0);
    if (!Number.isSafeInteger(n) || n < 0) throw RangeError('SpriteTable capacity must be a non-negative integer');
    const frames = this.frames = options.frames ?? [];
    this.fold = options.anchorMode === 'fold';
    this.hideAlpha = options.hideAlpha ?? ALPHA_EPSILON;
    this.byVisible = options.hide === 'visible';
    this.owns = !adopt;
    if (!(this.hideAlpha >= -1 && this.hideAlpha < 1)) throw RangeError('SpriteTable hideAlpha must be within -1 and 1');
    if (adopt) { if (this.fold) throw RangeError('SpriteTable adopt keeps the sprites\' anchors: use anchorMode fixed'); }
    else {
      if (!parents || (list && list.length !== n)) throw RangeError('SpriteTable needs one parent, or one parent per sprite');
      if (!frames.length || !options.Sprite) throw RangeError('SpriteTable needs frames and the Sprite class');
    }
    this.rows = new Float64Array(n * SPRITE_STRIDE);
    this.frame = new Int32Array(n).fill(KEEP_FRAME);
    this.shown = new Int32Array(n);
    this.anchorOffset = new Float64Array(frames.length * 2);
    if (this.fold) {
      for (let f = 0; f < frames.length; f++) {
        const tex = frames[f], a = options.frameAnchors?.[f] ?? (tex as any).defaultAnchor;
        const ax = a && Number.isFinite(a.x) ? a.x : 0.5, ay = a && Number.isFinite(a.y) ? a.y : 0.5;
        const orig = (tex as any).orig ?? tex.frame;
        this.anchorOffset[f * 2] = -ax * orig.width; this.anchorOffset[f * 2 + 1] = -ay * orig.height;
      }
    }
    const ax = this.fold ? 0 : options.anchor?.x ?? 0.5, ay = this.fold ? 0 : options.anchor?.y ?? 0.5;
    for (let i = 0; i < n; i++) {
      const r = i * SPRITE_STRIDE;
      this.rows[r + COL_ALPHA] = -1; this.rows[r + COL_ROTATION] = NaN; this.rows[r + COL_SCALE_X] = this.rows[r + COL_SCALE_Y] = 1;
      if (adopt) {
        // An adopted sprite keeps its transform until draw code writes the row: the row starts as the sprite is now.
        const t = adopt[i], v = this.rows;
        v[r + COL_X] = t.position.x; v[r + COL_Y] = t.position.y; v[r + COL_SCALE_X] = t.scale.x; v[r + COL_SCALE_Y] = t.scale.y;
        this.sprites.push(t); continue;
      }
      const s = new options.Sprite!(frames[0]);
      s.anchor.set(ax, ay); s.alpha = 0; s.visible = !this.byVisible;
      options.init?.(s, i);
      (list ? list[i] : parents as Container).addChild(s);
      this.sprites.push(s);
    }
    let direct = options.pixiFields !== false;
    for (let i = 0; i < n; i++) {
      const s = this.sprites[i];
      // Pixi 8 shares one default scale point until `scale` is read; reading it gives the sprite its own (Container.mjs).
      void s.scale;
      if (!hasPixi8Fields(s)) direct = false;
    }
    this.direct = direct;
  }

  /** Hides every sprite on the next flush (alpha -1, below any `hideAlpha`). Per frame, write -1 into the rows you skip. */
  hideAll(): void { const v = this.rows; for (let i = COL_ALPHA; i < v.length; i += SPRITE_STRIDE) v[i] = -1; }

  /**
   * Writes the tables into the sprites. The only Pixi write site of the table.
   *
   * No call made here takes a double. A double passed to a call that V8 does not inline is boxed (a HeapNumber per call),
   * and whether Pixi's setters get inlined depends on TurboFan's inlining budget, which the texture and visible setters
   * use up: the allocation gate measured 36-108 B/frame from `position.set` / `scale.set` when they were not inlined.
   * So on Pixi 8 the flush writes the fields those setters write (`_position._x`, `_scale._x`, `_rotation`, `localAlpha`)
   * and calls `_onUpdate` with an object, exactly as the setters do (node_modules/pixi.js/lib/scene/container/Container.mjs
   * and maths/point/ObservablePoint.mjs, 8.23.0). `direct` is false when those fields are missing (Pixi 7 or a future 8.x
   * that renames them); the flush then uses the public setters and the gate, not this comment, says what it costs.
   * runtime/test/zero-gc.test.mjs checks both paths give the same transforms and alpha on real Pixi.
   */
  flush(): void {
    /* zero-gc:flush SpriteTable.flush */
    const v = this.rows, fr = this.frame, sprites = this.sprites, frames = this.frames, fold = this.fold, hide = this.hideAlpha;
    const byVisible = this.byVisible, direct = this.direct;
    for (let i = 0; i < sprites.length; i++) {
      const s = sprites[i], o = i * SPRITE_STRIDE, alpha = v[o + COL_ALPHA];
      if (!(alpha > hide)) {
        if (byVisible) s.visible = false;
        else if (direct) writeAlpha(s as unknown as PixiFields, 0);
        else s.alpha = 0; // zero-gc-ok: Pixi 7 / unknown Pixi fallback, measured by the gate
        continue;
      }
      if (byVisible) s.visible = true;
      const f = fr[i];
      if (f >= 0) { const tex = frames[f]; if (s.texture !== tex) s.texture = tex; this.shown[i] = f; }
      const rot = v[o + COL_ROTATION], sx = v[o + COL_SCALE_X], sy = v[o + COL_SCALE_Y];
      let x = v[o + COL_X], y = v[o + COL_Y];
      if (direct) {
        const q = s as unknown as PixiFields;
        if (q.localAlpha !== alpha) { q.localAlpha = alpha; q._updateFlags |= 1; q._onUpdate(); }
        if (rot === rot && q._rotation !== rot) { q._rotation = rot; q._onUpdate(q._skew); }
        const sc = q._scale;
        if (sc._x !== sx || sc._y !== sy) { sc._x = sx; sc._y = sy; q._onUpdate(sc); }
        if (fold) {
          const a = this.anchorOffset, g = this.shown[i] * 2, r = q._rotation, c = Math.cos(r), n = Math.sin(r);
          const ox = a[g] * sx, oy = a[g + 1] * sy;
          x += c * ox - n * oy; y += n * ox + c * oy;
        }
        const ps = q._position;
        if (ps._x !== x || ps._y !== y) { ps._x = x; ps._y = y; q._onUpdate(ps); }
        continue;
      }
      s.alpha = alpha; // zero-gc-ok: fallback below this line runs only when direct is false
      if (rot === rot) s.rotation = rot; // zero-gc-ok: fallback
      s.scale.set(sx, sy); // zero-gc-ok: fallback
      if (fold) {
        const a = this.anchorOffset, g = this.shown[i] * 2, r = s.rotation, c = Math.cos(r), n = Math.sin(r);
        const ox = a[g] * sx, oy = a[g + 1] * sy;
        x += c * ox - n * oy; y += n * ox + c * oy;
      }
      s.position.set(x, y); // zero-gc-ok: fallback
    }
    /* zero-gc:end */
  }

  /** Destroys the sprites the table created; adopted sprites belong to their owner and are left alone. */
  destroy(): void { if (this.owns) for (const s of this.sprites) s.destroy(); this.sprites.length = 0; }
}

/**
 * Fixed-capacity ring of `stride` doubles per sample (trail histories, motion samples). Write the new sample into `input`
 * and call `commit()`: no double crosses a call and nothing is shifted (O(1), no copyWithin). Read sample `i` (0 = newest)
 * through `offset(i)`, which returns an integer index into `data`: `ring.data[ring.offset(i) + column]`.
 */
export class TypedRing {
  readonly data: Float64Array;
  /** The sample `commit()` stores. */
  readonly input: Float64Array;
  readonly capacity: number;
  readonly stride: number;
  /** Samples held, at most `capacity`. */
  count = 0;
  private head = -1;
  constructor(capacity: number, stride: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isSafeInteger(stride) || stride < 1) throw RangeError('TypedRing capacity and stride must be positive integers');
    this.capacity = capacity; this.stride = stride;
    this.data = new Float64Array(capacity * stride); this.input = new Float64Array(stride);
  }
  commit(): void {
    /* zero-gc:begin TypedRing.commit */
    const h = this.head = this.head + 1 === this.capacity ? 0 : this.head + 1, d = this.data, s = this.stride, src = this.input, at = h * s;
    for (let c = 0; c < s; c++) d[at + c] = src[c];
    if (this.count < this.capacity) this.count++;
    /* zero-gc:end */
  }
  /** Index into `data` of sample `i`, newest first; `i` must be below `count`. */
  offset(i: number): number {
    let k = this.head - i;
    if (k < 0) k += this.capacity;
    return k * this.stride;
  }
  /** Keeps the newest `n` samples (expiry): no data moves. */
  truncate(n: number): void { if (n < this.count) this.count = n < 0 ? 0 : n; }
  clear(): void { this.count = 0; this.head = -1; }
}

/**
 * Integer handles over a fixed set of preallocated slots: `acquire()` returns a free slot index or -1 when all are in
 * use (the caller decides: skip, steal, or size the pool larger at construction). No object is made or released.
 */
export class IndexPool {
  readonly capacity: number;
  private readonly free: Int32Array;
  private readonly used: Uint8Array;
  private n: number;
  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 0) throw RangeError('IndexPool capacity must be a non-negative integer');
    this.capacity = capacity; this.free = new Int32Array(capacity); this.used = new Uint8Array(capacity);
    for (let i = 0; i < capacity; i++) this.free[i] = capacity - 1 - i;
    this.n = capacity;
  }
  get available(): number { return this.n; }
  acquire(): number {
    if (this.n === 0) return -1;
    const slot = this.free[--this.n]; this.used[slot] = 1; return slot;
  }
  release(slot: number): void {
    if (slot < 0 || slot >= this.capacity || !this.used[slot]) throw RangeError(`IndexPool slot ${slot} is not in use`);
    this.used[slot] = 0; this.free[this.n++] = slot;
  }
  /**
   * Releases `slots[0 .. count)` in one call. For a per-frame pass: call it every frame, also with `count` 0, so V8
   * compiles the release with the frame. A `release(slot)` call that only runs when a play ends is too rare for TurboFan
   * to inline into the frame, so it stays a separate function that reaches its own optimizing compile late, mid-session
   * (seen in the gate as ~3.4 KB once, inside the measured window, in the skill factory's clock).
   */
  releaseSlots(slots: Int32Array, count: number): void {
    /* zero-gc:begin IndexPool.releaseSlots */
    const used = this.used, free = this.free, cap = this.capacity;
    for (let i = 0; i < count; i++) {
      const slot = slots[i];
      if (slot < 0 || slot >= cap || used[slot] !== 1) throw RangeError('IndexPool.releaseSlots: a slot is not in use');
      used[slot] = 0; free[this.n++] = slot;
    }
    /* zero-gc:end */
  }
  inUse(slot: number): boolean { return this.used[slot] === 1; }
  reset(): void { for (let i = 0; i < this.capacity; i++) { this.free[i] = this.capacity - 1 - i; this.used[i] = 0; } this.n = this.capacity; }
}

/** TimelinePool slot states. */
export const SLOT_FREE = 0, SLOT_LIVE = 1, SLOT_ENDED = 2;

/**
 * Cast clocks for many concurrent plays of one skill, as parallel typed arrays (struct of arrays). A play is an integer slot:
 * `spawn()` reads its duration and speed from `input` and returns the slot (or -1 when full); `advance()` adds `dt[0]`
 * times each live slot's speed and marks slots whose time reached their duration as ended. The live slots are
 * `live[0 .. liveCount)`; the ones that ended during the last `advance()` are `ended[0 .. endedCount)`, still live until
 * `release(slot)` (draw their last frame, then release). Iterate with integer loops: there is no iterator or callback.
 */
export class TimelinePool {
  readonly capacity: number;
  /** Cast time in ms per slot. */
  readonly time: Float64Array;
  readonly duration: Float64Array;
  readonly speed: Float64Array;
  readonly state: Uint8Array;
  /** `spawn()` input: duration ms, speed. */
  readonly input = new Float64Array(2);
  /** `advance()` input: elapsed ms. */
  readonly dt = new Float64Array(1);
  readonly live: Int32Array;
  liveCount = 0;
  readonly ended: Int32Array;
  endedCount = 0;
  private readonly pool: IndexPool;
  /** Position of each slot in `live`, for O(1) removal. */
  private readonly at: Int32Array;
  constructor(capacity: number) {
    this.capacity = capacity; this.pool = new IndexPool(capacity);
    this.time = new Float64Array(capacity); this.duration = new Float64Array(capacity); this.speed = new Float64Array(capacity);
    this.state = new Uint8Array(capacity); this.live = new Int32Array(capacity); this.ended = new Int32Array(capacity); this.at = new Int32Array(capacity);
  }
  spawn(): number {
    const d = this.input[0], sp = this.input[1];
    if (!(d > 0) || !(sp > 0)) throw RangeError('TimelinePool.spawn needs a positive duration and speed in input');
    // Reads two doubles: from a rarely called (interpreted) path, prefer begin(), which reads none.
    const slot = this.pool.acquire();
    if (slot < 0) return -1;
    this.time[slot] = 0; this.duration[slot] = d; this.speed[slot] = sp; this.state[slot] = SLOT_LIVE;
    this.at[slot] = this.liveCount; this.live[this.liveCount++] = slot;
    return slot;
  }
  /**
   * Starts a play like `spawn()` with speed 1 and the given duration, but reads no double: for a rarely called path
   * (a cast), which runs in the interpreter. There, every double read out of a Float64Array (`spawn()` reads two from
   * `input`) is a new heap number once the load's inline cache is generic: measured as 48 B per cast in the skill factory
   * with V8's background compiler on (gate `--chromium-like`). `duration` must be an integer that fits a small integer
   * (|d| < 2^30); set the real duration from optimized code before the next `advance()` if it is not known yet.
   */
  begin(duration: number): number {
    const slot = this.pool.acquire();
    if (slot < 0) return -1;
    this.time[slot] = 0; this.duration[slot] = duration; this.speed[slot] = 1; this.state[slot] = SLOT_LIVE;
    this.at[slot] = this.liveCount; this.live[this.liveCount++] = slot;
    return slot;
  }
  advance(): void {
    /* zero-gc:begin TimelinePool.advance */
    const dt = this.dt[0], t = this.time, d = this.duration, sp = this.speed, st = this.state, live = this.live;
    this.endedCount = 0;
    for (let k = 0; k < this.liveCount; k++) {
      const s = live[k];
      if (st[s] !== SLOT_LIVE) continue;
      const next = t[s] + dt * sp[s];
      if (next >= d[s]) { t[s] = d[s]; st[s] = SLOT_ENDED; this.ended[this.endedCount++] = s; } else t[s] = next;
    }
    /* zero-gc:end */
  }
  release(slot: number): void {
    if (this.state[slot] === SLOT_FREE) throw RangeError(`TimelinePool slot ${slot} is not live`);
    const k = this.at[slot], last = this.live[--this.liveCount];
    this.live[k] = last; this.at[last] = k; this.state[slot] = SLOT_FREE;
    this.pool.release(slot);
  }
  /**
   * Releases every slot that ended on the last `advance()` (`ended[0 .. endedCount)`) and clears that list. Call it once
   * per frame before `advance()`, every frame, also when nothing ended: the release then compiles with the frame instead
   * of tiering up on its own later (see `IndexPool.releaseSlots`). Equivalent to `release(ended[e])` for each entry.
   */
  releaseEnded(): void {
    /* zero-gc:begin TimelinePool.releaseEnded */
    const ended = this.ended, st = this.state, at = this.at, live = this.live, n = this.endedCount;
    let kept = 0;
    for (let e = 0; e < n; e++) {
      const slot = ended[e];
      if (st[slot] === SLOT_FREE) continue; // released by hand since the advance
      const k = at[slot], last = live[--this.liveCount];
      live[k] = last; at[last] = k; st[slot] = SLOT_FREE;
      ended[kept++] = slot;
    }
    this.pool.releaseSlots(ended, kept);
    this.endedCount = 0;
    /* zero-gc:end */
  }
}

/**
 * Runs a skill's per-frame passes from one call site. With several distinct targets that site is megamorphic, so V8's
 * TurboFan compiles each pass as its own function with its own inlining budget instead of inlining the small ones into
 * the caller, where Pixi setters that no longer fit would stay calls and box their arguments (measured in van-kiem.ts).
 * Build the list once at construction. Each pass reads its inputs from typed arrays, not arguments.
 * This is a V8 heuristic: JavaScriptCore (Safari) inlines differently, so the gate on the A15 is still the device run.
 */
export class FramePasses {
  private readonly list: (() => void)[] = [];
  add(pass: () => void): this { this.list.push(pass); return this; }
  run(): void { const list = this.list; for (let i = 0; i < list.length; i++) list[i](); }
  get size(): number { return this.list.length; }
}

/**
 * Positive control for the allocation gate: allocates `n` small objects in this file so the gate can prove that its
 * profiler sees and attributes allocations in runtime sources. Never call it from skill code.
 */
export function zeroGcControl(n: number): number {
  let k = 0;
  // Stored, so escape analysis cannot remove the allocation.
  for (let i = 0; i < n; i++) { const o = { i, v: i * 0.5 }; controlSink[i & 7] = o; if (o.v >= 0) k++; }
  return k;
}
const controlSink: unknown[] = new Array(8);
