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
//
// The blocks now live in the engine core library (runtime/src/core/, docs/studio/engine-architecture.md); this module
// re-exports them under their old names so existing skills keep importing from here, and keeps the gate's positive
// control, which must stay in this file (the allocation gate attributes it to runtime/src/zero-gc.ts).
export { ALPHA_EPSILON, ZERO_GC_BUDGET_BYTES_PER_FRAME } from './core/budget.js';
export { COL_ALPHA, COL_ROTATION, COL_SCALE_X, COL_SCALE_Y, COL_X, COL_Y, KEEP_FRAME, SPRITE_STRIDE, SpriteTable, hasPixiFields } from './core/sprite-table.js';
export type { PixiFields, PixiPointFields, SpriteTableOptions } from './core/sprite-table.js';
export { FixedPool, IndexPool, IntQueue, SLOT_ENDED, SLOT_FREE, SLOT_LIVE, TimelinePool, TypedRing } from './core/pools.js';
export { FrameLoop, FramePasses } from './core/frame.js';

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
