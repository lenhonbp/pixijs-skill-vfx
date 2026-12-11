// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core: SpriteTable, the one Pixi write site of per-frame VFX code (moved from runtime/src/zero-gc.ts, unchanged
// in behaviour). docs/zero-gc-pixi-helper.md has the rules; docs/studio/engine-architecture.md where it sits in the engine.
import type { Container, Sprite, Texture } from 'pixi.js';
import { ALPHA_EPSILON } from './budget.js';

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
export interface PixiPointFields { _x: number; _y: number }
export interface PixiFields {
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

