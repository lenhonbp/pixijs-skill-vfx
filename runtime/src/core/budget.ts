// Copyright (c) 2026 Le Nhon Studio <contact@lenhon.dev> — https://github.com/lenhonbp/pixijs-skill-vfx
// SPDX-License-Identifier: MIT
// Engine core: the studio's hard numbers, in one place (docs/studio/gates.md). Every other module imports them from here.

/** Gate 1: bytes allocated per frame by a module's per-frame code, averaged over the measured window, stay below this. */
export const ZERO_GC_BUDGET_BYTES_PER_FRAME = 0.5;
/**
 * Gate 2a: decoded RGBA8 bytes resident at once (width × height × 4 of every page and pass, × 4/3 with mips) stay
 * strictly below this, studio-wide (set by the Founder & CTO on 2026-12-11; A15 Safari jetsam headroom). Decimal bytes.
 */
export const VRAM_BUDGET_BYTES = 45_000_000;
/** Frames a freed GPU texture is assumed to stay in use by frames in flight (an assumption the A15 device run checks). */
export const GPU_FRAMES_IN_FLIGHT = 3;
/** Alpha at or below this is treated as hidden (the sprite is not drawn), as `show()` in van-kiem.ts. */
export const ALPHA_EPSILON = 0.004;
/** Bytes of one decoded RGBA8 page: width × height × 4. Load time only. */
export function rgba8Bytes(width: number, height: number, mipmaps = false): number {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) throw RangeError('rgba8Bytes: width and height must be positive integers');
  const base = width * height * 4;
  return mipmaps ? Math.ceil(base * 4 / 3) : base;
}
